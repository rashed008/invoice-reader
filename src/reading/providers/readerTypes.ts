// What every provider receives and gives back, so the pipeline never cares which AI did the reading.
import type { ProviderName } from "../../config.js";
import type { ReadInvoice } from "../invoiceSchema.js";

export interface InvoiceFile {
  bytes: Buffer;
  mimeType: string;
  fileName: string;
}

export interface ReaderResult {
  provider: ProviderName;
  model: string;
  read: ReadInvoice;
  inputTokens: number;
  outputTokens: number;
}

export interface InvoiceReader {
  provider: ProviderName;
  model: string;
  read(file: InvoiceFile, signal: AbortSignal): Promise<ReaderResult>;
}

export class ReadingFailed extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "ReadingFailed";
  }
}
