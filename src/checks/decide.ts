// Runs every check and decides whether an invoice can be registered on its own or must wait for a person.
import type { InvoiceDraft, Issue } from "../reading/invoiceSchema.js";
import { checkAmounts } from "./amountCheck.js";
import type { CheckContext } from "./checkTypes.js";
import { checkDuplicates } from "./duplicateCheck.js";
import { checkFields } from "./fieldCheck.js";
import { checkBankDetails, checkHandwritingAndDoubts } from "./handwritingCheck.js";
import { checkAgainstPdfText } from "./pdfTextCheck.js";
import { checkPlausibility, plausibilityLimits } from "./plausibilityCheck.js";
import { matchSupplier } from "./supplierMatch.js";

export interface CheckOutcome {
  draft: InvoiceDraft;
  issues: Issue[];
}

export function runChecks(input: InvoiceDraft, context: CheckContext, earlierIssues: Issue[] = []): CheckOutcome {
  const supplier = matchSupplier(input, context.partners);
  const draft: InvoiceDraft = { ...input, partnerCode: supplier.partnerCode };

  const found = [
    ...earlierIssues,
    ...supplier.issues,
    ...checkFields(draft),
    ...checkAmounts(draft),
    ...checkDuplicates(draft, context.alreadyRegistered, context.sameFileAs),
    ...checkBankDetails(draft, context.knownBankDetails),
    ...checkAgainstPdfText(draft, context.pdfText),
    ...checkPlausibility(draft, context.today ?? new Date().toISOString().slice(0, 10), context.maxAutoYen ?? plausibilityLimits.defaultMaxAutoYen),
    ...checkHandwritingAndDoubts(context.read),
  ];

  const seenFields = new Set<string>();
  const seenCodes = new Set<string>();
  const issues = found.filter((issue) => {
    if (seenCodes.has(issue.code)) return false;
    seenCodes.add(issue.code);
    if (issue.severity === "fix" && issue.field) {
      if (seenFields.has(issue.field) && issue.code.startsWith("field:")) return false;
      seenFields.add(issue.field);
    }
    return true;
  });

  return { draft, issues };
}

export function blockingIssues(issues: Issue[], acknowledged: string[]): Issue[] {
  return issues.filter((issue) => issue.severity === "fix" || (issue.severity === "confirm" && !acknowledged.includes(issue.code)));
}

export function canRegisterWithoutReview(issues: Issue[]): boolean {
  return issues.every((issue) => issue.severity === "note");
}
