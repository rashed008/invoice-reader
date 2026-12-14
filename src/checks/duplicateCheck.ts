// Catches invoices that were already registered, including re-sent copies with a different number.
import type { InvoiceDraft, Issue } from "../reading/invoiceSchema.js";
import type { KnownInvoice } from "./checkTypes.js";

const comparableNumber = (value: string) => value.replace(/[\s-]/g, "").toUpperCase();

export function checkDuplicates(draft: InvoiceDraft, known: KnownInvoice[], sameFileAs: string | null): Issue[] {
  const issues: Issue[] = [];

  if (sameFileAs) {
    issues.push({ code: "duplicate:same-file", severity: "confirm", message: "This exact file was uploaded before. Make sure it is not being entered twice." });
  }
  if (!draft.partnerCode) return issues;

  const sameSupplier = known.filter((invoice) => invoice.partnerCode === draft.partnerCode);
  const exact = sameSupplier.find(
    (invoice) => draft.invoiceNumber !== "" && comparableNumber(invoice.invoiceNumber) === comparableNumber(draft.invoiceNumber),
  );
  if (exact) {
    issues.push({
      code: "duplicate:registered",
      severity: "fix",
      field: "invoiceNumber",
      message: `Invoice ${exact.invoiceNumber} from this supplier is already registered. If the number was misread, correct it; otherwise reject this copy so it is not paid twice.`,
    });
    return issues;
  }

  const lookalike = sameSupplier.find((invoice) => invoice.total === draft.total && invoice.issueDate === draft.issueDate);
  if (lookalike) {
    issues.push({
      code: "duplicate:lookalike",
      severity: "confirm",
      field: "invoiceNumber",
      message: `Same supplier, date and total as invoice ${lookalike.invoiceNumber}, which is already registered. It may be a re-issued copy.`,
    });
  }
  return issues;
}
