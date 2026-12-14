// Finds the supplier in the accounting system's master, trusting the tax registration number first and the name second.
import type { InvoiceDraft, Issue } from "../reading/invoiceSchema.js";
import { toHalfWidth } from "../reading/normalise.js";
import type { Partner } from "./checkTypes.js";

const companyForms = /株式会社|有限会社|合同会社|合資会社|合名会社|\(株\)|\(有\)|（株）|（有）|㈱|㈲/g;

export function comparableName(name: string): string {
  return toHalfWidth(name.normalize("NFKC")).replace(companyForms, "").replace(/[\s・.,]/g, "").toLowerCase();
}

function namesFor(partner: Partner): string[] {
  return [partner.name, ...partner.aliases].map(comparableName);
}

export function matchSupplier(draft: InvoiceDraft, partners: Partner[]): { partnerCode: string | null; issues: Issue[] } {
  const issues: Issue[] = [];
  const printedName = comparableName(draft.supplierName);
  const byNumber = draft.registrationNumber
    ? partners.find((partner) => partner.registration_no.toUpperCase() === draft.registrationNumber)
    : undefined;
  const byName = printedName ? partners.find((partner) => namesFor(partner).includes(printedName)) : undefined;

  if (draft.partnerCode) {
    const chosen = partners.find((partner) => partner.partner_code === draft.partnerCode);
    if (!chosen) {
      issues.push({ code: "supplier:unknown-code", severity: "fix", field: "partnerCode", message: `Supplier code ${draft.partnerCode} is not in the accounting system.` });
      return { partnerCode: null, issues };
    }
    if (draft.registrationNumber && chosen.registration_no.toUpperCase() !== draft.registrationNumber) {
      issues.push({
        code: "supplier:number-differs",
        severity: "confirm",
        field: "partnerCode",
        message: `You chose ${chosen.name}, but the invoice's registration number ${draft.registrationNumber} belongs to ${byNumber ? byNumber.name : "no supplier in the master"}.`,
      });
    }
    return { partnerCode: chosen.partner_code, issues };
  }

  if (byNumber && byName && byNumber.partner_code !== byName.partner_code) {
    issues.push({
      code: "supplier:conflict",
      severity: "fix",
      field: "partnerCode",
      message: `The name matches ${byName.name} but the registration number matches ${byNumber.name}. Choose the right supplier.`,
    });
    return { partnerCode: null, issues };
  }

  if (byNumber) return { partnerCode: byNumber.partner_code, issues };

  if (byName) {
    issues.push({
      code: "supplier:name-only",
      severity: "confirm",
      field: "partnerCode",
      message: draft.registrationNumber
        ? `Matched ${byName.name} by name, but the registration number ${draft.registrationNumber} is not the one on file (${byName.registration_no}).`
        : `Matched ${byName.name} by name only. No registration number was found on the invoice.`,
    });
    return { partnerCode: byName.partner_code, issues };
  }

  issues.push({
    code: "supplier:not-in-master",
    severity: "fix",
    field: "partnerCode",
    message: `"${draft.supplierName || "Unknown supplier"}"${draft.registrationNumber ? ` (${draft.registrationNumber})` : ""} is not in the accounting system's supplier list. It cannot be registered until the supplier is added, or you pick the right one.`,
  });
  return { partnerCode: null, issues };
}
