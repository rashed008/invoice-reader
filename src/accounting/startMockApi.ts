// Starts the client's mock accounting API with Python if it is not already running locally.
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { settings } from "../config.js";
import { accountingIsUp } from "./accountingClient.js";

const isLocal = (url: string) => /^http:\/\/(localhost|127\.0\.0\.1):8080$/.test(url);

export async function ensureAccountingApi(): Promise<ChildProcess | null> {
  if (await accountingIsUp()) return null;
  if (!isLocal(settings.accountingApiUrl) || !existsSync(settings.mockApiScript)) return null;

  const child = spawn("python3", [settings.mockApiScript], { stdio: ["ignore", "pipe", "pipe"] });
  child.stdout?.on("data", (chunk: Buffer) => process.stdout.write(`[accounting] ${chunk}`));
  child.stderr?.on("data", (chunk: Buffer) => process.stderr.write(`[accounting] ${chunk}`));
  child.on("error", () => console.error("Could not start python3. Install Python 3.9+ or start accounting_api.py yourself."));

  for (let attempt = 0; attempt < 40; attempt++) {
    if (await accountingIsUp()) return child;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return child;
}
