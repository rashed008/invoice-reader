// Runs the 12 sample invoices, as an AI would return them, through every check and the real mock accounting API.
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { readFileSync } from "node:fs";
import { after, before, describe, it } from "node:test";
import { parseAmount, parseDate, draftFromReading } from "../build/reading/normalise.js";
import { runChecks, canRegisterWithoutReview } from "../build/checks/decide.js";
import { pdfTextLayer } from "../build/reading/pdfText.js";
import { sampleReadings as readings } from "../build/reading/providers/sampleReadings.js";

const samples = new URL("../../take-home/invoices/", import.meta.url);

const partners = [
  { partner_code: "P-1001", name: "株式会社山田製作所", aliases: ["ヤマダ製作所", "山田製作所"], registration_no: "T1010001000101" },
  { partner_code: "P-1002", name: "有限会社佐藤商店", aliases: ["佐藤商店"], registration_no: "T2020002000202" },
  { partner_code: "P-1003", name: "東京フーズ株式会社", aliases: ["東京フーズ"], registration_no: "T3030003000303" },
  { partner_code: "P-1004", name: "大阪機械工業株式会社", aliases: ["大阪機械", "大阪機械工業"], registration_no: "T4040004000404" },
  { partner_code: "P-1005", name: "みらいITソリューションズ株式会社", aliases: ["みらいIT", "みらいITソリューションズ"], registration_no: "T5050005000505" },
];

async function check(number, alreadyRegistered = []) {
  const pdfFile = new URL(`invoice_${number}.pdf`, samples);
  let pdfText = null;
  try {
    pdfText = await pdfTextLayer(readFileSync(pdfFile));
  } catch {
    pdfText = null;
  }
  const converted = draftFromReading(readings[number]);
  return runChecks(converted.draft, { partners, alreadyRegistered, knownBankDetails: {}, pdfText, read: readings[number], sameFileAs: null, today: "2026-03-01" }, converted.issues);
}

const codes = (outcome) => outcome.issues.filter((issue) => issue.severity !== "note").map((issue) => issue.code);

describe("turning printed text into values", () => {
  it("reads Japanese amounts, including the △ minus sign and full-width digits", () => {
    assert.equal(parseAmount("△30,000"), -30000);
    assert.equal(parseAmount("¥１４７,０００"), 147000);
    assert.equal(parseAmount("12.5"), 12.5);
    assert.ok(Number.isNaN(parseAmount("abc")));
  });
  it("converts Japanese era and western dates to ISO", () => {
    assert.equal(parseDate("令和8年2月5日"), "2026-02-05");
    assert.equal(parseDate("令和元年5月1日"), "2019-05-01");
    assert.equal(parseDate("2026/01/18"), "2026-01-18");
    assert.equal(parseDate("2026年2月30日"), null);
  });
});

describe("the 12 sample invoices", () => {
  for (const number of ["01", "02", "03", "05", "06", "11", "12"]) {
    it(`invoice ${number} passes every check and can be registered on its own`, async () => {
      const outcome = await check(number);
      assert.deepEqual(codes(outcome), []);
      assert.ok(canRegisterWithoutReview(outcome.issues));
      assert.ok(outcome.draft.partnerCode);
    });
  }

  it("invoice 06 printed as ヤマダ製作所 is matched to P-1001", async () => {
    assert.equal((await check("06")).draft.partnerCode, "P-1001");
  });

  it("invoice 11's era dates become 2026-02-05 and 2026-03-31", async () => {
    const { draft } = await check("11");
    assert.equal(draft.issueDate, "2026-02-05");
    assert.equal(draft.dueDate, "2026-03-31");
  });

  it("invoice 12's discount is negative", async () => {
    assert.equal((await check("12")).draft.lines[2].amount, -30000);
  });

  it("invoice 04 goes to review because of the handwritten receipt stamp", async () => {
    const outcome = await check("04");
    assert.deepEqual(codes(outcome), ["handwriting:0"]);
    assert.equal(canRegisterWithoutReview(outcome.issues), false);
  });

  it("invoice 07 is caught as a duplicate of invoice 01", async () => {
    const first = (await check("01")).draft;
    const outcome = await check("07", [{ recordId: "01", partnerCode: first.partnerCode, invoiceNumber: first.invoiceNumber, total: first.total, issueDate: first.issueDate }]);
    assert.ok(codes(outcome).includes("duplicate:registered"));
  });

  it("invoice 08 goes to review for the handwritten due-date change", async () => {
    const outcome = await check("08");
    assert.deepEqual(codes(outcome), ["handwriting:0", "handwriting:1"]);
  });

  it("invoice 09 is held because its printed total is ¥1 more than subtotal plus tax", async () => {
    const outcome = await check("09");
    assert.deepEqual(codes(outcome), ["amount:total"]);
    assert.match(outcome.issues.find((issue) => issue.code === "amount:total").message, /own maths is wrong/);
  });

  it("invoice 10 is held because the supplier is not in the master", async () => {
    assert.deepEqual(codes(await check("10")), ["supplier:not-in-master"]);
  });

  it("a decimal quantity is held for a person to confirm, not registered automatically", () => {
    const weighed = structuredClone(readings["05"]);
    weighed.lines[1].quantity = "2.5";
    weighed.lines[1].unit_price = "28,800";
    const converted = draftFromReading(weighed);
    const outcome = runChecks(converted.draft, { partners, alreadyRegistered: [], knownBankDetails: {}, pdfText: null, read: weighed, sameFileAs: null }, converted.issues);
    assert.ok(codes(outcome).includes("amount:decimal-detail:1"));
    assert.equal(canRegisterWithoutReview(outcome.issues), false);
  });

  it("a misread PDF amount is caught by the PDF's own text", async () => {
    const misread = structuredClone(readings["01"]);
    misread.lines[0].amount = "160,000";
    misread.subtotal = "314,000";
    misread.tax_rows[0] = { rate: "10%", taxable_amount: "314,000", tax: "31,400" };
    misread.total = "345,400";
    const converted = draftFromReading(misread);
    const pdfText = await pdfTextLayer(readFileSync(new URL("invoice_01.pdf", samples)));
    const outcome = runChecks(converted.draft, { partners, alreadyRegistered: [], knownBankDetails: {}, pdfText, read: misread, sameFileAs: null });
    assert.ok(codes(outcome).includes("pdf-text:mismatch"));
  });
});

