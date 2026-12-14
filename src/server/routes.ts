// The local web API behind the review screen and the MCP tools, guarded so only this machine's own pages can change data.
import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, rm, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { providerProblems, settings } from "../config.js";
import { accountingIsUp, fetchPartners } from "../accounting/accountingClient.js";
import { expectedAmounts } from "../checks/amountCheck.js";
import { blockingIssues } from "../checks/decide.js";
import {
  approveAndRegister,
  recheck,
  registerIfClean,
  rejectInvoice,
  ReviewRequired,
  saveReviewerChanges,
} from "../pipeline/processInvoice.js";
import { dropFromQueue, enqueue, queueLength } from "../pipeline/readingQueue.js";
import { InvoiceDraftSchema } from "../reading/invoiceSchema.js";
import { detectFileType, extensionFor } from "../reading/fileType.js";
import { activeProviderLabel } from "../reading/pickReader.js";
import { addInvoice, allInvoices, findInvoice, removeInvoice, updateInvoice, type InvoiceRecord } from "../storage/invoiceLedger.js";

import { clientHeader } from "./clientHeader.js";

const staticFiles: Record<string, string> = {
  "/": "index.html",
  "/index.html": "index.html",
  "/styles.css": "styles.css",
  "/screen.js": "screen.js",
};

const contentTypes: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
};

class HttpProblem extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body);
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(text);
}

function securityHeaders(response: ServerResponse): void {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("X-Frame-Options", "SAMEORIGIN");
  response.setHeader("Referrer-Policy", "no-referrer");
  response.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' blob:; frame-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'",
  );
}

function allowedOrigin(request: IncomingMessage): boolean {
  const origin = request.headers.origin;
  if (!origin) return true;
  return origin === `http://localhost:${settings.port}` || origin === `http://127.0.0.1:${settings.port}`;
}

