# Invoice Reader

Reads supplier invoices (PDFs, scans, photos, screenshots) with an AI model, checks every number with plain code, and registers clean invoices in the client's accounting system. Anything with a problem or handwriting waits for a person on the review screen.

## Start it (one command)

Needs Node.js 20+ and Python 3.9+ (for the client's mock accounting API).

```bash
cp .env.example .env     # then fill it in, see below
npm install
npm start
```

`npm start` builds the project, starts the client's mock accounting API (`accounting_api.py`, unchanged) if it is not already running, and opens the review screen at http://localhost:3000.

## Settings (`.env`)

| Setting | What it does |
|---|---|
| `AI_PROVIDER` | `claude`, `gemini`, `openai`, `openrouter` or `demo`. Blank uses the first provider that has a key. |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | Claude. Model defaults to `claude-opus-5-5`. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Gemini. Set the model name yourself. |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | ChatGPT / OpenAI. Set the model name yourself. |
| `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` | OpenRouter, which also offers free models (IDs ending in `:free`, for example `meta/muse-ember-1.1:free`). Free models allow about 20 requests a minute and 50 a day, so set `AI_CONCURRENCY=1`. PDF pages (up to five) are turned into images on this computer before sending, because free accounts cannot send files. |
| `AI_FALLBACK` | `on` tries the next provider when one fails. Off by default, because it sends the invoice to a second company. |
| `AI_CONCURRENCY` | How many invoices the AI reads at the same time (default 3, at most 10). Checking and registering always happen one at a time, in upload order. |
| `AI_TIMEOUT_SECONDS` | How long one AI reading may take before it is cancelled and marked "Could not read" (default 180). |
| `AUTO_REGISTER_MAX_YEN` | Totals above this always wait for a person (default 5,000,000). |
| `AI_PRICE_INPUT_PER_MTOK_USD`, `AI_PRICE_OUTPUT_PER_MTOK_USD` | Optional, to show cost per invoice. Known for `claude-opus-5-5` without setting them. |
| `ACCOUNTING_API_URL`, `ACCOUNTING_API_KEY` | The accounting system. The demo key is in section 1 of the assignment. |
| `PORT`, `OPEN_BROWSER`, `MAX_FILE_MB` | Screen port (default 3000), open the browser on start, upload size limit (default 20 MB). |

Every AI key is optional. With none set, the app still starts and tells you to add one.

**No key to hand?** Set `AI_PROVIDER=demo`. The demo reader returns hand-typed readings for the 12 sample invoices only (matched by file content), so the checks, review screen and registration can be tried end to end. It is labelled "demo" everywhere and is not AI output.

## How it works

```
upload (one file or a batch) ─► AI reads it ─► text converted to numbers and ISO dates ─► checks
                                                                                            │
                               all checks pass and no handwriting ◄────────────────────────┤
                                       │                                                    │ any finding
                                       ▼                                                    ▼
                            registered automatically                         Needs review (mandatory)
                                                                       person fixes, ticks, approves or rejects
```

The AI only copies text off the page, as printed. Plain code does all of the following:

| Check | Why |
|---|---|
| Recalculates subtotal, tax per rate (rounded down) and total exactly as the accounting API does | Catches misreads and supplier maths errors before the API rejects them (sample 09) |
| Line maths: quantity × unit price = amount | Catches single-digit misreads |
| Supplier: tax registration number first, then name or alias | Matches ヤマダ製作所 to P-1001 (sample 06); never guesses an unknown supplier (sample 10) |
| Duplicates against our ledger and the accounting system's own list; same supplier, date and total under a new number; the same file uploaded twice | The CEO's double-payment problem (sample 07) |
| Any handwriting or stamp, any field the AI was unsure of | Always held for a person (samples 04, 08) |
| Bank details different from earlier invoices from the same supplier | Common invoice fraud |
| For PDFs with real text: the AI's numbers must appear in the PDF's own text | A second, independent reading at no extra cost |
| Dates, due date not before issue date, tax rates only 8% or 10%, whole yen | The accounting API's rules |
| Zero or negative totals, totals above the automatic limit, issue dates more than a month ahead or two years back, terms over six months | Valid for the API but likely a credit note or a misread, so a person confirms |

Findings come in three kinds. **Must fix** blocks approval until the data passes. **Check and tick** needs the reviewer to tick that they checked it. **For information** never blocks. Every edit, approval and rejection is recorded with the reviewer's name in `data/ledger.json`.

## Review screen

- **Upload:** drag and drop, choose files, or choose a whole folder. Up to 50 files per batch. Up to three are read by the AI at once (`AI_CONCURRENCY`); they are then checked and registered one at a time, in upload order.
- **Needs review:** each held invoice with the reason in plain words.
- **Review:** the document on the left (click an image to zoom), findings and editable fields on the right, with the system's expected totals next to the printed ones. Keys: `←` `→` previous or next, `A` approve, `R` reject.
- **Registered** and **Rejected:** read-only, with history. Search, filter by supplier and month, and export to CSV.
- **Could not read:** files the AI could not read, each with a Retry button.
- **Overview** on the Upload page: this month's counts and totals by status. The 日本語 / English button switches the screen language; findings stay in English.
- **Remove:** deletes an upload and its record, for a wrong file or a test. It is offered on every invoice except those being read or already registered, because the accounting API cannot delete a single invoice. Use **Reject** when you want to keep a record of why an invoice was not registered.

## MCP server

The same features are available to Claude Desktop or any MCP client. The app must be running (`npm start`), so there is one ledger and one set of review rules.

| Tool | What it does |
|---|---|
| `read_invoice` | Reads a local file, checks it, and registers it if clean |
| `check_invoice` | Shows the reading and findings, optionally re-checks |
| `register_invoice` | Registers only if there are no findings at all. It refuses anything that needs a person. |
| `list_review_queue` | Lists invoices by status |

Example client entry, using your own path:

```json
{ "mcpServers": { "invoice-reader": { "command": "node", "args": ["/absolute/path/to/invoice-reader/build/index.js"] } } }
```

## Tests

```bash
npm test
```

Runs the 12 sample invoices (hand-typed readings, not live AI) through every check, plus the conversion rules. If `ACCOUNTING_API_KEY` is set, it also registers the clean samples against the real mock API. That confirms the API rejects 09 and 07 exactly as the checks predict.

## Project layout

```
src/
  index.ts          MCP server entry (stdio)
  app.ts            web app entry: npm start
  config.ts         .env settings
  tools/            MCP tools
  reading/          AI providers, the reading schema and instructions, text-to-value conversion, PDF text
  checks/           every check, and the decision to register or hold
  accounting/       accounting API client, request body, mock API start-up
  pipeline/         one invoice's journey, and the reading queue
  storage/          the ledger (data/ledger.json)
  server/           local web API behind the screen
  web/              the screen (HTML, CSS, browser TypeScript)
test/               checks.test.ts
accounting_api.py   the client's mock API, unchanged
```

## Security and privacy notes

- The screen only listens on this computer (127.0.0.1). It checks the Host header, and requests that change data must carry the app's own header and origin.
- Uploads are identified by their content, not their name, and stored under random names outside the web folder.
- Keys are read from `.env` (git-ignored), are never sent to the browser, and never appear in logs.
- Invoices are sent to the AI provider you choose. Check that provider's data-retention terms with the client before using real invoices.
- There is no login. It is a single-user local tool. Production needs sign-in, roles and a real database (see SUBMISSION.md section 7).
