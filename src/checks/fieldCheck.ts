// Makes sure every field the accounting system requires is present and sensible before anything is sent.
import type { InvoiceDraft, Issue } from "../reading/invoiceSchema.js";

export function defaultUnit(quantity: number | null): string {
  return quantity === null ? "式" : "-";
}

export function checkFields(draft: InvoiceDraft): Issue[] {
  const issues: Issue[] = [];

  if (!draft.invoiceNumber) {
    issues.push({ code: "field:invoice-number", severity: "fix", field: "invoiceNumber", message: "No invoice number was read." });
  }
  if (!draft.issueDate) {
    issues.push({ code: "field:issue-date", severity: "fix", field: "issueDate", message: "No usable issue date." });
  }
  if (!draft.dueDate) {
    issues.push({ code: "field:due-date", severity: "fix", field: "dueDate", message: "No usable due date." });
  }
  if (draft.issueDate && draft.dueDate && draft.dueDate < draft.issueDate) {
    issues.push({ code: "field:due-before-issue", severity: "fix", field: "dueDate", message: `Due date ${draft.dueDate} is before the issue date ${draft.issueDate}.` });
  }
  if (draft.lines.length === 0) {
    issues.push({ code: "field:no-lines", severity: "fix", field: "lines", message: "No line items were read." });
  }

  draft.lines.forEach((line, index) => {
    if (!line.description) {
      issues.push({ code: `field:description:${index}`, severity: "fix", field: `lines.${index}.description`, message: `Line ${index + 1} has no description.` });
    }
    if (!line.unit) {
      issues.push({ code: `field:unit:${index}`, severity: "note", message: `Line ${index + 1} has no unit printed. It will be sent as "${defaultUnit(line.quantity)}".` });
    }
  });

  return issues;
}
