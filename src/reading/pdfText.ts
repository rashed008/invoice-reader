// Pulls the embedded text out of a PDF so the AI's reading can be compared with what the PDF itself says.
import { createRequire } from "node:module";
import path from "node:path";
import { extractText, getDocumentProxy } from "unpdf";

const require = createRequire(import.meta.url);
const cMapUrl = path.join(path.dirname(require.resolve("pdfjs-dist/package.json")), "cmaps") + path.sep;

export async function pdfTextLayer(bytes: Buffer): Promise<string> {
  try {
    const pdf = await getDocumentProxy(new Uint8Array(bytes), { cMapUrl, cMapPacked: true, verbosity: 0 });
    const { text } = await extractText(pdf, { mergePages: true });
    return text.trim();
  } catch {
    return "";
  }
}
