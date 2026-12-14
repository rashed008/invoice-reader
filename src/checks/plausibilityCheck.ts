// Values that are valid for the accounting system but unusual enough that a person should look before anything is registered.
import type { InvoiceDraft, Issue } from "../reading/invoiceSchema.js";

const yen = (value: number) => `¥${value.toLocaleString("en-AU")}`;

function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export const plausibilityLimits = {
  defaultMaxAutoYen: 5_000_000,
  futureIssueDays: 31,
  oldIssueDays: 730,
  longestTermsDays: 180,
};

export function checkPlausibility(draft: InvoiceDraft, today: string, maxAutoYen: number): Issue[] {
  const issues: Issue[] = [];

  if (draft.total !== null && draft.total <= 0) {
    issues.push({
      code: "plausible:not-positive",
      severity: "confirm",
      field: "total",
      message: `The total is ${yen(draft.total)}. A zero or negative total is usually a credit note (返品・値引) rather than a bill to pay. Confirm it should be registered as an invoice.`,
    });
  }
  if (draft.total !== null && draft.total > maxAutoYen) {
    issues.push({
      code: "plausible:large",
      severity: "confirm",
      field: "total",
      message: `The total of ${yen(draft.total)} is above the ${yen(maxAutoYen)} limit for automatic registration. Confirm the amount against the document.`,
    });
  }
  if (draft.issueDate && draft.issueDate > addDays(today, plausibilityLimits.futureIssueDays)) {
    issues.push({
      code: "plausible:future-date",
      severity: "confirm",
      field: "issueDate",
      message: `The issue date ${draft.issueDate} is more than a month in the future. The year may have been misread.`,
    });
  }
  if (draft.issueDate && draft.issueDate < addDays(today, -plausibilityLimits.oldIssueDays)) {
    issues.push({
      code: "plausible:old-date",
      severity: "confirm",
      field: "issueDate",
      message: `The issue date ${draft.issueDate} is more than two years ago. The year may have been misread, or this is an old invoice sent again.`,
    });
  }
  if (draft.issueDate && draft.dueDate && draft.dueDate > addDays(draft.issueDate, plausibilityLimits.longestTermsDays)) {
    issues.push({
      code: "plausible:long-terms",
      severity: "confirm",
      field: "dueDate",
      message: `The due date ${draft.dueDate} is more than six months after the issue date. Check the year of both dates.`,
    });
  }
  return issues;
}
