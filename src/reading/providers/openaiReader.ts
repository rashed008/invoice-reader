// Reads an invoice with an OpenAI (ChatGPT) model through the Responses API with strict JSON-schema output.
import OpenAI from "openai";
import type { ProviderSettings } from "../../config.js";
import { ReadInvoiceSchema, strictJsonSchema } from "../invoiceSchema.js";
import { readingInstructions, readingRequest } from "../readingInstructions.js";
import { ReadingFailed, type InvoiceFile, type InvoiceReader, type ReaderResult } from "./readerTypes.js";

function filePart(file: InvoiceFile): OpenAI.Responses.ResponseInputContent {
  const dataUrl = `data:${file.mimeType};base64,${file.bytes.toString("base64")}`;
  if (file.mimeType === "application/pdf") {
    return { type: "input_file", filename: file.fileName, file_data: dataUrl };
  }
  return { type: "input_image", image_url: dataUrl, detail: "high" };
}

export function createOpenAiReader(provider: ProviderSettings): InvoiceReader {
  const client = new OpenAI({ apiKey: provider.apiKey });
  const schema = strictJsonSchema();

  return {
    provider: "openai",
    model: provider.model,
    async read(file: InvoiceFile, signal: AbortSignal): Promise<ReaderResult> {
      try {
        const response = await client.responses.create({
          model: provider.model,
          instructions: readingInstructions,
          input: [{ role: "user", content: [filePart(file), { type: "input_text", text: readingRequest }] }],
          text: { format: { type: "json_schema", name: "invoice", schema, strict: true } },
        }, { signal });

        const answer = response.output_text;
        if (!answer) throw new ReadingFailed("OpenAI returned no answer for this file.", true);

        const parsed = ReadInvoiceSchema.safeParse(JSON.parse(answer));
        if (!parsed.success) throw new ReadingFailed("OpenAI's answer did not match the invoice format.", true);

        return {
          provider: "openai",
          model: response.model,
          read: parsed.data,
          inputTokens: response.usage?.input_tokens ?? 0,
          outputTokens: response.usage?.output_tokens ?? 0,
        };
      } catch (error) {
        if (error instanceof ReadingFailed) throw error;
        if (signal.aborted) throw signal.reason;
        if (error instanceof SyntaxError) throw new ReadingFailed("OpenAI's answer was not valid JSON.", true);
        if (error instanceof OpenAI.AuthenticationError) {
          throw new ReadingFailed("The OpenAI API key was rejected. Check OPENAI_API_KEY.", false);
        }
        if (error instanceof OpenAI.RateLimitError) {
          throw new ReadingFailed("OpenAI is rate limiting requests. Try again shortly.", true);
        }
        if (error instanceof OpenAI.BadRequestError) {
          throw new ReadingFailed(`OpenAI could not accept this file: ${error.message}`, false);
        }
        if (error instanceof OpenAI.APIError) {
          throw new ReadingFailed(`OpenAI returned an error (${error.status ?? "no status"}).`, true);
        }
        throw new ReadingFailed("Could not reach OpenAI.", true);
      }
    },
  };
}
