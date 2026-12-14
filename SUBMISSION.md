# Submission

- Name: Md Rashed Pervez
- Submission date (YYYY-MM-DD): 2026-12-14
- Hours actually spent: 5 hours 27 minutes
- Repository / how to run it: this folder. Needs Node.js 20+ and Python 3.9+ (for the mock accounting API).
  1. Copy `.env.example` to `.env` and add the accounting API key from section 1 of the assignment as `ACCOUNTING_API_KEY`.
  2. Choose how invoices are read:
     - **Free, as I tested it:** `AI_PROVIDER=openrouter`, a free OpenRouter key as `OPENROUTER_API_KEY`, and `AI_CONCURRENCY=1` to respect the free rate limits.
     - **No AI key:** `AI_PROVIDER=demo` uses hand-typed readings of the 12 samples. The checks, review screen and registration are all real.
     - **Paid key:** Claude, Gemini or OpenAI also work (settings in `docs/SETUP.md`). Why I did not use Gemini is in section 4.
  3. Run `npm install && npm start`. The review screen opens at http://localhost:3000 and the mock accounting API starts on its own.

Thank you for taking the time to review this. I have tried to explain why I made each choice, including what I decided not to do.

## 1. Understanding the request

**What the client described:** the accounting staff type every supplier invoice by hand, month-end close often means overtime, and a typo recently came close to paying the same invoice twice. Mr Yamashita wants AI to read invoices of any layout (text PDFs, copier scans, handwritten notes), enter them into the accounting system they already use, and to see something working first.

**What I set out to solve:** less typing, without creating a faster way to pay the wrong amount. Two things mattered more than how much gets automated:

1. **Nothing wrong reaches the accounting system without a person seeing it.** The API cannot edit or delete a single invoice, so a mistake there is expensive to undo.
2. **The same invoice is never registered twice.** This was the CEO's actual near-miss, so I treated it as the real pain point.

So I built a reader with a gatekeeper: the AI copies what is printed, plain code checks it, clean invoices go straight in, and everything else waits on a review screen that gives the reason in plain words.

## 2. What you would have asked the client

| What you wanted to ask | The assumption you made | Why |
|---|---|---|
| Who will review the invoices? | Your accounting staff, on the review screen, with the original invoice next to the fields. | Checking a value is much quicker than typing it again, and the invoice is right there to compare. |
| What does handwriting on your invoices usually mean? | Any handwriting or stamp sends the invoice to a person. | On sample 08 a note changes the due date; on sample 04 it is only a "received" stamp. Software cannot safely tell these apart. |
| If a printed total does not add up, who decides? | The invoice is held and a person decides, usually after asking the supplier. The system never changes an amount itself. | Changing an amount so the system accepts it would record something the supplier never billed (sample 09). |
| How are new suppliers added to your supplier list? | An unknown supplier is held, never matched to a similar name. | The wrong match could mean paying the wrong company (sample 10). |
| May invoices be sent to an AI service overseas, and on what terms? | Yes, for this demonstration only, one AI service at a time, with no automatic switching to another. | I needed this to build anything. Before real invoices are used, you would confirm where data may go and how long it is kept, with proper legal advice. |
| How do you fix an invoice entered wrongly? | Registered invoices cannot be changed from this tool. | The accounting system cannot edit or delete a single invoice. |
| How many invoices a month, and how quickly must they be entered? | About 1,000 a month; a few minutes per invoice is fine. | Reading three at a time and registering one at a time, in upload order, is enough. Costs stay predictable, and if an invoice arrives twice the first copy wins. |
| How should decimal quantities, such as 2.5 kg, be recorded, when the system only takes whole numbers? | Quantity and unit price are left empty, the exact amount is kept, and a person must tick that this is fine. | The system allows empty values and the amount is what gets paid. Rounding would record a wrong number, and no printed value should be dropped without a person agreeing. |
| Which invoices are too unusual to register automatically, even when the numbers add up? | Totals over ¥5,000,000 (a setting), zero or negative totals (credit notes), issue dates over a month ahead or two years old, and payment terms over six months go to a person. | The system accepts all of these, so nothing else would stop them. A misread year or a credit note entered as a bill is easy to miss once booked. |
| What unit should be entered when none is printed? | 式 when there is no quantity, otherwise "-", with a note for the reviewer. | The system needs a unit, and picking a specific one would be guessing. |

