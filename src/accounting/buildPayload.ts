// Converts a checked invoice into the exact JSON body the accounting API's POST /invoices expects.
import { expectedAmounts } from "../checks/amountCheck.js";
import { defaultUnit } from "../checks/fieldCheck.js";
import type { InvoiceDraft } from "../reading/invoiceSchema.js";

export interface RegistrationPayload {
  partner_code: string;
  invoice_number: string;
  issue_date: string;
  due_date: string;
  currency: "JPY";
  lines: {
    description: string;
    quantity: number | null;
    unit: string;
    unit_price: number | null;
    amount: number;
    tax_code: "T10" | "T08";
  }[];
  subtotal: number;
  tax_amount: number;
  total_amount: number;
}

const wholeOrNull = (value: number | null) => (value !== null && Number.isInteger(value) ? value : null);

export function buildPayload(draft: InvoiceDraft): RegistrationPayload {
  const expected = expectedAmounts(draft);
  if (!draft.partnerCode || !draft.issueDate || !draft.dueDate || !expected || draft.subtotal === null || draft.total === null) {
    throw new Error("This invoice is not complete enough to register.");
  }
  return {
    partner_code: draft.partnerCode,
    invoice_number: draft.invoiceNumber,
    issue_date: draft.issueDate,
    due_date: draft.dueDate,
    currency: "JPY",
    lines: draft.lines.map((line) => ({
      description: line.description,
      quantity: wholeOrNull(line.quantity),
      unit: line.unit || defaultUnit(line.quantity),
      unit_price: wholeOrNull(line.unitPrice),
      amount: line.amount as number,
      tax_code: line.taxRate === 8 ? "T08" : "T10",
    })),
    subtotal: draft.subtotal,
    tax_amount: draft.taxRows.reduce((sum, row) => sum + (row.tax ?? 0), 0),
    total_amount: draft.total,
  };
}
