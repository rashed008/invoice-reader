// Reads an invoice with Gemini using its JSON-schema output, then checks the answer against our schema.
import { ApiError, GoogleGenAI } from "@google/genai";
import type { ProviderSettings } from "../../config.js";
import { ReadInvoiceSchema, strictJsonSchema } from "../invoiceSchema.js";
import { readingInstructions, readingRequest } from "../readingInstructions.js";
import { ReadingFailed, type InvoiceFile, type InvoiceReader, type ReaderResult } from "./readerTypes.js";

export function createGeminiReader(provider: ProviderSettings): InvoiceReader {
  const client = new GoogleGenAI({ apiKey: provider.apiKey });
  const schema = strictJsonSchema();

  return {
    provider: "gemini",
    model: provider.model,
    async read(file: InvoiceFile, signal: AbortSignal): Promise<ReaderResult> {
      try {
        const response = await client.models.generateContent({
          model: provider.model,
          contents: [
            {
              role: "user",
              parts: [
                { inlineData: { mimeType: file.mimeType, data: file.bytes.toString("base64") } },
                { text: readingRequest },
              ],
            },
          ],
          config: {
            systemInstruction: readingInstructions,
            responseMimeType: "application/json",
            responseJsonSchema: schema,
            abortSignal: signal,
          },
        });

        const answer = response.text;
        if (!answer) throw new ReadingFailed("Gemini returned no answer for this file.", true);

        const parsed = ReadInvoiceSchema.safeParse(JSON.parse(answer));
        if (!parsed.success) throw new ReadingFailed("Gemini's answer did not match the invoice format.", true);

        const usage = response.usageMetadata;
        return {
          provider: "gemini",
          model: provider.model,
          read: parsed.data,
          inputTokens: usage?.promptTokenCount ?? 0,
          outputTokens: (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0),
        };
      } catch (error) {
        if (error instanceof ReadingFailed) throw error;
        if (signal.aborted) throw signal.reason;
        if (error instanceof SyntaxError) throw new ReadingFailed("Gemini's answer was not valid JSON.", true);
        if (error instanceof ApiError) {
          if (error.status === 401 || error.status === 403) {
            throw new ReadingFailed("The Gemini API key was rejected. Check GEMINI_API_KEY.", false);
          }
          if (error.status === 429 && /PerDay/i.test(error.message)) {
            throw new ReadingFailed(
              `Gemini's daily limit for ${provider.model} is used up. It resets at midnight US Pacific time. Use Retry then, or set another model in GEMINI_MODEL.`,
              false,
            );
          }
          if (error.status === 429) throw new ReadingFailed("Gemini is rate limiting requests. Try again shortly.", true);
          throw new ReadingFailed(`Gemini returned an error (${error.status}).`, error.status >= 500);
        }
        throw new ReadingFailed("Could not reach Gemini.", true);
      }
    },
  };
}
