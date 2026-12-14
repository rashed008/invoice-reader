// Turns the text the AI copied off the page into real numbers, ISO dates and tax rates, and says what it could not convert.
import type { DraftLine, DraftTaxRow, InvoiceDraft, Issue, ReadInvoice, TaxRate } from "./invoiceSchema.js";

const eraStartYears: Record<string, number> = { 令和: 2018, 平成: 1988, 昭和: 1925 };

export function toHalfWidth(value: string): string {
  return value
    .replace(/[０-９Ａ-Ｚａ-ｚ]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xfee0))
    .replace(/[，、]/g, ",")
    .replace(/[．]/g, ".")
    .replace(/[／]/g, "/")
    .replace(/[－ー―]/g, "-")
    .replace(/[　]/g, " ");
}

export function parseAmount(printed: string | null): number | null {
  if (printed === null) return null;
  let text = toHalfWidth(printed).replace(/[¥￥円\s,]/g, "");
  if (text === "") return null;
  let negative = false;
  if (/^[△▲−-]/.test(text)) {
    negative = true;
    text = text.slice(1);
  } else if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1);
  }
  if (!/^\d+(\.\d+)?$/.test(text)) return Number.NaN;
  const value = Number(text);
  return negative ? -value : value;
}

function isRealDate(year: number, month: number, day: number): boolean {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function iso(year: number, month: number, day: number): string | null {
  if (!isRealDate(year, month, day)) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function parseDate(printed: string | null): string | null {
  if (printed === null) return null;
  const text = toHalfWidth(printed).replace(/\s/g, "");

  const era = text.match(/^(令和|平成|昭和)(元|\d{1,2})年(\d{1,2})月(\d{1,2})日?$/);
  if (era) {
    const eraYear = era[2] === "元" ? 1 : Number(era[2]);
    return iso(eraStartYears[era[1]] + eraYear, Number(era[3]), Number(era[4]));
  }

  const western = text.match(/^(\d{4})年(\d{1,2})月(\d{1,2})日?$/) ?? text.match(/^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})$/);
  if (western) return iso(Number(western[1]), Number(western[2]), Number(western[3]));

  return null;
}

export function parseTaxRate(printed: string | null): TaxRate | null | "unknown" {
  if (printed === null || printed.trim() === "") return null;
  const digits = toHalfWidth(printed).match(/(\d+(?:\.\d+)?)\s*%/);
  if (!digits) return "unknown";
  const rate = Number(digits[1]);
  if (rate === 10) return 10;
  if (rate === 8) return 8;
  return "unknown";
}

export function cleanRegistrationNumber(printed: string | null): string {
  if (!printed) return "";
  return toHalfWidth(printed).replace(/[\s-]/g, "").toUpperCase();
}

interface Converted {
  draft: InvoiceDraft;
  issues: Issue[];
}

export function draftFromReading(read: ReadInvoice): Converted {
  const issues: Issue[] = [];

  function amountField(printed: string | null, field: string, label: string): number | null {
    const value = parseAmount(printed);
    if (value !== null && Number.isNaN(value)) {
      issues.push({ code: `unreadable:${field}`, severity: "fix", field, message: `${label} "${printed}" is not a number I can use.` });
      return null;
    }
    return value;
  }

  function dateField(printed: string | null, field: string, label: string): string | null {
    const value = parseDate(printed);
    if (printed !== null && value === null) {
      issues.push({ code: `unreadable:${field}`, severity: "fix", field, message: `${label} "${printed}" is not a date I can convert.` });
    }
    return value;
  }

  function rateField(printed: string | null, field: string): TaxRate | null {
    const rate = parseTaxRate(printed);
    if (rate === "unknown") {
      issues.push({ code: `unreadable:${field}`, severity: "fix", field, message: `Tax rate "${printed}" is not 8% or 10%, the only rates the accounting system accepts.` });
      return null;
    }
    return rate;
  }

  const lines: DraftLine[] = read.lines.map((line, index) => ({
    description: line.description.trim(),
    quantity: amountField(line.quantity, `lines.${index}.quantity`, `Line ${index + 1} quantity`),
    unit: (line.unit ?? "").trim(),
    unitPrice: amountField(line.unit_price, `lines.${index}.unitPrice`, `Line ${index + 1} unit price`),
    taxRate: rateField(line.tax_rate, `lines.${index}.taxRate`),
    amount: amountField(line.amount, `lines.${index}.amount`, `Line ${index + 1} amount`),
  }));

  const taxRows: DraftTaxRow[] = read.tax_rows.map((row, index) => ({
    rate: rateField(row.rate, `taxRows.${index}.rate`),
    taxableAmount: amountField(row.taxable_amount, `taxRows.${index}.taxableAmount`, `Taxable amount for row ${index + 1}`),
    tax: amountField(row.tax, `taxRows.${index}.tax`, `Tax for row ${index + 1}`),
  }));

  const printedRates = [...new Set(taxRows.map((row) => row.rate).filter((rate): rate is TaxRate => rate !== null))];
  if (printedRates.length === 1) {
    for (const line of lines) {
      if (line.taxRate === null) line.taxRate = printedRates[0];
    }
  }

  const draft: InvoiceDraft = {
    supplierName: (read.supplier_name ?? "").trim(),
    registrationNumber: cleanRegistrationNumber(read.registration_number),
    partnerCode: null,
    invoiceNumber: toHalfWidth(read.invoice_number ?? "").trim(),
    issueDate: dateField(read.issue_date, "issueDate", "Issue date"),
    dueDate: dateField(read.due_date, "dueDate", "Due date"),
    bankDetails: (read.bank_details ?? "").trim(),
    lines,
    subtotal: amountField(read.subtotal, "subtotal", "Subtotal"),
    taxRows,
    total: amountField(read.total, "total", "Total"),
  };

  return { draft, issues };
}
