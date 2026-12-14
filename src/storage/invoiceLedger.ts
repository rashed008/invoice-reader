// Keeps every invoice, its status and its full history in data/ledger.json, written safely so a crash never corrupts it.
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { rename, writeFile } from "node:fs/promises";
import { settings, type ProviderName } from "../config.js";
import type { InvoiceDraft, Issue, ReadInvoice } from "../reading/invoiceSchema.js";

export type InvoiceStatus = "waiting" | "reading" | "needs_review" | "registering" | "registered" | "rejected" | "failed";

export interface HistoryEntry {
  at: string;
  by: string;
  action: string;
  detail?: string;
}

export interface InvoiceRecord {
  id: string;
  fileName: string;
  storedFile: string;
  mimeType: string;
  fileHash: string;
  uploadedAt: string;
  status: InvoiceStatus;
  provider: ProviderName | null;
  model: string | null;
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
  read: ReadInvoice | null;
  pdfText: string | null;
  draft: InvoiceDraft | null;
  issues: Issue[];
  acknowledged: string[];
  accountingId: string | null;
  failure: string | null;
  history: HistoryEntry[];
}

interface LedgerFile {
  invoices: InvoiceRecord[];
  bankDetailsBySupplier: Record<string, string>;
}

function load(): LedgerFile {
  mkdirSync(settings.uploadsDir, { recursive: true });
  if (!existsSync(settings.ledgerFile)) return { invoices: [], bankDetailsBySupplier: {} };
  return JSON.parse(readFileSync(settings.ledgerFile, "utf8")) as LedgerFile;
}

const ledger = load();
let pendingWrite: Promise<void> = Promise.resolve();

function persist(): Promise<void> {
  const snapshot = JSON.stringify(ledger, null, 2);
  pendingWrite = pendingWrite.catch(() => undefined).then(async () => {
    const temporary = `${settings.ledgerFile}.${process.pid}.tmp`;
    await writeFile(temporary, snapshot, "utf8");
    await rename(temporary, settings.ledgerFile);
  });
  return pendingWrite;
}

export function finishWriting(): Promise<void> {
  return pendingWrite;
}

export function allInvoices(): InvoiceRecord[] {
  return ledger.invoices;
}

export function findInvoice(id: string): InvoiceRecord | undefined {
  return ledger.invoices.find((invoice) => invoice.id === id);
}

export function knownBankDetails(): Record<string, string> {
  return ledger.bankDetailsBySupplier;
}

export async function rememberBankDetails(partnerCode: string, bankDetails: string): Promise<void> {
  if (!bankDetails || ledger.bankDetailsBySupplier[partnerCode]) return;
  ledger.bankDetailsBySupplier[partnerCode] = bankDetails;
  await persist();
}

export async function addInvoice(fields: Pick<InvoiceRecord, "fileName" | "storedFile" | "mimeType" | "fileHash">): Promise<InvoiceRecord> {
  const now = new Date().toISOString();
  const record: InvoiceRecord = {
    id: randomUUID(),
    ...fields,
    uploadedAt: now,
    status: "waiting",
    provider: null,
    model: null,
    inputTokens: 0,
    outputTokens: 0,
    costUsd: null,
    read: null,
    pdfText: null,
    draft: null,
    issues: [],
    acknowledged: [],
    accountingId: null,
    failure: null,
    history: [{ at: now, by: "system", action: "uploaded", detail: fields.fileName }],
  };
  ledger.invoices.push(record);
  await persist();
  return record;
}

export async function removeInvoice(id: string): Promise<InvoiceRecord> {
  const index = ledger.invoices.findIndex((invoice) => invoice.id === id);
  if (index < 0) throw new Error(`No invoice with id ${id}`);
  const [removed] = ledger.invoices.splice(index, 1);
  await persist();
  return removed!;
}

export async function updateInvoice(
  id: string,
  change: Partial<Omit<InvoiceRecord, "id" | "history">>,
  event?: Omit<HistoryEntry, "at">,
): Promise<InvoiceRecord> {
  const record = findInvoice(id);
  if (!record) throw new Error(`No invoice with id ${id}`);
  Object.assign(record, change);
  if (event) record.history.push({ at: new Date().toISOString(), ...event });
  await persist();
  return record;
}