## 3. Scoping decisions

**What you built**

In priority order: safety first (nothing wrong reaches the books, no duplicates), then the review screen, then conveniences. A fast tool that books a wrong invoice is worse than no tool.

1. **AI reading** with Claude, Gemini, OpenAI or OpenRouter, chosen in `.env`. All return the same strict format: text as printed, never calculated values.
2. **Plain-code conversion** of Japanese era dates, full-width digits, △ for minus, ¥ signs and commas.
3. **Checks:** subtotal, tax and total recalculated exactly as the accounting API does; line maths (quantity × unit price = amount); supplier matched by tax registration number; duplicates against our records, the accounting system's list and identical files; handwriting and stamps; bank details that differ from earlier invoices; decimal quantities or prices the API cannot store; values the API would accept but are unusual (credit notes, zero totals, totals above ¥5,000,000, implausible dates, very long payment terms); and, for text PDFs, a cross-check against the PDF's own text.
4. **Clean invoices register automatically; everything else goes to review.** Some findings must be fixed, others ticked as checked. Every action records the reviewer's name, and a full history is kept.
5. **A review screen:** batch upload of files or a folder, the reason for every held invoice, the document beside editable fields, live recalculation, keyboard shortcuts, Japanese/English switch, a month-end overview, and Registered and Rejected lists with search, supplier and month filters, and CSV export for Excel.
6. **Read in parallel, register in order.** Up to three invoices are read at once (a setting); checking and registering then run one at a time in upload order, so the first copy of a duplicate wins and the API never gets parallel writes. Tested 13 times with random reading delays and up to ten parallel readings: every run gave the same result for all 12 samples, in the same order.
7. **A time limit on every AI reading** (three minutes by default). A provider that stops answering is cancelled and the invoice is marked "Could not read" with a Retry button, so one stuck request cannot hold up the queue.
8. **A small MCP server** over the same app, so an AI assistant can use it. Its register tool refuses anything that needs a person.
9. **Tests:** all 12 samples through the checks, a deliberately misread PDF, a decimal-quantity case, the unusual-value rules, the reading time limit, and registration against the mock API, which rejects 07 and 09 as expected.

**What you left out, and why**

- **Sign-in, roles and a database.** It runs locally only (127.0.0.1) with a JSON ledger. Right for a first demonstration; the first thing production needs (section 7).
- **Measuring every AI provider.** I built the logic first with hand-typed readings (a clearly labelled demo mode), so no money was spent while the checks were changing, then ran live readings on free tiers, Gemini's and then OpenRouter's (sections 4 and 7). A full comparison on the same 12 files is left for later.
- **Invoices split across several photos.** One file is one invoice. PDFs of any length work.
- **HEIC photos.** Save as JPG first; it avoids an extra dependency for a rare case.
- **Highlighting handwriting on the image.** The finding describes where it is, which I felt was enough for now.

## 4. Design and technology choices

```
browser / MCP client ─► local web API ─► queue ─► AI reader (Claude | Gemini | OpenAI | OpenRouter | demo)
                                                        │ printed text only, strict JSON format
                                                        ▼
                                  convert text ─► checks (plain code) ─► decide
                                                                          ├─ clean ─► accounting API
                                                                          └─ held ─► review screen ─► accounting API
                                  ledger.json: every invoice, its findings and its history
```

