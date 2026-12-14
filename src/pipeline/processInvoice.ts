// The whole journey of one invoice: read it, check it, then register it or hold it for a person.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pricePerMillion, settings } from "../config.js";
import {
  AccountingUnavailable,
  fetchPartners,
  fetchRegisteredInvoices,
  registerInvoice,
} from "../accounting/accountingClient.js";
import { buildPayload } from "../accounting/buildPayload.js";
import type { CheckContext, KnownInvoice } from "../checks/checkTypes.js";
import { blockingIssues, canRegisterWithoutReview, runChecks } from "../checks/decide.js";
import type { InvoiceDraft, Issue } from "../reading/invoiceSchema.js";
import { draftFromReading } from "../reading/normalise.js";
import { pdfTextLayer } from "../reading/pdfText.js";
import { readWithAi } from "../reading/pickReader.js";
import { ReadingFailed } from "../reading/providers/readerTypes.js";
import {
  allInvoices,
  findInvoice,
  knownBankDetails,
  rememberBankDetails,
  updateInvoice,
  type InvoiceRecord,
} from "../storage/invoiceLedger.js";

export class ReviewRequired extends Error {}

const registeringNow = new Set<string>();

// Registrations go to the accounting system strictly one at a time, whether from the queue or a reviewer.
// Each one re-checks for duplicates inside this line, so two copies of an invoice can never both get in,
// and the API never receives parallel writes (in testing, the mock API lost invoices under parallel writes).
let registrationLine: Promise<unknown> = Promise.resolve();
function oneAtATime<T>(work: () => Promise<T>): Promise<T> {
  const turn = registrationLine.then(work, work);
  registrationLine = turn.catch(() => undefined);
  return turn;
}

async function buildContext(record: InvoiceRecord): Promise<{ context: CheckContext; problems: Issue[] }> {
  const problems: Issue[] = [];
  let partners: CheckContext["partners"] = [];
  const alreadyRegistered: KnownInvoice[] = allInvoices()
    .filter((other) => other.id !== record.id && other.status === "registered" && other.draft?.partnerCode)
    .map((other) => ({
      recordId: other.id,
      partnerCode: other.draft!.partnerCode!,
      invoiceNumber: other.draft!.invoiceNumber,
      total: other.draft!.total ?? 0,
      issueDate: other.draft!.issueDate ?? "",
    }));

  try {
    partners = await fetchPartners();
    const inAccounting = await fetchRegisteredInvoices();
    for (const entry of inAccounting) {
      alreadyRegistered.push({
        recordId: null,
        partnerCode: entry.partner_code,
        invoiceNumber: entry.invoice_number,
        total: entry.total_amount,
        issueDate: entry.issue_date,
      });
    }
  } catch (error) {
    const reason = error instanceof AccountingUnavailable ? error.message : "The accounting system could not be checked.";
    problems.push({ code: "accounting:unreachable", severity: "fix", message: `${reason} Suppliers and duplicates could not be checked. Try "Check again" once it is back.` });
  }

  const sameFile = allInvoices().find((other) => other.id !== record.id && other.fileHash === record.fileHash && other.status !== "rejected");
  return {
    context: {
      partners,
      alreadyRegistered,
      knownBankDetails: knownBankDetails(),
      pdfText: record.pdfText,
      read: record.read,
      sameFileAs: sameFile?.id ?? null,
      maxAutoYen: settings.autoRegisterMaxYen,
    },
    problems,
  };
}

async function checkAndStore(record: InvoiceRecord, draft: InvoiceDraft, earlierIssues: Issue[] = []): Promise<InvoiceRecord> {
  const { context, problems } = await buildContext(record);
  const outcome = runChecks(draft, context, [...problems, ...earlierIssues]);
  const stillRelevant = record.acknowledged.filter((code) => outcome.issues.some((issue) => issue.code === code));
  return updateInvoice(record.id, { draft: outcome.draft, issues: outcome.issues, acknowledged: stillRelevant });
}

// Step 1, which can run for several invoices at once: send the file to the AI and store what it read.
// Returns false if the reading failed; the invoice is then marked "Could not read".
export async function readInvoiceFile(id: string): Promise<boolean> {
  const record = findInvoice(id);
  if (!record) throw new Error(`No invoice with id ${id}`);
  await updateInvoice(id, { status: "reading", failure: null });

  const bytes = await readFile(path.join(settings.uploadsDir, record.storedFile));
  try {
    const result = await readWithAi({ bytes, mimeType: record.mimeType, fileName: record.fileName });
    const provider = settings.providers.find((entry) => entry.name === result.provider);
    const price = provider ? pricePerMillion(provider) : null;
    const costUsd = price ? (result.inputTokens * price.input + result.outputTokens * price.output) / 1_000_000 : null;
    const pdfText = record.mimeType === "application/pdf" ? await pdfTextLayer(bytes) : null;

    await updateInvoice(
      id,
      { read: result.read, pdfText, provider: result.provider, model: result.model, inputTokens: result.inputTokens, outputTokens: result.outputTokens, costUsd },
      { by: "system", action: "read", detail: `${result.provider} (${result.model})` },
    );
  } catch (error) {
    const reason = error instanceof ReadingFailed ? error.message : "Reading failed for an unknown reason.";
    await updateInvoice(id, { status: "failed", failure: reason }, { by: "system", action: "reading failed", detail: reason });
    return false;
  }
  return true;
}

export async function readAndCheck(id: string): Promise<InvoiceRecord> {
  if (!(await readInvoiceFile(id))) return findInvoice(id)!;
  return checkAfterReading(id);
}

