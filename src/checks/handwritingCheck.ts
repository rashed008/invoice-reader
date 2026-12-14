// Anything handwritten, anything the AI was unsure about, or a changed bank account always goes to a person.
import type { InvoiceDraft, Issue, ReadInvoice } from "../reading/invoiceSchema.js";

const comparableBank = (value: string) => value.normalize("NFKC").replace(/\s/g, "");

export function checkHandwritingAndDoubts(read: ReadInvoice | null): Issue[] {
  if (!read) return [];
  const issues: Issue[] = read.handwriting.map((mark, index) => ({
    code: `handwriting:${index}`,
    severity: "confirm" as const,
    message: `Handwriting ${mark.location ? `(${mark.location})` : ""}: "${mark.text}". Possible meaning: ${mark.possible_meaning || "unclear"}. Check whether it changes any field before approving.`,
  }));

  if (read.unsure_fields.length > 0) {
    issues.push({ code: "unsure", severity: "confirm", message: `The AI was not sure about: ${read.unsure_fields.join(", ")}. Compare these with the document.` });
  }
  if (!read.is_invoice) {
    issues.push({ code: "not-an-invoice", severity: "confirm", message: "The AI thinks this may not be an invoice." });
  }
  if (read.reader_notes) {
    issues.push({ code: "reader-notes", severity: "note", message: `AI note: ${read.reader_notes}` });
  }
  return issues;
}

export function checkBankDetails(draft: InvoiceDraft, known: Record<string, string>): Issue[] {
  if (!draft.partnerCode || !draft.bankDetails) return [];
  const before = known[draft.partnerCode];
  if (!before || comparableBank(before) === comparableBank(draft.bankDetails)) return [];
  return [
    {
      code: "bank:changed",
      severity: "confirm",
      field: "bankDetails",
      message: `Bank details differ from earlier invoices from this supplier. Before: "${before}". Now: "${draft.bankDetails}". Changed bank details are a common fraud. Confirm by phone with a known contact.`,
    },
  ];
}