async function readBody(request: IncomingMessage, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += (chunk as Buffer).length;
    if (size > limit) throw new HttpProblem(413, `File is larger than ${Math.round(limit / 1024 / 1024)} MB.`);
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

async function readJson(request: IncomingMessage): Promise<Record<string, unknown>> {
  const body = await readBody(request, 2 * 1024 * 1024);
  try {
    const parsed = JSON.parse(body.toString("utf8"));
    if (parsed && typeof parsed === "object") return parsed as Record<string, unknown>;
  } catch {
    throw new HttpProblem(400, "The request body is not valid JSON.");
  }
  throw new HttpProblem(400, "The request body must be a JSON object.");
}

function summary(record: InvoiceRecord) {
  return {
    id: record.id,
    fileName: record.fileName,
    status: record.status,
    uploadedAt: record.uploadedAt,
    supplierName: record.draft?.supplierName ?? null,
    partnerCode: record.draft?.partnerCode ?? null,
    invoiceNumber: record.draft?.invoiceNumber ?? null,
    issueDate: record.draft?.issueDate ?? null,
    dueDate: record.draft?.dueDate ?? null,
    total: record.draft?.total ?? null,
    accountingId: record.accountingId,
    failure: record.failure,
    reasons: record.issues.filter((issue) => issue.severity !== "note").map((issue) => issue.message),
    costUsd: record.costUsd,
  };
}

function details(record: InvoiceRecord) {
  return {
    ...summary(record),
    mimeType: record.mimeType,
    provider: record.provider,
    model: record.model,
    inputTokens: record.inputTokens,
    outputTokens: record.outputTokens,
    draft: record.draft,
    issues: record.issues,
    acknowledged: record.acknowledged,
    stillBlocking: blockingIssues(record.issues, record.acknowledged).map((issue) => issue.code),
    expected: record.draft ? expectedAmounts(record.draft) : null,
    handwriting: record.read?.handwriting ?? [],
    history: record.history,
  };
}

async function acceptUpload(request: IncomingMessage): Promise<InvoiceRecord> {
  if (queueLength() >= 200) throw new HttpProblem(429, "Too many invoices are waiting to be read. Wait for the current batch to finish.");
  const encodedName = request.headers["x-file-name"];
  let fileName = "invoice";
  try {
    if (typeof encodedName === "string") fileName = decodeURIComponent(encodedName).slice(0, 200) || "invoice";
  } catch {
    throw new HttpProblem(400, "The file name could not be read.");
  }
  const bytes = await readBody(request, settings.maxFileBytes);
  const mimeType = detectFileType(bytes);
  if (!mimeType) throw new HttpProblem(415, `${fileName} is not a PDF, JPG, PNG or WebP file.`);

  const storedFile = `${randomUUID()}.${extensionFor[mimeType]}`;
  await writeFile(path.join(settings.uploadsDir, storedFile), bytes, { flag: "wx" });
  const fileHash = createHash("sha256").update(bytes).digest("hex");
  const record = await addInvoice({ fileName, storedFile, mimeType, fileHash });
  enqueue(record.id);
  return record;
}

function requireInvoice(id: string): InvoiceRecord {
  const record = findInvoice(id);
  if (!record) throw new HttpProblem(404, "Invoice not found.");
  return record;
}

const text = (value: unknown) => (typeof value === "string" ? value : "");

async function handleApi(request: IncomingMessage, response: ServerResponse, url: URL): Promise<void> {
  const method = request.method ?? "GET";
  const parts = url.pathname.split("/").filter(Boolean);

  if (method !== "GET") {
    if (request.headers[clientHeader.name] !== clientHeader.value || !allowedOrigin(request)) {
      throw new HttpProblem(403, "Requests must come from the Invoice Reader screen or its MCP server.");
    }
  }

  if (method === "GET" && url.pathname === "/api/status") {
    return sendJson(response, 200, {
      provider: activeProviderLabel(),
      problems: providerProblems(),
      accountingOnline: await accountingIsUp(),
      waitingToRead: queueLength(),
    });
  }
  if (method === "GET" && url.pathname === "/api/partners") {
    return sendJson(response, 200, { partners: await fetchPartners().catch(() => []) });
  }
  if (method === "GET" && url.pathname === "/api/invoices") {
    const list = [...allInvoices()].sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt)).map(summary);
    return sendJson(response, 200, { invoices: list });
  }
  if (method === "POST" && url.pathname === "/api/invoices") {
    return sendJson(response, 201, summary(await acceptUpload(request)));
  }

  if (parts[0] === "api" && parts[1] === "invoices" && parts[2]) {
    const record = requireInvoice(parts[2]);
    const action = parts[3] ?? "";

    if (method === "GET" && action === "") return sendJson(response, 200, details(record));
    if (method === "GET" && action === "file") {
      response.removeHeader("Content-Security-Policy");
      response.writeHead(200, {
        "Content-Type": record.mimeType,
        "Content-Disposition": "inline",
        "Cache-Control": "private, max-age=300",
      });
      createReadStream(path.join(settings.uploadsDir, record.storedFile)).pipe(response);
      return;
    }

    if (method === "PUT" && action === "draft") {
      const body = await readJson(request);
      const draft = InvoiceDraftSchema.safeParse(body.draft);
      if (!draft.success) throw new HttpProblem(400, "Some edited fields are not valid.");
      return sendJson(response, 200, details(await saveReviewerChanges(record.id, draft.data, text(body.by) || "reviewer")));
    }
    if (method === "POST" && action === "check-again") {
      return sendJson(response, 200, details(await recheck(record.id)));
    }
    if (method === "POST" && action === "approve") {
      const body = await readJson(request);
      const acknowledged = Array.isArray(body.acknowledged) ? body.acknowledged.filter((code): code is string => typeof code === "string") : [];
      return sendJson(response, 200, details(await approveAndRegister(record.id, text(body.by), acknowledged)));
    }
    if (method === "POST" && action === "register-if-clean") {
      return sendJson(response, 200, details(await registerIfClean(record.id)));
    }
    if (method === "POST" && action === "reject") {
      const body = await readJson(request);
      return sendJson(response, 200, details(await rejectInvoice(record.id, text(body.by), text(body.reason))));
    }
    if (method === "DELETE" && action === "") {
      if (record.status === "registered" || record.status === "registering") {
        throw new HttpProblem(409, "This invoice is already in the accounting system, so it stays here as the record of what was sent. The accounting system has no delete for a single invoice.");
      }
      if (record.status === "reading") throw new HttpProblem(409, "This invoice is being read right now. Remove it once reading finishes.");
      dropFromQueue(record.id);
      await removeInvoice(record.id);
      await rm(path.join(settings.uploadsDir, record.storedFile), { force: true });
      return sendJson(response, 200, { removed: record.id });
    }
    if (method === "POST" && action === "retry") {
      if (record.status !== "failed") throw new HttpProblem(409, "Only invoices that failed to read can be retried.");
      await updateInvoice(record.id, { status: "waiting", failure: null }, { by: "reviewer", action: "retry requested" });
      enqueue(record.id);
      return sendJson(response, 200, details(record));
    }
  }

  throw new HttpProblem(404, "Not found.");
}

async function handleStatic(response: ServerResponse, pathname: string): Promise<void> {
  const file = staticFiles[pathname];
  if (!file) throw new HttpProblem(404, "Not found.");
  const body = await readFile(path.join(settings.webDir, file));
  response.writeHead(200, { "Content-Type": contentTypes[path.extname(file)], "Cache-Control": "no-cache" });
  response.end(body);
}

export async function handleRequest(request: IncomingMessage, response: ServerResponse): Promise<void> {
  securityHeaders(response);
  const url = new URL(request.url ?? "/", `http://localhost:${settings.port}`);
  const host = request.headers.host ?? "";
  if (host !== `localhost:${settings.port}` && host !== `127.0.0.1:${settings.port}`) {
    return sendJson(response, 403, { error: "Open Invoice Reader at http://localhost:" + settings.port });
  }
  try {
    if (url.pathname.startsWith("/api/")) await handleApi(request, response, url);
    else await handleStatic(response, url.pathname);
  } catch (error) {
    if (response.headersSent) return;
    if (error instanceof HttpProblem) return sendJson(response, error.status, { error: error.message });
    if (error instanceof ReviewRequired) return sendJson(response, 409, { error: error.message });
    console.error("Request failed:", request.method, url.pathname, error instanceof Error ? error.message : "unknown error");
    sendJson(response, 500, { error: "Something went wrong. The details are in the server log." });
  }
}
