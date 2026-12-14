// Demo-only reader: returns hand-typed readings for the 12 sample invoices so the app can be tried without an AI key.
import { createHash } from "node:crypto";
import { sampleFileHashes, sampleReadings } from "./sampleReadings.js";
import { ReadingFailed, type InvoiceFile, type InvoiceReader, type ReaderResult } from "./readerTypes.js";

export function createDemoReader(): InvoiceReader {
  return {
    provider: "demo",
    model: "recorded sample readings",
    async read(file: InvoiceFile, _signal?: AbortSignal): Promise<ReaderResult> {
      const sample = sampleFileHashes[createHash("sha256").update(file.bytes).digest("hex")];
      if (!sample) {
        throw new ReadingFailed("The demo reader only knows the 12 sample invoices. Set a real AI key in .env to read other files.", false);
      }
      await new Promise((resolve) => setTimeout(resolve, 400));
      return { provider: "demo", model: "recorded sample readings", read: structuredClone(sampleReadings[sample]), inputTokens: 0, outputTokens: 0 };
    },
  };
}
