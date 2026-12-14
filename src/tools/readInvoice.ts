// MCP tool: hands a local invoice file to Invoice Reader and waits until it has been read and checked.
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { asToolError, asToolText, callApp } from "./appConnection.js";

interface InvoiceDetails {
  id: string;
  status: string;
  reasons: string[];
  draft: unknown;
  accountingId: string | null;
  failure: string | null;
}

const stillWorking = new Set(["waiting", "reading", "registering"]);

export function registerReadInvoiceTool(server: McpServer): void {
  server.registerTool(
    "read_invoice",
    {
      title: "Read an invoice",
      description:
        "Reads one invoice file (PDF, JPG, PNG or WebP) from this computer, checks it, and registers it if nothing needs a person. Anything with a problem or handwriting is held for the review screen.",
      inputSchema: z.object({ file_path: z.string().describe("Absolute path to the invoice file") }),
    },
    async ({ file_path }) => {
      try {
        const bytes = await readFile(file_path);
        const created = await callApp<{ id: string }>("POST", "/api/invoices", new Uint8Array(bytes), {
          "x-file-name": encodeURIComponent(path.basename(file_path)),
        });
        for (let attempt = 0; attempt < 120; attempt++) {
          const current = await callApp<InvoiceDetails>("GET", `/api/invoices/${created.id}`);
          if (!stillWorking.has(current.status)) {
            return asToolText({
              id: current.id,
              status: current.status,
              accountingId: current.accountingId,
              needsAPersonBecause: current.reasons,
              failure: current.failure,
              invoice: current.draft,
            });
          }
          await new Promise((resolve) => setTimeout(resolve, 1000));
        }
        return asToolText({ id: created.id, status: "still reading", note: "Check again with check_invoice." });
      } catch (error) {
        return asToolError(error);
      }
    },
  );
}