- **TypeScript on Node, no web framework.** The server is small; fewer dependencies mean less to review and patch.
- **The AI copies, the code calculates.** The model returns values exactly as printed (including △ and era dates) and I convert them. A model that "helpfully" corrects a total would hide exactly the error we need to catch.
- **A strict output format for every provider,** using each provider's structured-output mode, then validated again with the same schema, so a malformed reading is caught before any check runs.
- **The provider is a setting,** so the client can pick one that fits their data-handling rules and compare them on the same samples. Claude, Gemini and OpenAI read PDFs directly; for OpenRouter, pages are turned into images first (below).
- **Live testing: Gemini's free tier first.** I chose Gemini Flash because it costs nothing for 12 invoices, reads images and PDFs directly, and a fast, low-cost model is realistic for 1,000 invoices a month. In practice the free tier was hard going: some readings waited over three minutes, several returned "service overloaded" (503), and on one run six invoices were turned away by its rate limit. None of this came from the invoices or the checks, but I could not reliably get through all 12 in one sitting.
- **Then OpenRouter, rather than paying.** Claude and OpenAI would have worked well, but they need paid credit and I wanted this free to run. OpenRouter offers several free image-reading models behind one key, so when one model's free pool was busy I could switch with one setting. With `meta/muse-ember-1.1:free`, all 12 samples were read in 6 to 14 seconds each in my test. Free accounts cannot send PDF files, so the app turns each PDF page into an image on the computer first; supplier names, invoice numbers and dates came through correctly on all four PDFs, including the scanned one. The demo video shows a full run through the app on this model (section 6); the cost figures in section 7 use Gemini's paid prices, because the free model costs nothing.
- **Free tiers are for testing only.** They are suitable here only because the samples are not real business data: Google may use free-tier content to improve its products, and free OpenRouter models should be treated the same way. Production needs a paid provider chosen and approved by the client.
- **The PDF text layer as a free second opinion.** For PDFs with real text, every amount the AI reads must also appear in the PDF's own text.
- **The MCP server calls the running app,** not the data, so there is one writer and one set of review rules.
- **Decided against:** traditional OCR with per-layout rules (brittle with many layouts and handwriting); letting the AI call the accounting API itself (no gate between a misreading and the books); automatic fallback between providers (sends each invoice to more companies than needed).

## 5. How you used AI, and how you checked it

**What you delegated to AI**

- **Reading the invoices,** inside the product.
- **Much of the coding, with an AI coding assistant.** I set the rules first: the AI copies and plain code checks; handwriting or any fault always goes to a person; no secrets in code. We then worked in steps: read the brief and all 12 invoices, list the traps, agree the structure and screens, then build.

**How you verified the output**

- **Library usage** checked against the installed type definitions, not taken on trust; the code compiles under strict TypeScript.
- **All 12 samples** go through the checks in the tests, each with an expected outcome.
- **Clean samples are registered against the real mock API,** which itself rejects 07 (duplicate) and 09 (`AMOUNT_MISMATCH`), showing our calculations match the system's.
- **A deliberately misread PDF amount** is caught by the text-layer check.
- **End to end in the running app:** batch upload, fake files refused, requests from other origins refused, approval blocked until fixes are made and items ticked, rejection and history recorded, and the MCP tools listed and called.
- **Before submitting, I audited the project as if it were someone else's.** 3,000 random invoices through our calculations and the mock API agreed on every one, including a one-yen-off version of each. I also sent odd invoices through the checks, raced several approvals of one invoice (only one registered), and loaded the API and app with tens of thousands of invoices. The audit found three gaps, all fixed: credit notes, very large totals and misread years were registering automatically; an AI request that never answered could stop the queue; and "Check again" on an already registered invoice reported it as a duplicate of itself. Load results are in section 7.

**A case where the AI got it wrong**

While surveying the samples, the AI assistant told me the three text PDFs had no units printed, and I planned around that. When I built the PDF text check, the extracted text came back empty: the PDF library was missing its Japanese character maps. Once added, the text showed a unit on every line (個, 式, 袋 and so on). The conclusion came from a tooling problem, not the invoices.

