// For PDFs with real text, confirms the AI's key numbers actually appear in the PDF's own text.
import type { InvoiceDraft, Issue } from "../reading/invoiceSchema.js";
import { toHalfWidth } from "../reading/normalise.js";

export function checkAgainstPdfText(draft: InvoiceDraft, pdfText: string | null): Issue[] {
  if (!pdfText || pdfText.replace(/\s/g, "").length < 40) return [];

  const flatText = toHalfWidth(pdfText).replace(/\s/g, "").toUpperCase();
  const numbersInPdf = new Set((toHalfWidth(pdfText).match(/\d[\d,]*/g) ?? []).map((token) => Number(token.replace(/,/g, ""))));
  const missing: string[] = [];

  if (draft.invoiceNumber && !flatText.includes(draft.invoiceNumber.replace(/\s/g, "").toUpperCase())) {
    missing.push(`invoice number ${draft.invoiceNumber}`);
  }
  if (draft.registrationNumber && !flatText.includes(draft.registrationNumber)) {
    missing.push(`registration number ${draft.registrationNumber}`);
  }
  const amounts: [string, number | null][] = [
    ["total", draft.total],
    ["subtotal", draft.subtotal],
    ...draft.lines.map((line, index): [string, number | null] => [`line ${index + 1} amount`, line.amount]),
  ];
  for (const [label, value] of amounts) {
    if (value !== null && !numbersInPdf.has(Math.abs(value))) missing.push(`${label} ${value.toLocaleString("en-AU")}`);
  }

  if (missing.length === 0) return [];
  return [
    {
      code: "pdf-text:mismatch",
      severity: "fix",
      message: `The PDF's own text does not contain: ${missing.join("; ")}. The AI may have misread these.`,
    },
  ];
}
