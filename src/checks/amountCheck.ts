// Recalculates every amount exactly the way the accounting system does: per tax rate, on that rate's subtotal, rounded down.
import type { InvoiceDraft, Issue, TaxRate } from "../reading/invoiceSchema.js";

export interface ExpectedAmounts {
  subtotal: number;
  taxByRate: { rate: TaxRate; taxableAmount: number; tax: number }[];
  tax: number;
  total: number;
}

const yen = (value: number) => `¥${value.toLocaleString("en-AU")}`;

export function expectedAmounts(draft: InvoiceDraft): ExpectedAmounts | null {
  if (draft.lines.length === 0) return null;
  if (draft.lines.some((line) => line.amount === null || line.taxRate === null)) return null;

  const baseByRate = new Map<TaxRate, number>();
  for (const line of draft.lines) {
    const rate = line.taxRate as TaxRate;
    baseByRate.set(rate, (baseByRate.get(rate) ?? 0) + (line.amount as number));
  }
  const taxByRate = [...baseByRate.entries()]
    .sort(([a], [b]) => b - a)
    .map(([rate, taxableAmount]) => ({ rate, taxableAmount, tax: Math.floor((taxableAmount * rate) / 100) }));
  const subtotal = [...baseByRate.values()].reduce((sum, value) => sum + value, 0);
  const tax = taxByRate.reduce((sum, row) => sum + row.tax, 0);
  return { subtotal, taxByRate, tax, total: subtotal + tax };
}

export function checkAmounts(draft: InvoiceDraft): Issue[] {
  const issues: Issue[] = [];

  draft.lines.forEach((line, index) => {
    const label = `Line ${index + 1} (${line.description || "no description"})`;
    if (line.amount === null) {
      issues.push({ code: `amount:missing:${index}`, severity: "fix", field: `lines.${index}.amount`, message: `${label} has no amount.` });
      return;
    }
    if (!Number.isInteger(line.amount)) {
      issues.push({ code: `amount:decimal:${index}`, severity: "fix", field: `lines.${index}.amount`, message: `${label} amount has decimals. The accounting system only takes whole yen.` });
    }
    if (line.taxRate === null) {
      issues.push({ code: `amount:no-rate:${index}`, severity: "fix", field: `lines.${index}.taxRate`, message: `${label} has no tax rate and the invoice uses more than one rate. Choose 8% or 10%.` });
    }
    if (line.quantity !== null && line.unitPrice !== null && Math.round(line.quantity * line.unitPrice) !== line.amount) {
      issues.push({
        code: `amount:line-maths:${index}`,
        severity: "fix",
        field: `lines.${index}.amount`,
        message: `${label}: ${line.quantity} × ${yen(line.unitPrice)} = ${yen(Math.round(line.quantity * line.unitPrice))}, but the amount shows ${yen(line.amount)}.`,
      });
    }
    if ((line.quantity !== null && !Number.isInteger(line.quantity)) || (line.unitPrice !== null && !Number.isInteger(line.unitPrice))) {
      issues.push({ code: `amount:decimal-detail:${index}`, severity: "confirm", message: `${label} has a decimal quantity or unit price (${line.quantity ?? "-"} × ${line.unitPrice ?? "-"}). The accounting system only takes whole numbers, so both will be sent empty and only the amount is recorded. Tick to confirm that is acceptable for this invoice.` });
    }
  });

  const expected = expectedAmounts(draft);
  if (!expected) return issues;

  if (draft.subtotal === null) {
    issues.push({ code: "amount:no-subtotal", severity: "fix", field: "subtotal", message: `No subtotal was read. The lines add up to ${yen(expected.subtotal)}.` });
  } else if (draft.subtotal !== expected.subtotal) {
    issues.push({ code: "amount:subtotal", severity: "fix", field: "subtotal", message: `Subtotal shows ${yen(draft.subtotal)}, but the lines add up to ${yen(expected.subtotal)}. Check each line and the sign of any discount (△).` });
  }

  for (const row of expected.taxByRate) {
    const printedRow = draft.taxRows.find((printed) => printed.rate === row.rate);
    if (!printedRow || printedRow.tax === null) {
      issues.push({ code: `amount:tax-missing:${row.rate}`, severity: "fix", field: "taxRows", message: `The lines include ${row.rate}% items, but no ${row.rate}% tax was read. Expected ${yen(row.tax)}.` });
      continue;
    }
    if (printedRow.taxableAmount !== null && printedRow.taxableAmount !== row.taxableAmount) {
      issues.push({ code: `amount:tax-base:${row.rate}`, severity: "fix", field: "taxRows", message: `${row.rate}% taxable amount shows ${yen(printedRow.taxableAmount)}, but the ${row.rate}% lines add up to ${yen(row.taxableAmount)}.` });
    }
    if (printedRow.tax !== row.tax) {
      const closeCall = Math.abs(printedRow.tax - row.tax) <= 1;
      issues.push({
        code: `amount:tax:${row.rate}`,
        severity: "fix",
        field: "taxRows",
        message: closeCall
          ? `${row.rate}% tax shows ${yen(printedRow.tax)}, but the accounting system rounds down to ${yen(row.tax)}. The supplier rounded differently. Confirm with them before changing it.`
          : `${row.rate}% tax shows ${yen(printedRow.tax)}, but ${row.rate}% of ${yen(row.taxableAmount)} rounded down is ${yen(row.tax)}.`,
      });
    }
  }

  for (const printed of draft.taxRows) {
    if (printed.rate !== null && !expected.taxByRate.some((row) => row.rate === printed.rate)) {
      issues.push({ code: `amount:tax-extra:${printed.rate}`, severity: "fix", field: "taxRows", message: `A ${printed.rate}% tax row was read, but no line is at ${printed.rate}%.` });
    }
  }

  if (draft.total === null) {
    issues.push({ code: "amount:no-total", severity: "fix", field: "total", message: `No total was read. Expected ${yen(expected.total)}.` });
  } else if (draft.total !== expected.total) {
    const printedTax = draft.taxRows.reduce((sum, row) => sum + (row.tax ?? 0), 0);
    const ownMathsWrong = draft.subtotal !== null && draft.subtotal + printedTax !== draft.total;
    issues.push({
      code: "amount:total",
      severity: "fix",
      field: "total",
      message: ownMathsWrong
        ? `The invoice's own maths is wrong: subtotal ${yen(draft.subtotal as number)} + tax ${yen(printedTax)} = ${yen((draft.subtotal as number) + printedTax)}, but it prints a total of ${yen(draft.total)}. Contact the supplier before paying.`
        : `Total shows ${yen(draft.total)}, but the accounting system will calculate ${yen(expected.total)}.`,
    });
  }

  return issues;
}
