// The facts every check needs besides the invoice itself: supplier master, what is already registered, and what the PDF says.
import type { ReadInvoice } from "../reading/invoiceSchema.js";

export interface Partner {
  partner_code: string;
  name: string;
  aliases: string[];
  registration_no: string;
}

export interface KnownInvoice {
  recordId: string | null;
  partnerCode: string;
  invoiceNumber: string;
  total: number;
  issueDate: string;
}

export interface CheckContext {
  partners: Partner[];
  alreadyRegistered: KnownInvoice[];
  knownBankDetails: Record<string, string>;
  pdfText: string | null;
  read: ReadInvoice | null;
  sameFileAs: string | null;
  /** The date to judge "too old" and "in the future" against, as YYYY-MM-DD. Defaults to today. */
  today?: string;
  /** Totals above this always go to a person. Defaults to ¥5,000,000. */
  maxAutoYen?: number;
}
