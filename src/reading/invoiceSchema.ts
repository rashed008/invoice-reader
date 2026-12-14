// The exact shape every AI provider must return, and the cleaned-up shape the rest of the app works with.
import { z } from "zod";

const printed = z.string().nullable();

export const ReadInvoiceSchema = z.object({
  is_invoice: z.boolean(),
  supplier_name: printed,
  registration_number: printed,
  invoice_number: printed,
  issue_date: printed,
  due_date: printed,
  bank_details: printed,
  lines: z.array(
    z.object({
      description: z.string(),
      quantity: printed,
      unit: printed,
      unit_price: printed,
      tax_rate: printed,
      amount: printed,
    }),
  ),
  subtotal: printed,
  tax_rows: z.array(
    z.object({
      rate: z.string(),
      taxable_amount: printed,
      tax: printed,
    }),
  ),
  total: printed,
  handwriting: z.array(
    z.object({
      text: z.string(),
      location: z.string(),
      possible_meaning: z.string(),
    }),
  ),
  unsure_fields: z.array(z.string()),
  reader_notes: printed,
});

export type ReadInvoice = z.infer<typeof ReadInvoiceSchema>;

export type TaxRate = 8 | 10;

export interface DraftLine {
  description: string;
  quantity: number | null;
  unit: string;
  unitPrice: number | null;
  taxRate: TaxRate | null;
  amount: number | null;
}

export interface DraftTaxRow {
  rate: TaxRate | null;
  taxableAmount: number | null;
  tax: number | null;
}

export interface InvoiceDraft {
  supplierName: string;
  registrationNumber: string;
  partnerCode: string | null;
  invoiceNumber: string;
  issueDate: string | null;
  dueDate: string | null;
  bankDetails: string;
  lines: DraftLine[];
  subtotal: number | null;
  taxRows: DraftTaxRow[];
  total: number | null;
}

export type IssueSeverity = "fix" | "confirm" | "note";

export interface Issue {
  code: string;
  severity: IssueSeverity;
  message: string;
  field?: string;
}

export const DraftLineSchema = z.object({
  description: z.string(),
  quantity: z.number().nullable(),
  unit: z.string(),
  unitPrice: z.number().nullable(),
  taxRate: z.union([z.literal(8), z.literal(10)]).nullable(),
  amount: z.number().nullable(),
});

export const InvoiceDraftSchema = z.object({
  supplierName: z.string(),
  registrationNumber: z.string(),
  partnerCode: z.string().nullable(),
  invoiceNumber: z.string(),
  issueDate: z.string().nullable(),
  dueDate: z.string().nullable(),
  bankDetails: z.string(),
  lines: z.array(DraftLineSchema),
  subtotal: z.number().nullable(),
  taxRows: z.array(
    z.object({
      rate: z.union([z.literal(8), z.literal(10)]).nullable(),
      taxableAmount: z.number().nullable(),
      tax: z.number().nullable(),
    }),
  ),
  total: z.number().nullable(),
});

export function strictJsonSchema(): Record<string, unknown> {
  const schema = z.toJSONSchema(ReadInvoiceSchema) as Record<string, unknown>;
  delete schema.$schema;
  return closeEveryObject(schema) as Record<string, unknown>;
}

function closeEveryObject(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(closeEveryObject);
  if (node === null || typeof node !== "object") return node;
  const copy: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node)) copy[key] = closeEveryObject(value);
  if (copy.type === "object" && copy.properties && typeof copy.properties === "object") {
    copy.additionalProperties = false;
    copy.required = Object.keys(copy.properties);
  }
  return copy;
}
