// Reads an invoice with Claude, which takes PDFs and images directly and returns schema-checked JSON.
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { ProviderSettings } from "../../config.js";
import { ReadInvoiceSchema } from "../invoiceSchema.js";
import { readingInstructions, readingRequest } from "../readingInstructions.js";
import { ReadingFailed, type InvoiceFile, type InvoiceReader, type ReaderResult } from "./readerTypes.js";

const modelsWithServerFallback = new Set([
  "claude-fable-5-2",
  "claude-fable-5-1",
  "claude-opus-5-5",
  "claude-opus-5",
  "claude-sonnet-5-5",
]);

type ImageType = "image/jpeg" | "image/png" | "image/webp" | "image/gif";

function documentBlock(file: InvoiceFile): Anthropic.Beta.BetaContentBlockParam {
  const data = file.bytes.toString("base64");
  if (file.mimeType === "application/pdf") {
    return { type: "document", source: { type: "base64", media_type: "application/pdf", data } };
  }
  return { type: "image", source: { type: "base64", media_type: file.mimeType as ImageType, data } };
}

export function createClaudeReader(provider: ProviderSettings): InvoiceReader {
  const client = new Anthropic({ apiKey: provider.apiKey });
  const useFallback = modelsWithServerFallback.has(provider.model);

  return {
    provider: "claude",
    model: provider.model,
    async read(file: InvoiceFile, signal: AbortSignal): Promise<ReaderResult> {
      try {
        const response = await client.beta.messages.parse({
          model: provider.model,
          max_tokens: 16000,
          system: readingInstructions,
          output_config: { effort: "high", format: betaZodOutputFormat(ReadInvoiceSchema) },
          ...(useFallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
          messages: [{ role: "user", content: [documentBlock(file), { type: "text", text: readingRequest }] }],
        }, { signal });

        if (response.stop_reason === "refusal") {
          throw new ReadingFailed("Claude declined to read this file.", false);
        }
        if (response.stop_reason === "max_tokens") {
          throw new ReadingFailed("The invoice was too long to read in one go.", false);
        }
        if (!response.parsed_output) {
          throw new ReadingFailed("Claude's answer did not match the invoice format.", true);
        }

        return {
          provider: "claude",
          model: response.model,
          read: response.parsed_output,
          inputTokens: response.usage.input_tokens,
          outputTokens: response.usage.output_tokens,
        };
      } catch (error) {
        if (error instanceof ReadingFailed) throw error;
        if (signal.aborted) throw signal.reason;
        if (error instanceof Anthropic.AuthenticationError) {
          throw new ReadingFailed("The Claude API key was rejected. Check ANTHROPIC_API_KEY.", false);
        }
        if (error instanceof Anthropic.RateLimitError) {
          throw new ReadingFailed("Claude is rate limiting requests. Try again shortly.", true);
        }
        if (error instanceof Anthropic.BadRequestError) {
          throw new ReadingFailed(`Claude could not accept this file: ${error.message}`, false);
        }
        if (error instanceof Anthropic.APIError) {
          throw new ReadingFailed(`Claude returned an error (${error.status ?? "no status"}).`, true);
        }
        throw new ReadingFailed("Could not reach Claude.", true);
      }
    },
  };
}