describe("unusual but valid invoices go to a person", () => {
  const clean = async (change) => {
    const outcome = await check("01");
    const draft = { ...outcome.draft, ...change };
    return runChecks(draft, { partners, alreadyRegistered: [], knownBankDetails: {}, pdfText: null, read: readings["01"], sameFileAs: null, today: "2026-03-01" });
  };
  const held = (outcome, code) => {
    assert.ok(codes(outcome).includes(code), `expected ${code}, got ${codes(outcome).join(",")}`);
    assert.equal(canRegisterWithoutReview(outcome.issues), false);
  };
  it("a credit note or zero total is never registered on its own", async () => {
    const outcome = await check("01");
    const lines = [{ ...outcome.draft.lines[0], quantity: null, unitPrice: null, amount: -50000 }];
    held(await clean({ lines, subtotal: -50000, taxRows: [{ rate: 10, taxableAmount: -50000, tax: -5000 }], total: -55000 }), "plausible:not-positive");
  });
  it("a total above the automatic limit is held", async () => {
    const outcome = await check("01");
    const lines = [{ ...outcome.draft.lines[0], quantity: null, unitPrice: null, amount: 980000000 }];
    held(await clean({ lines, subtotal: 980000000, taxRows: [{ rate: 10, taxableAmount: 980000000, tax: 98000000 }], total: 1078000000 }), "plausible:large");
  });
  it("a year misread into the future or the distant past is held", async () => {
    held(await clean({ issueDate: "2062-01-07", dueDate: "2062-02-28" }), "plausible:future-date");
    held(await clean({ issueDate: "1999-01-07", dueDate: "1999-02-28" }), "plausible:old-date");
  });
  it("payment terms longer than six months are held", async () => {
    held(await clean({ dueDate: "2031-02-28" }), "plausible:long-terms");
  });
});

describe("a reading that never comes back", () => {
  it("is cancelled at the deadline instead of stopping the queue", async () => {
    const { readWithDeadline } = await import("../build/reading/pickReader.js");
    let cancelled = false;
    const silent = { provider: "demo", model: "test", read: (_file, signal) => new Promise(() => signal.addEventListener("abort", () => (cancelled = true))) };
    const started = Date.now();
    await assert.rejects(readWithDeadline(silent, { bytes: Buffer.alloc(0), mimeType: "image/png", fileName: "x" }, 0.2), /did not answer within/);
    assert.ok(Date.now() - started < 2000);
    assert.equal(cancelled, true);
  });
});

describe("against the client's mock accounting API", { skip: !process.env.ACCOUNTING_API_KEY && "set ACCOUNTING_API_KEY to run" }, () => {
  let api: ChildProcess;
  let registerInvoice;
  let buildPayload;

  before(async () => {
    api = spawn("python3", [new URL("../accounting_api.py", import.meta.url).pathname], { stdio: "ignore" });
    for (let attempt = 0; attempt < 40; attempt++) {
      try {
        if ((await fetch("http://localhost:8080/health")).ok) break;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    }
    ({ registerInvoice } = await import("../build/accounting/accountingClient.js"));
    ({ buildPayload } = await import("../build/accounting/buildPayload.js"));
  });

  after(() => api?.kill());

  it("registers every clean sample and the API agrees with our maths", async () => {
    for (const number of ["01", "02", "03", "05", "06", "11", "12"]) {
      const result = await registerInvoice(buildPayload((await check(number)).draft));
      assert.equal(result.ok, true, `${number}: ${result.ok ? "" : result.message}`);
    }
  });

  it("the API itself rejects invoice 09 as printed, which is why we hold it", async () => {
    const result = await registerInvoice(buildPayload((await check("09")).draft));
    assert.equal(result.ok, false);
    assert.equal(result.code, "AMOUNT_MISMATCH");
  });

  it("the API rejects invoice 07 as a duplicate", async () => {
    const result = await registerInvoice(buildPayload((await check("07")).draft));
    assert.equal(result.code, "DUPLICATE_INVOICE");
  });
});
