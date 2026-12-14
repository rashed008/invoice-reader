// Loads settings from .env once and hands out a typed, read-only view of them.
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export type ProviderName = "claude" | "gemini" | "openai" | "openrouter" | "demo";

export const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const envFile = path.join(projectRoot, ".env");
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

function text(name: string, fallback = ""): string {
  const value = process.env[name];
  return value === undefined || value.trim() === "" ? fallback : value.trim();
}

function numberOrNull(name: string): number | null {
  const value = text(name);
  if (value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function switchedOn(name: string, fallback: boolean): boolean {
  const value = text(name).toLowerCase();
  if (value === "") return fallback;
  return ["on", "true", "yes", "1"].includes(value);
}

export interface ProviderSettings {
  name: ProviderName;
  apiKey: string;
  model: string;
}

const knownClaudePrices: Record<string, { input: number; output: number }> = {
  "claude-opus-5-5": { input: 4, output: 20 },
};

const providers: ProviderSettings[] = [
  { name: "claude", apiKey: text("ANTHROPIC_API_KEY"), model: text("ANTHROPIC_MODEL", "claude-opus-5-5") },
  { name: "gemini", apiKey: text("GEMINI_API_KEY"), model: text("GEMINI_MODEL") },
  { name: "openai", apiKey: text("OPENAI_API_KEY"), model: text("OPENAI_MODEL") },
  { name: "openrouter", apiKey: text("OPENROUTER_API_KEY"), model: text("OPENROUTER_MODEL") },
];

function chosenProvider(): ProviderName | null {
  const wanted = text("AI_PROVIDER").toLowerCase();
  if (wanted === "claude" || wanted === "gemini" || wanted === "openai" || wanted === "openrouter" || wanted === "demo") return wanted;
  return null;
}

const demoProvider: ProviderSettings = { name: "demo", apiKey: "", model: "recorded sample readings" };

export const settings = {
  port: Number(text("PORT", "3000")),
  openBrowser: switchedOn("OPEN_BROWSER", true),
  maxFileBytes: Math.round(Number(text("MAX_FILE_MB", "20")) * 1024 * 1024),
  accountingApiUrl: text("ACCOUNTING_API_URL", "http://localhost:8080").replace(/\/+$/, ""),
  accountingApiKey: text("ACCOUNTING_API_KEY"),
  preferredProvider: chosenProvider(),
  fallbackEnabled: switchedOn("AI_FALLBACK", false),
  readingConcurrency: Math.min(10, Math.max(1, Math.floor(numberOrNull("AI_CONCURRENCY") ?? 3))),
  aiTimeoutSeconds: numberOrNull("AI_TIMEOUT_SECONDS") || 180,
  autoRegisterMaxYen: numberOrNull("AUTO_REGISTER_MAX_YEN") ?? 5_000_000,
  providers,
  dataDir: path.join(projectRoot, "data"),
  uploadsDir: path.join(projectRoot, "data", "uploads"),
  ledgerFile: path.join(projectRoot, "data", "ledger.json"),
  webDir: path.join(projectRoot, "build", "web"),
  mockApiScript: path.join(projectRoot, "accounting_api.py"),
};

export function usableProviders(): ProviderSettings[] {
  if (settings.preferredProvider === "demo") return [demoProvider];
  const ready = providers.filter((provider) => provider.apiKey !== "" && provider.model !== "");
  const preferred = settings.preferredProvider;
  if (!preferred) return ready;
  return [...ready.filter((p) => p.name === preferred), ...ready.filter((p) => p.name !== preferred)];
}

export function providerProblems(): string[] {
  const problems: string[] = [];
  for (const provider of providers) {
    if (provider.apiKey !== "" && provider.model === "") {
      problems.push(`${provider.name}: a key is set but no model name. Add it to .env.`);
    }
  }
  const preferred = settings.preferredProvider;
  if (preferred && !usableProviders().some((p) => p.name === preferred)) {
    problems.push(`AI_PROVIDER is "${preferred}" but that provider has no key or model in .env.`);
  }
  if (usableProviders().length === 0) {
    problems.push("No AI key is set. Add one to .env and restart.");
  }
  return problems;
}

export function pricePerMillion(provider: ProviderSettings): { input: number; output: number } | null {
  const input = numberOrNull("AI_PRICE_INPUT_PER_MTOK_USD");
  const output = numberOrNull("AI_PRICE_OUTPUT_PER_MTOK_USD");
  if (input !== null && output !== null) return { input, output };
  if (provider.name === "claude") return knownClaudePrices[provider.model] ?? null;
  return null;
}
