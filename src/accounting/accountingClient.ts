// Talks to the client's accounting API exactly as documented, and turns its error codes into plain answers.
import { settings } from "../config.js";
import type { Partner } from "../checks/checkTypes.js";
import type { RegistrationPayload } from "./buildPayload.js";

interface Envelope<T> {
  success: boolean;
  data: T | null;
  error: { code: string; message: string; details: unknown } | null;
}

export interface RegisteredRecord {
  accounting_id: string;
  partner_code: string;
  invoice_number: string;
  issue_date: string;
  due_date: string;
  subtotal: number;
  tax_amount: number;
  total_amount: number;
}

export type RegistrationResult =
  | { ok: true; record: RegisteredRecord }
  | { ok: false; code: string; message: string; details: unknown };

export class AccountingUnavailable extends Error {}

async function call<T>(method: string, path: string, body?: unknown): Promise<{ status: number; envelope: Envelope<T> }> {
  let response: Response;
  try {
    response = await fetch(`${settings.accountingApiUrl}${path}`, {
      method,
      headers: { "Content-Type": "application/json", "X-API-Key": settings.accountingApiKey },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new AccountingUnavailable("The accounting system is not reachable.");
  }
  const envelope = (await response.json().catch(() => null)) as Envelope<T> | null;
  if (!envelope || typeof envelope.success !== "boolean") {
    throw new AccountingUnavailable(`The accounting system sent an unexpected reply (HTTP ${response.status}).`);
  }
  if (response.status === 401) {
    throw new AccountingUnavailable("The accounting system rejected the API key. Check ACCOUNTING_API_KEY in .env.");
  }
  return { status: response.status, envelope };
}

export async function accountingIsUp(): Promise<boolean> {
  try {
    const response = await fetch(`${settings.accountingApiUrl}/health`, { signal: AbortSignal.timeout(2000) });
    return response.ok;
  } catch {
    return false;
  }
}

let partnerCache: { partners: Partner[]; fetchedAt: number } | null = null;

export async function fetchPartners(): Promise<Partner[]> {
  if (partnerCache && Date.now() - partnerCache.fetchedAt < 60_000) return partnerCache.partners;
  const { envelope } = await call<{ partners: Partner[] }>("GET", "/partners");
  if (!envelope.success || !envelope.data) throw new AccountingUnavailable("Could not load the supplier list.");
  partnerCache = { partners: envelope.data.partners, fetchedAt: Date.now() };
  return partnerCache.partners;
}

export async function fetchRegisteredInvoices(): Promise<RegisteredRecord[]> {
  const { envelope } = await call<{ invoices: RegisteredRecord[] }>("GET", "/invoices");
  if (!envelope.success || !envelope.data) throw new AccountingUnavailable("Could not load registered invoices.");
  return envelope.data.invoices;
}

const plainReasons: Record<string, string> = {
  PARTNER_NOT_FOUND: "The accounting system does not know this supplier.",
  UNKNOWN_TAX_CODE: "The accounting system does not accept one of the tax codes.",
  DUE_DATE_BEFORE_ISSUE_DATE: "The due date is before the issue date.",
  DUPLICATE_INVOICE: "This invoice number is already registered for this supplier.",
  AMOUNT_MISMATCH: "The accounting system recalculated the amounts and they do not match.",
  VALIDATION_ERROR: "The accounting system rejected the format of a field.",
};

export async function registerInvoice(payload: RegistrationPayload): Promise<RegistrationResult> {
  const { envelope } = await call<RegisteredRecord>("POST", "/invoices", payload);
  if (envelope.success && envelope.data) return { ok: true, record: envelope.data };
  const code = envelope.error?.code ?? "UNKNOWN";
  return {
    ok: false,
    code,
    message: `${plainReasons[code] ?? "The accounting system refused the invoice."} (${envelope.error?.message ?? code})`,
    details: envelope.error?.details ?? null,
  };
}
