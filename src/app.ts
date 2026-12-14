// The one command a user runs: starts the accounting mock if needed, the reading queue, and the review screen.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { providerProblems, settings } from "./config.js";
import { ensureAccountingApi } from "./accounting/startMockApi.js";
import { resumeAfterRestart } from "./pipeline/readingQueue.js";
import { activeProviderLabel } from "./reading/pickReader.js";
import { handleRequest } from "./server/routes.js";
import { finishWriting } from "./storage/invoiceLedger.js";

function openInBrowser(url: string): void {
  const command = process.platform === "darwin" ? "open" : process.platform === "win32" ? "explorer" : "xdg-open";
  spawn(command, [url], { stdio: "ignore", detached: true }).on("error", () => undefined).unref();
}

const accountingProcess = await ensureAccountingApi();
await resumeAfterRestart();

const server = createServer((request, response) => void handleRequest(request, response));
server.listen(settings.port, "127.0.0.1", () => {
  const url = `http://localhost:${settings.port}`;
  console.log(`Invoice Reader is running at ${url}`);
  console.log(`AI provider: ${activeProviderLabel() ?? "none set"}`);
  for (const problem of providerProblems()) console.log(`Setup: ${problem}`);
  if (!settings.accountingApiKey) console.log("Setup: ACCOUNTING_API_KEY is empty in .env, so registration will fail.");
  if (settings.openBrowser) openInBrowser(url);
});

async function shutDown(): Promise<void> {
  server.close();
  accountingProcess?.kill();
  await finishWriting().catch(() => undefined);
  process.exit(0);
}

process.on("SIGINT", () => void shutDown());
process.on("SIGTERM", () => void shutDown());