This shaped the product: a reading is trusted only when an independent source agrees with it (the API's own maths, the supplier master, or the PDF's text). A confident answer on its own is not enough.

## 6. Integrating with the accounting system

Where these results come from: I first ran all 12 samples in demo mode (hand-typed readings) through the real checks and the real mock API, then read all 12 live on Gemini's free tier on an earlier run, with some retries; every invoice reached the result below. Invoice 10 failed once with a temporary provider error and read correctly on Retry. The final run, shown in the demo video, used OpenRouter (`meta/muse-ember-1.1:free`): all 12 were read in 1 min 47 s, one at a time, with no retries, and every invoice reached the same result.

| Invoice | Result | How you handled it |
|---|---|---|
| 01 山田製作所 YM-2026-0107 | Registered automatically | All checks pass, and the PDF text agrees. |
| 02 大阪機械工業 (2 pages, 26 lines) | Registered automatically | The whole PDF is one invoice; totals are on page 2. |
| 03 東京フーズ (8% and 10%) | Registered automatically | Lines mapped to T08 or T10; tax per rate, rounded down (6,067.2 becomes 6,067). |
| 04 佐藤商店, stamp "受領 1/20 経理" | Held: handwriting | The reviewer confirms it is a receipt stamp, not a date change, and approves. |
| 05 みらいIT (lines without quantities) | Registered automatically | Quantity and unit price sent empty, unit 式 as printed. |
| 06 ヤマダ製作所 (katakana spelling) | Registered automatically | Matched to P-1001 by tax registration number. |
| 07 山田製作所 YM-2026-0107 (re-scan of 01) | Held: already registered | Caught before sending; the API would have returned `DUPLICATE_INVOICE`. Rejected with the reason recorded. |
| 08 東京フーズ, red note "→ 3/15 に変更" | Held: two handwriting findings | The reviewer decides whether the due date is now 15 March (tested: edited, ticked, registered). The note covers the bank account number, so that is checked by eye too. |
| 09 大阪機械工業 (scanned PDF) | Held: the invoice's own maths is wrong | 134,088 + 13,408 = 147,496, but it shows 147,497, so the API rejects it as printed. The reviewer checks with the supplier, then corrects or rejects. |
| 10 新星ロジスティクス | Held: supplier not in the master | Cannot be registered until the client adds the supplier; never matched by similarity. |
| 11 佐藤商店 (令和8年 dates) | Registered automatically | Converted to 2026-02-05 and 2026-03-31. |
| 12 みらいIT (discount △30,000) | Registered automatically | △ read as minus; the subtotal of 540,000 checks out. |

Duplicates are decided by upload order: whichever copy is uploaded first registers and the later one is held. In the demo video, 07 was uploaded before 01, so 07 registered and 01 was held.

If the API still refuses an invoice, its error code becomes a plain-language finding and the invoice returns to review. If the API cannot be reached, nothing is sent and the invoice waits with a "Check again" option.

## 7. Cost, limits, and risk in production

- **Cost per invoice** (and what makes it up):
  - **Measured across all 12 samples** (token counts recorded by the app, Gemini run): on average **1,402 input and 1,877 output tokens**. The most expensive, invoice 02 (two pages, 26 lines), used 1,516 input and 4,111 output.
  - At Gemini Flash's paid price of US$0.75 / US$3.75 per million input / output tokens: about **US$0.008 per invoice**. The price doubles on 1 January 2027 to US$1.50 / US$7.50, giving about **US$0.016** (US$0.033 for a long invoice like 02). I use the 2027 figure, since the system would go live in 2027.
  - About 87% of the cost is output, mostly the model's reasoning, so reasoning effort is the main cost lever, not document size. The checks are plain code and cost nothing. On OpenRouter, where PDF pages are sent as images, the average was 3,629 input and 2,096 output tokens, at no cost on the free model.
