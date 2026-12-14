#!/usr/bin/env node
// MCP server entry: exposes Invoice Reader to Claude Desktop or any MCP client over stdio.
import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { registerCheckInvoiceTool } from "./tools/checkInvoice.js";
import { registerListReviewQueueTool } from "./tools/listReviewQueue.js";
import { registerReadInvoiceTool } from "./tools/readInvoice.js";
import { registerRegisterInvoiceTool } from "./tools/registerInvoice.js";

function createServer(): McpServer {
  const server = new McpServer({ name: "invoice-reader", version: "1.0.0" });
  registerReadInvoiceTool(server);
  registerCheckInvoiceTool(server);
  registerRegisterInvoiceTool(server);
  registerListReviewQueueTool(server);
  return server;
}

serveStdio(createServer, { onerror: (error) => console.error("Invoice Reader MCP error:", error) });
