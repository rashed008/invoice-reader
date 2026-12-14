// Reads an invoice through OpenRouter's chat completions, so free models can be used; PDF pages are sent as images, because free accounts cannot send files.
import OpenAI from "openai";
import { getDocumentProxy, renderPageAsImage } from "unpdf";
import type { ProviderSettings } from "../../config.js";
import { ReadInvoiceSchema, strictJsonSchema } from "../invoiceSchema.js";
import { readingInstructions, readingRequest } from "../readingInstructions.js";
import { ReadingFailed, type InvoiceFile, type InvoiceReader, type ReaderResult } from "./readerTypes.js";

const maxPdfPages = 5;

async function pdfPagesAsImages(bytes: Buffer): Promise<OpenAI.Chat.ChatCompletionContentPart[]> {
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  const pageCount = Math.min(pdf.numPages, maxPdfPages);
  const pages: OpenAI.Chat.ChatCompletionContentPart[] = [];
  for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
    const url = await renderPageAsImage(pdf, pageNumber, {
      canvasImport: () => import("@napi-rs/canvas"),
      scale: 2,
      toDataURL: true,
    });
    pages.push({ type: "image_url", image_url: { url } });
  }
  return pages;
}

async function fileParts(file: InvoiceFile): Promise<OpenAI.Chat.ChatCompletionContentPart[]> {
  if (file.mimeType === "application/pdf") {
    try {
      return await pdfPagesAsImages(file.bytes);
    } catch {
      throw new ReadingFailed("This PDF could not be turned into images to send to the model.", false);
    }
  }
  return [{ type: "image_url", image_url: { url: `data:${file.mimeType};base64,${file.bytes.toString("base64")}` } }];
}

export function createOpenRouterReader(provider: ProviderSettings): InvoiceReader {
  const client = new OpenAI({ apiKey: provider.apiKey, baseURL: "https://openrouter.ai/api/v1" });
  const schema = strictJsonSchema();

  return {
    provider: "openrouter",
    model: provider.model,
    async read(file: InvoiceFile, signal: AbortSignal): Promise<ReaderResult> {
      try {
        const request: OpenAI.Chat.ChatCompletionCreateParamsNonStreaming = {
          model: provider.model,
          messages: [
            { role: "system", content: readingInstructions },
            { role: "user", content: [...(await fileParts(file)), { type: "text", text: readingRequest }] },
          ],
          response_format: { type: "json_schema", json_schema: { name: "invoice", strict: true, schema } },
        };
        const completion = await client.chat.completions.create(request, { signal });

        const answer = completion.choices[0]?.message?.content?.trim();
        if (!answer) throw new ReadingFailed("OpenRouter returned no answer for this file.", true);

        const jsonText = answer.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
        const parsed = ReadInvoiceSchema.safeParse(JSON.parse(jsonText));
        if (!parsed.success) throw new ReadingFailed("The model's answer did not match the invoice format.", true);

        return {
          provider: "openrouter",
          model: completion.model || provider.model,
          read: parsed.data,
          inputTokens: completion.usage?.prompt_tokens ?? 0,
          outputTokens: completion.usage?.completion_tokens ?? 0,
        };
      } catch (error) {
        if (error instanceof ReadingFailed) throw error;
        if (signal.aborted) throw signal.reason;
        if (error instanceof SyntaxError) throw new ReadingFailed("The model's answer was not valid JSON.", true);
        if (error instanceof OpenAI.AuthenticationError) {
          throw new ReadingFailed("The OpenRouter API key was rejected. Check OPENROUTER_API_KEY.", false);
        }
        if (error instanceof OpenAI.RateLimitError) {
          throw new ReadingFailed("OpenRouter is rate limiting requests. Free models allow about 20 a minute and 50 a day. Try again shortly.", true);
        }
        if (error instanceof OpenAI.APIError && error.status === 402) {
          throw new ReadingFailed("OpenRouter says the account balance is below zero. Add credit or check the key's limit.", false);
        }
        if (error instanceof OpenAI.BadRequestError) {
          throw new ReadingFailed(`OpenRouter could not accept this file: ${error.message}`, false);
        }
        if (error instanceof OpenAI.APIError) {
          throw new ReadingFailed(`OpenRouter returned an error (${error.status ?? "no status"}).`, true);
        }
        throw new ReadingFailed("Could not reach OpenRouter.", true);
      }
    },
  };
}