- **Monthly cost at 1,000 invoices per month**: about **US$16** at the 2027 price (about US$8 today), plus modest hosting; about US$33 if every invoice were as long as 02. The free tiers cost nothing but are not for production: Google may use the content, and Gemini's free tier stopped me after 20 requests a day per model, which would not survive one month-end. I would not cut the model or reasoning to save money: one missed handwritten note costs more than a year of AI usage.
- **Processing time per invoice**: **about 9 seconds** on OpenRouter (all 12 samples in 1 min 47 s, read one at a time); about 78 seconds for invoice 01 on Gemini's busy free tier. With three readings at once, 1,000 invoices in one batch take around seven hours, if the provider's rate limits allow it. Checking and registering take well under a second each; more parallel readings are a setting, limited by rate limits rather than code.
- **Where this breaks first**:
  - **The review queue, before the code.** If many invoices carry handwriting, reviewers become the bottleneck. I would measure how many are held and why.
  - **The JSON ledger and single process (measured).** At one year (about 12,000 invoices) the ledger is 63 MB, each change rewrites it in about a quarter of a second, and the app uses about 700 MB. At 50,000, each change takes about a second and memory reaches 2.5 GB. One year is workable; beyond that, or for two staff or two copies of the app, it needs a real database with a unique supplier-plus-invoice-number rule.
  - **The accounting API under parallel load.** The mock API began losing invoices when it held about 40,000 and received 50 registrations at once: it replied "registered" to all, yet 133 to 180 of each 5,000 were not stored, and their accounting IDs went to other invoices. One at a time, nothing was lost, which is why this app registers one invoice at a time. If the real system behaves like this, each registration should be read back to confirm it was stored.
  - **Our records and the accounting system can drift.** After a mock API restart it came back empty while our ledger still showed ten invoices registered, and the next invoice got an accounting ID an earlier one already had. The app did not notice. A restore or manual deletion in the real system would cause the same gap, hence the reconciliation below.
  - **Provider rate limits and outages at month-end.** Failed reads wait for a retry and a silent provider is cut off after three minutes, but there is no automatic backoff yet.
  - **Model updates** can change readings. I would pin the model version and re-run the samples before any change.
  - **A timeout after the API has saved an invoice.** The app does not retry by itself: it holds the invoice with a note to check the accounting system, and before any retry it fetches the API's invoice list so the duplicate check stops a second registration. The remaining gap is that our records would still show it as not registered; in production I would look it up automatically and mark it registered with its accounting ID.
- **How you would find out if something was registered incorrectly**:
  - Every registration records who approved it, what they changed and what they confirmed.
  - A daily reconciliation: every invoice we show as registered must be in the API with the same accounting ID and amounts, and anything in the API we did not send is flagged. It would catch exactly the drift reproduced above.
  - A monthly sample audit: a person re-checks about 5% of automatically registered invoices against the documents; if errors appear, the automatic-registration rule is tightened.
  - Before each payment run, a duplicate scan flags the same supplier, amount and date under different invoice numbers.
- **Other risks:** sending invoices to an overseas AI provider likely falls under Japan's APPI, so I would ask the client to confirm with legal advice; the accounting API key was shared by email and the API uses plain HTTP, so rotate the key and require HTTPS; and any change to bank details should be confirmed by phone with a known contact.

## 8. What you would do with another 8 hours

1. **Compare the AI providers on all 12 samples** (accuracy, tokens, cost and time for each), to show which provider and settings to recommend and how often each sends invoices to review. Everything else depends on that choice.
2. **Add sign-in, roles and a proper database** with a unique supplier-plus-invoice-number rule, plus the daily reconciliation and a read-back of every registration: the minimum before more than one person relies on the tool. It comes second because it protects the books once real staff use it.
3. **Add automatic retry with backoff for temporary provider errors, and highlight handwriting on the image,** so month-end batches need fewer manual retries and reviewers spend less time per held invoice. It comes last because it saves time but does not prevent errors.

Thank you.
