// Picks the AI provider from .env and, only if AI_FALLBACK is on, moves to the next one when a read fails.
import { settings, usableProviders, type ProviderSettings } from "../config.js";
import { createClaudeReader } from "./providers/claudeReader.js";
import { createDemoReader } from "./providers/demoReader.js";
import { createGeminiReader } from "./providers/geminiReader.js";
import { createOpenAiReader } from "./providers/openaiReader.js";
import { createOpenRouterReader } from "./providers/openrouterReader.js";
import { ReadingFailed, type InvoiceFile, type InvoiceReader, type ReaderResult } from "./providers/readerTypes.js";

const readerCache = new Map<string, InvoiceReader>();

function readerFor(provider: ProviderSettings): InvoiceReader {
  const key = `${provider.name}:${provider.model}`;
  const cached = readerCache.get(key);
  if (cached) return cached;
  const reader =
    provider.name === "demo"
      ? createDemoReader()
      : provider.name === "claude"
      ? createClaudeReader(provider)
      : provider.name === "gemini"
        ? createGeminiReader(provider)
        : provider.name === "openrouter"
          ? createOpenRouterReader(provider)
          : createOpenAiReader(provider);
  readerCache.set(key, reader);
  return reader;
}

export function activeProviderLabel(): string | null {
  const first = usableProviders()[0];
  return first ? `${first.name} (${first.model})` : null;
}

// One deadline per reading, so a provider that never answers cannot stop the queue. The request is cancelled,
// and the invoice is marked "Could not read" for a person to retry.
export async function readWithDeadline(reader: InvoiceReader, file: InvoiceFile, seconds = settings.aiTimeoutSeconds): Promise<ReaderResult> {
  const controller = new AbortController();
  const late = new ReadingFailed(`The AI did not answer within ${seconds} seconds, so the request was cancelled. Use Retry.`, true);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, fail) => {
    timer = setTimeout(() => {
      controller.abort(late);
      fail(late);
    }, seconds * 1000);
  });
  try {
    return await Promise.race([reader.read(file, controller.signal), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

export async function readWithAi(file: InvoiceFile): Promise<ReaderResult> {
  const providers = usableProviders();
  if (providers.length === 0) {
    throw new ReadingFailed("No AI key is set. Add one to .env and restart.", false);
  }
  const candidates = settings.fallbackEnabled ? providers : providers.slice(0, 1);

  let lastFailure: ReadingFailed | null = null;
  for (const provider of candidates) {
    try {
      return await readWithDeadline(readerFor(provider), file);
    } catch (error) {
      lastFailure = error instanceof ReadingFailed ? error : new ReadingFailed("The AI provider failed.", true);
    }
  }
  throw lastFailure ?? new ReadingFailed("The AI provider failed.", true);
}