export async function checkAfterReading(id: string): Promise<InvoiceRecord> {
  const reread = findInvoice(id);
  if (!reread?.read) throw new ReviewRequired("This invoice has not been read yet.");
  const converted = draftFromReading(reread.read);
  const checked = await checkAndStore(reread, converted.draft, converted.issues);

  if (canRegisterWithoutReview(checked.issues)) {
    return registerNow(id, "system");
  }
  return updateInvoice(id, { status: "needs_review" }, { by: "system", action: "sent to review", detail: summarise(checked.issues) });
}

function summarise(issues: Issue[]): string {
  return issues
    .filter((issue) => issue.severity !== "note")
    .map((issue) => issue.message)
    .join(" | ");
}

export async function saveReviewerChanges(id: string, draft: InvoiceDraft, by: string): Promise<InvoiceRecord> {
  const record = findInvoice(id);
  if (!record) throw new Error(`No invoice with id ${id}`);
  if (record.status !== "needs_review") throw new ReviewRequired("Only invoices waiting for review can be edited.");
  const changed = Object.keys(draft).filter(
    (key) => JSON.stringify(draft[key as keyof InvoiceDraft]) !== JSON.stringify(record.draft?.[key as keyof InvoiceDraft]),
  );
  const checked = await checkAndStore(record, draft);
  if (changed.length > 0) {
    await updateInvoice(id, {}, { by, action: "edited", detail: changed.join(", ") });
  }
  return checked;
}

export async function recheck(id: string): Promise<InvoiceRecord> {
  const record = findInvoice(id);
  if (!record?.draft) throw new ReviewRequired("This invoice has not been read yet, so there is nothing to check or register.");
  // A registered invoice is in the accounting system's list, so checking it again would report it as a duplicate of itself.
  if (record.status !== "needs_review") throw new ReviewRequired(`Only invoices waiting for review can be checked again. This one is ${record.status.replace("_", " ")}.`);
  return checkAndStore(record, record.draft);
}

export async function approveAndRegister(id: string, by: string, acknowledged: string[]): Promise<InvoiceRecord> {
  const record = findInvoice(id);
  if (!record?.draft) throw new ReviewRequired("This invoice has not been read yet, so there is nothing to check or register.");
  if (record.status !== "needs_review") throw new ReviewRequired("Only invoices waiting for review can be approved.");
  if (!by.trim()) throw new ReviewRequired("Enter your name before approving.");
  await updateInvoice(id, { acknowledged: [...new Set(acknowledged)] });
  return registerNow(id, by.trim());
}

export async function registerIfClean(id: string): Promise<InvoiceRecord> {
  const record = findInvoice(id);
  if (!record?.draft) throw new ReviewRequired("This invoice has not been read yet, so there is nothing to check or register.");
  if (record.status !== "needs_review" || !canRegisterWithoutReview(record.issues)) {
    throw new ReviewRequired("This invoice has findings that a person must review on the review screen.");
  }
  return registerNow(id, "mcp");
}

async function registerNow(id: string, by: string): Promise<InvoiceRecord> {
  if (registeringNow.has(id)) throw new ReviewRequired("This invoice is already being registered.");
  registeringNow.add(id);
  try {
    return await oneAtATime(() => registerInOrder(id, by));
  } finally {
    registeringNow.delete(id);
  }
}

async function registerInOrder(id: string, by: string): Promise<InvoiceRecord> {
  try {
    const fresh = await checkAndStore(findInvoice(id)!, findInvoice(id)!.draft!);
    const blocking = blockingIssues(fresh.issues, fresh.acknowledged);
    if (blocking.length > 0) {
      return updateInvoice(id, { status: "needs_review" }, { by: "system", action: "held for review", detail: summarise(blocking) });
    }

    await updateInvoice(id, { status: "registering" });
    const result = await registerInvoice(buildPayload(fresh.draft!));
    if (result.ok) {
      await rememberBankDetails(fresh.draft!.partnerCode!, fresh.draft!.bankDetails);
      const acknowledgedNote = fresh.acknowledged.length > 0 ? ` after confirming: ${fresh.acknowledged.join(", ")}` : "";
      return updateInvoice(
        id,
        { status: "registered", accountingId: result.record.accounting_id },
        { by, action: "registered", detail: `${result.record.accounting_id}${acknowledgedNote}` },
      );
    }

    const refusal: Issue = { code: `accounting:${result.code}`, severity: "fix", message: result.message };
    return updateInvoice(
      id,
      { status: "needs_review", issues: [...fresh.issues.filter((issue) => !issue.code.startsWith("accounting:")), refusal] },
      { by: "system", action: "accounting system refused", detail: result.message },
    );
  } catch (error) {
    const reason = error instanceof AccountingUnavailable ? error.message : error instanceof Error ? error.message : "Registration failed.";
    const current = findInvoice(id)!;
    const problem: Issue = { code: "accounting:unreachable", severity: "fix", message: `${reason} Check the accounting system before trying again, in case it was registered.` };
    return updateInvoice(
      id,
      { status: "needs_review", issues: [...current.issues.filter((issue) => issue.code !== problem.code), problem] },
      { by: "system", action: "registration failed", detail: reason },
    );
  }
}

export async function rejectInvoice(id: string, by: string, reason: string): Promise<InvoiceRecord> {
  const record = findInvoice(id);
  if (!record) throw new Error(`No invoice with id ${id}`);
  if (record.status === "registered" || record.status === "registering") {
    throw new ReviewRequired("A registered invoice cannot be rejected here. Correct it in the accounting system.");
  }
  if (!by.trim() || !reason.trim()) throw new ReviewRequired("Enter your name and a reason to reject.");
  return updateInvoice(id, { status: "rejected" }, { by: by.trim(), action: "rejected", detail: reason.trim() });
}
