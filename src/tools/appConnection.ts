// Lets the MCP tools use the running Invoice Reader app, so there is one ledger and one set of review rules.
import { settings } from "../config.js";
import { clientHeader } from "../server/clientHeader.js";

const baseUrl = () => `http://127.0.0.1:${settings.port}`;

export class AppNotRunning extends Error {}

export async function callApp<T>(method: string, pathname: string, body?: BodyInit, headers: Record<string, string> = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${baseUrl()}${pathname}`, {
      method,
      body,
      headers: { [clientHeader.name]: clientHeader.value, ...headers },
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new AppNotRunning(`Invoice Reader is not running on port ${settings.port}. Start it with "npm start" first.`);
  }
  const reply = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(reply.error ?? `Invoice Reader replied with HTTP ${response.status}.`);
  return reply;
}

export function asToolText(value: unknown) {
  return { content: [{ type: "text" as const, text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }] };
}

export function asToolError(error: unknown) {
  const message = error instanceof Error ? error.message : "Something went wrong.";
  return { content: [{ type: "text" as const, text: message }], isError: true };
}
