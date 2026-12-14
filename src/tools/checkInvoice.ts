// MCP tool: shows what was read from an invoice and every finding, and can run the checks again.
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { asToolError, asToolText, callApp } from "./appConnection.js";

export function registerCheckInvoiceTool(server: McpServer): void {
  server.registerTool(
    "check_invoice",
    {
      title: "Check an invoice",
      description: "Returns the data read from an invoice, the findings, and its status. Set run_again to re-check against the accounting system first; that only works for invoices waiting for review.",
      inputSchema: z.object({
        invoice_id: z.string().describe("The id returned by read_invoice or list_review_queue"),
        run_again: z.boolean().default(false),
      }),
    },
    async ({ invoice_id, run_again }) => {
      try {
        const id = encodeURIComponent(invoice_id);
        const result = run_again
          ? await callApp("POST", `/api/invoices/${id}/check-again`)
          : await callApp("GET", `/api/invoices/${id}`);
        return asToolText(result);
      } catch (error) {
        return asToolError(error);
      }
    },
  );
}
