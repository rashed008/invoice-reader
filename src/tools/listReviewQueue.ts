// MCP tool: lists the invoices waiting for a person, with the reason for each.
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { asToolError, asToolText, callApp } from "./appConnection.js";

interface Summary {
  id: string;
  status: string;
  fileName: string;
  supplierName: string | null;
  invoiceNumber: string | null;
  total: number | null;
  reasons: string[];
}

export function registerListReviewQueueTool(server: McpServer): void {
  server.registerTool(
    "list_review_queue",
    {
      title: "List invoices waiting for review",
      description: "Lists invoices by status. Defaults to the ones a person needs to review.",
      inputSchema: z.object({
        status: z.enum(["needs_review", "registered", "rejected", "failed", "all"]).default("needs_review"),
      }),
      annotations: { readOnlyHint: true },
    },
    async ({ status }) => {
      try {
        const { invoices } = await callApp<{ invoices: Summary[] }>("GET", "/api/invoices");
        const chosen = status === "all" ? invoices : invoices.filter((invoice) => invoice.status === status);
        return asToolText(
          chosen.map(({ id, status: state, fileName, supplierName, invoiceNumber, total, reasons }) => ({
            id,
            status: state,
            fileName,
            supplierName,
            invoiceNumber,
            total,
            reasons,
          })),
        );
      } catch (error) {
        return asToolError(error);
      }
    },
  );
}
