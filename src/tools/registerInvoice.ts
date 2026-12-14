// MCP tool: registers an invoice only when it has no findings at all; anything else must be approved by a person on screen.
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { asToolError, asToolText, callApp } from "./appConnection.js";

export function registerRegisterInvoiceTool(server: McpServer): void {
  server.registerTool(
    "register_invoice",
    {
      title: "Register a clean invoice",
      description:
        "Registers an invoice in the accounting system, but only if every check passed. Invoices with handwriting or any problem are refused here and must be approved by a person on the review screen.",
      inputSchema: z.object({ invoice_id: z.string() }),
      annotations: { destructiveHint: false, idempotentHint: true },
    },
    async ({ invoice_id }) => {
      try {
        return asToolText(await callApp("POST", `/api/invoices/${encodeURIComponent(invoice_id)}/register-if-clean`));
      } catch (error) {
        return asToolError(error);
      }
    },
  );
}
