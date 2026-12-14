// Reads several uploaded invoices at once (AI_CONCURRENCY, default 3), then checks and registers them strictly
// in upload order, one at a time. Parallel reading makes a batch faster; the ordered second step keeps
// "which copy came first" predictable for the duplicate check. It also recovers work after a restart.
import { settings } from "../config.js";
import { allInvoices, findInvoice, updateInvoice } from "../storage/invoiceLedger.js";
import { checkAfterReading, readInvoiceFile } from "./processInvoice.js";

const waiting: string[] = [];
const jobs = new Map<string, Promise<boolean>>(); // kept until the invoice has been decided
let readingNow = 0;
const inOrder: string[] = [];
let deciding = false;

async function markFailed(id: string, error: unknown): Promise<void> {
  if (!findInvoice(id)) return;
  const reason = error instanceof Error ? error.message : "Unexpected error.";
  await updateInvoice(id, { status: "failed", failure: reason }, { by: "system", action: "failed", detail: reason });
}

export function enqueue(id: string): void {
  if (waiting.includes(id) || jobs.has(id) || inOrder.includes(id)) return;
  waiting.push(id);
  inOrder.push(id);
  startReading();
  void decideInOrder();
}

export function dropFromQueue(id: string): void {
  const position = waiting.indexOf(id);
  if (position < 0) return;
  waiting.splice(position, 1);
  inOrder.splice(inOrder.indexOf(id), 1);
  void decideInOrder();
}

export function queueLength(): number {
  return inOrder.length;
}

function startReading(): void {
  while (readingNow < settings.readingConcurrency && waiting.length > 0) {
    const id = waiting.shift()!;
    readingNow++;
    const job = readInvoiceFile(id).catch(async (error) => {
      await markFailed(id, error);
      return false;
    });
    jobs.set(id, job);
    void job.finally(() => {
      readingNow--;
      startReading();
    });
  }
}

async function decideInOrder(): Promise<void> {
  if (deciding) return;
  deciding = true;
  try {
    while (inOrder.length > 0) {
      const id = inOrder[0]!;
      const job = jobs.get(id);
      if (!job) {
        // Not started yet: wait for a reading slot to free up.
        await new Promise((resolve) => setTimeout(resolve, 100));
        continue;
      }
      if (await job) {
        try {
          await checkAfterReading(id);
        } catch (error) {
          await markFailed(id, error);
        }
      }
      inOrder.shift();
      jobs.delete(id);
    }
  } finally {
    deciding = false;
  }
}

export async function resumeAfterRestart(): Promise<void> {
  for (const invoice of allInvoices()) {
    if (invoice.status === "waiting" || invoice.status === "reading") {
      enqueue(invoice.id);
    }
    if (invoice.status === "registering") {
      await updateInvoice(
        invoice.id,
        {
          status: "needs_review",
          issues: [
            ...invoice.issues,
            { code: "accounting:interrupted", severity: "confirm", message: "Registration was interrupted by a restart. Check the accounting system's invoice list before approving again." },
          ],
        },
        { by: "system", action: "registration interrupted" },
      );
    }
  }
}
