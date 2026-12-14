// Everything the person sees: batch upload, the lists, and the side-by-side review screen.
type Status = "waiting" | "reading" | "needs_review" | "registering" | "registered" | "rejected" | "failed";
type Severity = "fix" | "confirm" | "note";
type Rate = 8 | 10 | null;

interface Summary {
  id: string;
  fileName: string;
  status: Status;
  uploadedAt: string;
  supplierName: string | null;
  partnerCode: string | null;
  invoiceNumber: string | null;
  issueDate: string | null;
  dueDate: string | null;
  total: number | null;
  accountingId: string | null;
  failure: string | null;
  reasons: string[];
  costUsd: number | null;
}

interface Line {
  description: string;
  quantity: number | null;
  unit: string;
  unitPrice: number | null;
  taxRate: Rate;
  amount: number | null;
}

interface TaxRow {
  rate: Rate;
  taxableAmount: number | null;
  tax: number | null;
}

interface Draft {
  supplierName: string;
  registrationNumber: string;
  partnerCode: string | null;
  invoiceNumber: string;
  issueDate: string | null;
  dueDate: string | null;
  bankDetails: string;
  lines: Line[];
  subtotal: number | null;
  taxRows: TaxRow[];
  total: number | null;
}

interface Issue {
  code: string;
  severity: Severity;
  message: string;
  field?: string;
}

interface Details extends Summary {
  mimeType: string;
  provider: string | null;
  model: string | null;
  inputTokens: number;
  outputTokens: number;
  draft: Draft | null;
  issues: Issue[];
  acknowledged: string[];
  stillBlocking: string[];
  expected: { subtotal: number; tax: number; total: number; taxByRate: { rate: 8 | 10; taxableAmount: number; tax: number }[] } | null;
  history: { at: string; by: string; action: string; detail?: string }[];
}

interface Partner {
  partner_code: string;
  name: string;
  aliases: string[];
  registration_no: string;
}

interface SystemStatus {
  provider: string | null;
  problems: string[];
  accountingOnline: boolean;
  waitingToRead: number;
}

const acceptedExtensions = [".pdf", ".jpg", ".jpeg", ".png", ".webp"];
const batchLimit = 50;
type Lang = "en" | "ja";
let lang: Lang = localStorage.getItem("lang") === "ja" ? "ja" : "en";

// Screen text in English and Japanese. Finding messages come from the server and stay in English.
const words = {
  tabUpload: ["Upload", "アップロード"],
  tabReview: ["Needs review", "確認待ち"],
  tabRegistered: ["Registered", "登録済み"],
  tabRejected: ["Rejected", "差戻し"],
  tabFailed: ["Could not read", "読取エラー"],
  langSwitch: ["日本語", "English"],
  stWaiting: ["Waiting", "待機中"],
  stReading: ["Reading…", "読取中…"],
  stReview: ["Needs review", "確認待ち"],
  stRegistering: ["Registering…", "登録中…"],
  stRegistered: ["Registered", "登録済み"],
  stRejected: ["Rejected", "差戻し"],
  stFailed: ["Could not read", "読取エラー"],
  colFile: ["File", "ファイル"],
  colSupplier: ["Supplier", "取引先"],
  colSupplierCode: ["Supplier code", "取引先コード"],
  colInvoiceNo: ["Invoice no.", "請求書番号"],
  colIssue: ["Issue date", "発行日"],
  colDue: ["Due date", "支払期日"],
  colTotal: ["Total", "合計金額"],
  colTotalYen: ["Total (JPY)", "合計金額（円）"],
  colStatus: ["Status", "状態"],
  colWhy: ["Why it needs you", "確認が必要な理由"],
  colDetails: ["Details", "詳細"],
  colAccountingId: ["Accounting ID", "会計ID"],
  colReason: ["Reason", "理由"],
  colActions: ["Actions", "操作"],
  accountingId: ["Accounting ID {id}", "会計ID {id}"],
  more: ["+{n} more", "他 {n} 件"],
  retry: ["Retry", "再試行"],
  retryTitle: ["Send this file to the AI again", "このファイルをもう一度読み取ります"],
  remove: ["Remove", "削除"],
  removeTitle: ["Delete this upload", "このアップロードを削除"],
  uploadTitle: ["Upload invoices", "請求書のアップロード"],
  uploadLead: ["Clean invoices are registered automatically. Anything with a problem or handwriting waits for you under Needs review.", "問題のない請求書は自動で登録されます。問題や手書きのあるものは「確認待ち」に回ります。"],
  dropTitle: ["Drop invoices here", "ここに請求書をドロップ"],
  dropTitleTouch: ["Add invoices", "請求書を追加"],
  dropLead: ["PDFs, scans, photos or screenshots. One file or a whole batch at once.", "PDF・スキャン・写真・スクリーンショットに対応。1件でも、まとめてでも。"],
  chooseFiles: ["Choose files", "ファイルを選択"],
  chooseFolder: ["Choose a folder", "フォルダを選択"],
  progUploading: ["Uploading {done} of {total}…", "アップロード中 {done} / {total}…"],
  progReading: ["Reading invoices… {done} of {total} done", "読取中… {total} 件中 {done} 件完了"],
  progDone: ["All {n} done", "全 {n} 件完了"],
  progCounts: ["{reg} registered · {rev} need review", "登録 {reg} 件・確認待ち {rev} 件"],
  reviewTitle: ["Needs review", "確認待ち"],
  reviewLead: ["Open each invoice, check the highlighted items against the document, then approve or reject.", "請求書を開き、強調された項目を原本と照合してから、承認または差戻ししてください。"],
  reviewEmpty: ["Nothing waiting. Everything uploaded so far is registered or rejected.", "確認待ちはありません。"],
  registeredTitle: ["Registered", "登録済み"],
  registeredLead: ["These are in the accounting system.", "会計システムに登録済みの請求書です。"],
  registeredEmpty: ["Nothing registered yet.", "登録済みの請求書はまだありません。"],
  rejectedTitle: ["Rejected", "差戻し"],
  rejectedLead: ["Invoices a reviewer decided not to register, kept with the reason.", "確認者が登録しないと判断した請求書です。理由とともに保管されます。"],
  rejectedEmpty: ["Nothing rejected.", "差戻しはありません。"],
  failedTitle: ["Could not read", "読取エラー"],
  failedLead: ["Files the AI could not read, usually a temporary problem with the AI service. Retry them.", "AIが読み取れなかったファイルです。多くは一時的な問題のため、再試行してください。"],
  failedEmpty: ["Nothing failed to read.", "読取エラーはありません。"],
  ovTitle: ["Overview", "処理状況"],
  ovMonth: ["Issue month", "発行月"],
  ovAll: ["All months", "すべての月"],
  ovInvoices: ["{n} invoices", "{n} 件"],
  ovOpen: ["Open", "開く"],
  fSearch: ["Search supplier or invoice no.", "取引先・請求書番号で検索"],
  fSupplier: ["All suppliers", "すべての取引先"],
  fExport: ["Export CSV", "CSV出力"],
  fShown: ["{n} of {total} shown · {sum}", "{total} 件中 {n} 件を表示・{sum}"],
  fNoMatch: ["No invoices match these filters.", "条件に一致する請求書はありません。"],
  fClear: ["Clear filters", "条件をクリア"],
  back: ["← Back", "← 戻る"],
  position: ["{a} of {b}", "{a} / {b}"],
  checkAgain: ["Check again", "再チェック"],
  checking: ["Checking…", "チェック中…"],
  findings: ["Findings", "チェック結果"],
  mustFix: ["Must fix", "要修正"],
  forInfo: ["For information", "参考"],
  allClear: ["All checks pass.", "すべてのチェックに合格しました。"],
  matches: ["✓ matches", "✓ 一致"],
  systemValue: ["System: {v}", "システム計算: {v}"],
  invoiceDetails: ["Invoice details", "請求書の内容"],
  supplierInSystem: ["Supplier in accounting system", "会計システムの取引先"],
  printedOn: ["Printed on invoice: {v}", "請求書の記載: {v}"],
  nameAsPrinted: ["Name as printed", "記載の社名"],
  regNo: ["Registration no.", "登録番号"],
  bank: ["Bank details (お振込先)", "お振込先"],
  lines: ["Lines", "明細"],
  description: ["Description", "品名・摘要"],
  qty: ["Qty", "数量"],
  unit: ["Unit", "単位"],
  unitPrice: ["Unit price", "単価"],
  taxRate: ["Tax", "税率"],
  amount: ["Amount", "金額"],
  addLine: ["+ Add line", "+ 行を追加"],
  subtotal: ["Subtotal", "小計"],
  taxLabel: ["Tax", "消費税"],
  taxOn: ["on", "対象"],
  total: ["Total", "合計"],
  reviewedBy: ["Reviewed by", "確認者"],
  yourName: ["Your name", "氏名"],
  reject: ["Reject", "差戻し"],
  approve: ["Approve & register", "承認して登録"],
  registering: ["Registering…", "登録中…"],
  keysPrevNext: [" previous / next   ", " 前へ / 次へ   "],
  keysApprove: [" approve   ", " 承認   "],
  keysReject: [" reject", " 差戻し"],
  toApprove: ["To approve: {r}.", "承認するには: {r}。"],
  rSaving: ["saving your changes…", "保存中…"],
  rFix: ["{n} item(s) must be fixed", "要修正 {n} 件"],
  rTick: ["{n} item(s) still to tick", "未チェック {n} 件"],
  rName: ["enter your name", "確認者名を入力"],
  ready: ["Ready to register.", "登録できます。"],
  listJoin: [", ", "、"],
  bRegistered: ["Registered in the accounting system as {id}.", "会計システムに登録済みです（{id}）。"],
  bRejected: ["Rejected by {by}: {why}", "{by} が差戻し: {why}"],
  bFailed: ["Could not read this file: {why} ", "読み取れませんでした: {why} "],
  bWorking: ["{s} This page updates by itself.", "{s} このページは自動で更新されます。"],
  someone: ["someone", "不明"],
  tryAgain: ["Try again", "再試行"],
  history: ["History ({n})", "履歴（{n}）"],
  notInList: ["Not in the supplier list", "取引先マスタに未登録"],
  holdUntil: ["Hold the invoice until the supplier is added", "取引先が追加されるまで保留します"],
  supplierSearch: ["Search by name, code or registration no.", "社名・コード・登録番号で検索"],
  noSupplierMatch: ["No supplier matches. Choose \"Not in the supplier list\" to hold it.", "一致する取引先がありません。「取引先マスタに未登録」を選ぶと保留できます。"],
  toastRegistered: ["Registered as {id}.", "{id} として登録しました。"],
  toastRejected: ["Rejected.", "差戻しました。"],
  toastRetry: ["Reading {f} again.", "{f} を再読取します。"],
  toastRemoved: ["Removed {f}.", "{f} を削除しました。"],
  toastNotRegistered: ["Not registered. See the findings.", "登録されませんでした。チェック結果を確認してください。"],
  toastNameFirst: ["Enter your name in \"Reviewed by\" first.", "先に「確認者」に氏名を入力してください。"],
  rmTitle: ["Remove {f}?", "{f} を削除しますか？"],
  rmBody: ["The uploaded file and everything recorded about it are deleted. Use Reject instead if you want to keep a record of why it was not registered.", "アップロードしたファイルと記録がすべて削除されます。登録しなかった理由を残す場合は「差戻し」を使ってください。"],
  cancel: ["Cancel", "キャンセル"],
  rdTitle: ["Reject this invoice", "この請求書を差戻す"],
  rdLead: ["It will not be registered. Say why, so the next person knows what to do.", "登録されません。次の担当者が対応できるよう、理由を記入してください。"],
  rdReason: ["Reason", "理由"],
  rdPlaceholder: ["For example: duplicate of YM-2026-0107, already paid", "例: YM-2026-0107 と重複、支払済み"],
  rdConfirm: ["Reject invoice", "差戻す"],
  offline: ["The accounting system is not reachable. Invoices will be read but held for review until it is back.", "会計システムに接続できません。読取は続きますが、復旧するまで確認待ちになります。"],
} satisfies Record<string, [string, string]>;

type WordKey = keyof typeof words;

function t(key: WordKey, vars: Record<string, string | number> = {}): string {
  let text: string = words[key][lang === "ja" ? 1 : 0];
  for (const [name, value] of Object.entries(vars)) text = text.split(`{${name}}`).join(String(value));
  return text;
}

const statusKeys: Record<Status, WordKey> = {
  waiting: "stWaiting",
  reading: "stReading",
  needs_review: "stReview",
  registering: "stRegistering",
  registered: "stRegistered",
  rejected: "stRejected",
  failed: "stFailed",
};
const statusLabel = (status: Status) => t(statusKeys[status]);

type ListTab = "needs_review" | "registered" | "rejected" | "failed";
const filters = { search: "", supplier: "", month: "" };

function applyStaticText(): void {
  document.documentElement.lang = lang;
  document.querySelectorAll<HTMLElement>("[data-t]").forEach((node) => (node.textContent = t(node.dataset.t as WordKey)));
  document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("[data-t-placeholder]").forEach((node) => (node.placeholder = t(node.dataset.tPlaceholder as WordKey)));
  const toggle = document.getElementById("lang-toggle");
  if (toggle) {
    toggle.textContent = t("langSwitch");
    toggle.setAttribute("lang", lang === "ja" ? "en" : "ja");
  }
}

const view = document.getElementById("view") as HTMLElement;
let invoices: Summary[] = [];
let partners: Partner[] = [];
let lastBatch: string[] = [];
let uploading = { done: 0, total: 0, errors: [] as string[] };
let openReviewId: string | null = null;
let reviewDetails: Details | null = null;
let saveTimer: number | undefined;
let savePending = false;
let openForm: HTMLElement | null = null;
const acknowledgedHere = new Set<string>();
const touchScreen = window.matchMedia("(hover: none)").matches;

type Child = Node | string | null | undefined | false;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") node.className = String(value);
    else if (key === "style") node.style.cssText = String(value);
    else if (key === "dataset") Object.assign(node.dataset, value);
    else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2), value as EventListener);
    else if (key in node) (node as unknown as Record<string, unknown>)[key] = value;
    else node.setAttribute(key, String(value));
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    node.append(typeof child === "string" ? document.createTextNode(child) : child);
  }
  return node;
}

// Dates as 2026/01/28, the way Japanese business documents write them.
const formatDate = (iso: string | null | undefined) => (iso ? iso.split("-").join("/") : "—");
const monthOf = (iso: string | null | undefined) => (iso ? iso.slice(0, 7) : "");
const formatMonth = (month: string) => (lang === "ja" ? `${month.slice(0, 4)}年${Number(month.slice(5, 7))}月` : month.split("-").join("/"));

const yen = (value: number | null | undefined) => (value === null || value === undefined ? "—" : `¥${value.toLocaleString("ja-JP")}`);

function toast(message: string): void {
  let shelf = document.getElementById("toasts");
  if (!shelf) {
    shelf = el("div", { id: "toasts", class: "toasts", role: "status", "aria-live": "polite" });
    document.body.append(shelf);
  }
  const note = el("div", { class: "toast" }, message);
  shelf.append(note);
  while (shelf.children.length > 3) shelf.firstElementChild?.remove();
  setTimeout(() => {
    note.classList.add("leaving");
    setTimeout(() => note.remove(), 250);
  }, 4000);
}

function confirmDialog(title: string, message: string, confirmLabel: string): Promise<boolean> {
  return new Promise((resolve) => {
    const cancel = el("button", { type: "button", class: "secondary" }, t("cancel"));
    const confirm = el("button", { type: "button", class: "danger" }, confirmLabel);
    const dialog = el(
      "dialog",
      { "aria-labelledby": "confirm-title" },
      el("h2", { id: "confirm-title" }, title),
      el("p", {}, message),
      el("div", { class: "dialog-actions" }, cancel, confirm),
    );
    let answer = false;
    cancel.addEventListener("click", () => dialog.close());
    confirm.addEventListener("click", () => {
      answer = true;
      dialog.close();
    });
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(answer);
    });
    document.body.append(dialog);
    dialog.showModal();
    cancel.focus();
  });
}

async function api<T>(method: string, path: string, body?: unknown, extraHeaders: Record<string, string> = {}): Promise<T> {
  const isFile = body instanceof File;
  const response = await fetch(path, {
    method,
    headers: {
      "x-invoice-reader": "1",
      ...(body !== undefined && !isFile ? { "Content-Type": "application/json" } : {}),
      ...extraHeaders,
    },
    body: body === undefined ? undefined : isFile ? body : JSON.stringify(body),
  });
  const reply = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error((reply as { error?: string }).error ?? `Request failed (${response.status})`);
  return reply as T;
}

function reviewerName(): string {
  return localStorage.getItem("reviewerName") ?? "";
}

function statusChip(status: Status): HTMLElement {
  return el("span", { class: `status ${status}` }, statusLabel(status));
}

function currentTab(): string {
  const hash = location.hash.replace(/^#/, "");
  if (hash.startsWith("invoice/")) return "invoice";
  return ["upload", "needs_review", "registered", "rejected", "failed"].includes(hash) ? hash : "upload";
}

// The list an invoice belongs to, so its page highlights the right tab and Back returns there.
function tabForStatus(status: Status | undefined): string {
  if (status === "needs_review" || status === "registered" || status === "rejected" || status === "failed") return status;
  return "upload";
}

function highlightTab(): void {
  let tab = currentTab();
  if (tab === "invoice") {
    const id = location.hash.slice("#invoice/".length);
    tab = tabForStatus(invoices.find((invoice) => invoice.id === id)?.status ?? reviewDetails?.status);
  }
  document.querySelectorAll<HTMLAnchorElement>(".tabs a").forEach((link) => {
    const active = link.dataset.tab === tab;
    link.classList.toggle("active", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
}

function updateCounts(): void {
  const counts = {
    needs_review: invoices.filter((invoice) => invoice.status === "needs_review").length,
    registered: invoices.filter((invoice) => invoice.status === "registered").length,
    rejected: invoices.filter((invoice) => invoice.status === "rejected").length,
    failed: invoices.filter((invoice) => invoice.status === "failed").length,
  };
  for (const [key, value] of Object.entries(counts)) {
    const badge = document.getElementById(`count-${key}`);
    if (!badge) continue;
    badge.textContent = String(value);
    if (key === "needs_review" || key === "failed") {
      badge.classList.toggle("zero", value === 0);
      badge.classList.toggle("quiet", false);
    }
  }
}

function showStatus(status: SystemStatus): void {
  const warnings = document.getElementById("setup-warnings") as HTMLElement;
  const messages = [...status.problems];
  if (!status.accountingOnline) messages.push(t("offline"));
  warnings.hidden = messages.length === 0;
  warnings.replaceChildren(...messages.map((message) => el("p", {}, message)));
}

function isAccepted(file: File): boolean {
  const name = file.name.toLowerCase();
  return acceptedExtensions.some((extension) => name.endsWith(extension));
}

async function uploadFiles(fileList: FileList | File[]): Promise<void> {
  const files = [...fileList].filter((file) => !file.name.startsWith("."));
  const usable = files.filter(isAccepted);
  const skipped = files.length - usable.length;
  if (usable.length === 0) {
    toast("No PDF, JPG, PNG or WebP files were selected.");
    return;
  }
  const batch = usable.slice(0, batchLimit);
  if (usable.length > batchLimit) toast(`Only the first ${batchLimit} files were taken. Upload the rest in another batch.`);
  else if (skipped > 0) toast(`${skipped} file(s) skipped because they are not PDF or image files.`);

  uploading = { done: 0, total: batch.length, errors: [] };
  lastBatch = [];
  render();
  for (const file of batch) {
    try {
      const created = await api<Summary>("POST", "/api/invoices", file, { "x-file-name": encodeURIComponent(file.name) });
      lastBatch.push(created.id);
    } catch (error) {
      uploading.errors.push(`${file.name}: ${(error as Error).message}`);
    }
    uploading.done += 1;
    await refreshList();
  }
}

const canRemove = (status: string) => !["registered", "registering", "reading"].includes(status);

async function removeUpload(invoice: { id: string; fileName: string }): Promise<boolean> {
  const sure = await confirmDialog(
    t("rmTitle", { f: invoice.fileName }),
    t("rmBody"),
    t("remove"),
  );
  if (!sure) return false;
  try {
    await api("DELETE", `/api/invoices/${invoice.id}`);
    lastBatch = lastBatch.filter((id) => id !== invoice.id);
    toast(t("toastRemoved", { f: invoice.fileName }));
    await refreshList();
    return true;
  } catch (error) {
    toast((error as Error).message);
    return false;
  }
}

async function retryUpload(invoice: { id: string; fileName: string }): Promise<void> {
  try {
    await api("POST", `/api/invoices/${invoice.id}/retry`);
    toast(t("toastRetry", { f: invoice.fileName }));
  } catch (error) {
    toast((error as Error).message);
  }
  await refreshList();
}

function invoiceRows(list: Summary[], emptyText: string, columns: "batch" | "review" | "done"): HTMLElement {
  if (list.length === 0) return el("div", { class: "card empty" }, emptyText);
  const header = el(
    "tr",
    {},
    el("th", {}, columns === "batch" ? t("colFile") : t("colSupplier")),
    el("th", {}, t("colInvoiceNo")),
    columns === "batch" ? null : el("th", {}, t("colIssue")),
    el("th", { class: "money" }, t("colTotal")),
    el("th", {}, t("colStatus")),
    el("th", {}, columns === "done" ? t("colDetails") : t("colWhy")),
    el("th", { class: "col-actions" }, el("span", { class: "visually-hidden" }, t("colActions"))),
  );
  const rows = list.map((invoice) => {
    const reasonCell =
      invoice.status === "registered"
        ? el("td", { class: "why" }, invoice.accountingId ? t("accountingId", { id: invoice.accountingId }) : "")
        : invoice.status === "failed"
          ? el("td", { class: "reason why" }, invoice.failure ?? "")
          : el(
              "td",
              { class: "why" },
              invoice.reasons[0] ? el("div", { class: "reason" }, invoice.reasons[0]) : "",
              invoice.reasons.length > 1 ? el("div", { class: "more" }, t("more", { n: invoice.reasons.length - 1 })) : "",
            );
    const open = () => (location.hash = `#invoice/${invoice.id}`);
    return el(
      "tr",
      {
        class: "clickable",
        tabIndex: 0,
        dataset: { id: invoice.id },
        "aria-label": `Open ${invoice.supplierName || invoice.fileName} ${invoice.invoiceNumber ?? ""}`.trim(),
        onclick: open,
        onkeydown: (event: KeyboardEvent) => event.key === "Enter" && open(),
      },
      el("td", { class: "who" }, columns === "batch" ? invoice.fileName : invoice.supplierName || invoice.fileName),
      el("td", { class: "number" }, invoice.invoiceNumber || "—"),
      columns === "batch" ? null : el("td", { class: "date" }, formatDate(invoice.issueDate)),
      el("td", { class: "money" }, yen(invoice.total)),
      el("td", { class: "state" }, statusChip(invoice.status)),
      reasonCell,
      el(
        "td",
        { class: "col-actions" },
        invoice.status === "failed"
          ? el(
              "button",
              {
                type: "button",
                class: "secondary small",
                title: t("retryTitle"),
                "aria-label": `Retry ${invoice.fileName}`,
                onclick: (event: Event) => {
                  event.stopPropagation();
                  void retryUpload(invoice);
                },
                onkeydown: (event: KeyboardEvent) => event.stopPropagation(),
              },
              t("retry"),
            )
          : "",
        canRemove(invoice.status)
          ? el(
              "button",
              {
                type: "button",
                class: "quiet-danger small",
                title: t("removeTitle"),
                "aria-label": `Remove ${invoice.fileName}`,
                onclick: (event: Event) => {
                  event.stopPropagation();
                  void removeUpload(invoice);
                },
                onkeydown: (event: KeyboardEvent) => event.stopPropagation(),
              },
              t("remove"),
            )
          : "",
      ),
    );
  });
  return el("div", { class: "card" }, el("table", { class: "list" }, el("thead", {}, header), el("tbody", {}, ...rows)));
}

function renderUpload(): void {
  const fileInput = el("input", { type: "file", multiple: true, accept: ".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp", hidden: true });
  const folderInput = el("input", { type: "file", multiple: true, hidden: true });
  folderInput.setAttribute("webkitdirectory", "");
  fileInput.addEventListener("change", () => fileInput.files && void uploadFiles(fileInput.files));
  folderInput.addEventListener("change", () => folderInput.files && void uploadFiles(folderInput.files));

  const zone = el(
    "section",
    { class: "drop-zone", "aria-label": t("dropTitle") },
    el("h2", {}, touchScreen ? t("dropTitleTouch") : t("dropTitle")),
    el("p", {}, t("dropLead")),
    el(
      "div",
      { class: "buttons" },
      el("button", { type: "button", onclick: () => fileInput.click() }, t("chooseFiles")),
      el("button", { type: "button", class: "secondary", onclick: () => folderInput.click() }, t("chooseFolder")),
    ),
    fileInput,
    folderInput,
  );
  zone.addEventListener("dragover", (event) => {
    event.preventDefault();
    zone.classList.add("dragging");
  });
  zone.addEventListener("dragleave", () => zone.classList.remove("dragging"));
  zone.addEventListener("drop", (event) => {
    event.preventDefault();
    zone.classList.remove("dragging");
    if (event.dataTransfer?.files) void uploadFiles(event.dataTransfer.files);
  });

  const batch = invoices.filter((invoice) => lastBatch.includes(invoice.id));
  const finished = batch.filter((invoice) => !["waiting", "reading", "registering"].includes(invoice.status)).length;
  const total = Math.max(uploading.total, batch.length);
  const progress =
    total > 0
      ? el(
          "div",
          { class: "progress" },
          el(
            "div",
            { class: "progress-text" },
            el("span", {}, uploading.done < uploading.total ? t("progUploading", { done: uploading.done, total: uploading.total }) : finished < batch.length ? t("progReading", { done: finished, total: batch.length }) : t("progDone", { n: batch.length })),
            el("span", {}, t("progCounts", { reg: batch.filter((invoice) => invoice.status === "registered").length, rev: batch.filter((invoice) => invoice.status === "needs_review").length })),
          ),
          el("div", { class: "progress-bar", role: "progressbar", "aria-valuemin": 0, "aria-valuemax": total, "aria-valuenow": finished }, el("span", { style: `width:${total ? (finished / total) * 100 : 0}%` })),
        )
      : null;

  const parts: Node[] = [
    el("h1", {}, t("uploadTitle")),
    el("p", { class: "subtle" }, t("uploadLead")),
    overview(),
    zone,
    ...uploading.errors.map((message) => el("p", { class: "finding fix" }, message)),
  ];
  if (progress) parts.push(progress);
  if (batch.length > 0) parts.push(invoiceRows(batch, "", "batch"));
  view.replaceChildren(...parts);
}

function monthSelect(): HTMLSelectElement {
  const months = [...new Set(invoices.map((invoice) => monthOf(invoice.issueDate)).filter(Boolean))].sort().reverse();
  if (filters.month && !months.includes(filters.month)) filters.month = "";
  const select = el(
    "select",
    { "aria-label": t("ovMonth"), class: "filter-month" },
    el("option", { value: "", selected: filters.month === "" }, t("ovAll")),
    ...months.map((month) => el("option", { value: month, selected: filters.month === month }, formatMonth(month))),
  );
  select.addEventListener("change", () => {
    filters.month = select.value;
    render(true);
  });
  return select;
}

// Month-end view for a manager: how many invoices and how much money sits in each state.
function overview(): HTMLElement {
  const inMonth = invoices.filter((invoice) => !filters.month || monthOf(invoice.issueDate) === filters.month);
  const cards: [ListTab, WordKey, string][] = [
    ["registered", "tabRegistered", "good"],
    ["needs_review", "tabReview", "warn"],
    ["rejected", "tabRejected", "neutral"],
    ["failed", "tabFailed", "bad"],
  ];
  return el(
    "section",
    { class: "overview" },
    el("div", { class: "overview-head" }, el("h2", {}, t("ovTitle")), el("label", {}, el("span", {}, t("ovMonth")), monthSelect())),
    el(
      "div",
      { class: "overview-cards" },
      ...cards.map(([tab, label, tone]) => {
        const list = inMonth.filter((invoice) => invoice.status === tab);
        const sum = list.reduce((total, invoice) => total + (invoice.total ?? 0), 0);
        return el(
          "a",
          { class: `stat ${tone}`, href: `#${tab}` },
          el("span", { class: "stat-label" }, t(label)),
          el("span", { class: "stat-count" }, t("ovInvoices", { n: list.length })),
          el("span", { class: "stat-sum" }, tab === "failed" ? "—" : yen(sum)),
        );
      }),
    ),
  );
}

function matchesFilters(invoice: Summary): boolean {
  if (filters.month && monthOf(invoice.issueDate) !== filters.month) return false;
  if (filters.supplier && (invoice.supplierName ?? "") !== filters.supplier) return false;
  if (filters.search) {
    const wanted = filters.search.normalize("NFKC").toLowerCase();
    const haystack = [invoice.supplierName, invoice.invoiceNumber, invoice.partnerCode, invoice.fileName].join(" ").normalize("NFKC").toLowerCase();
    if (!haystack.includes(wanted)) return false;
  }
  return true;
}

function csvCell(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.split('"').join('""')}"` : text;
}

// CSV for Excel: a byte-order mark so Japanese text opens correctly, and plain numbers for amounts.
function exportCsv(tab: ListTab, list: Summary[]): void {
  const header = [t("colSupplier"), t("colSupplierCode"), t("colInvoiceNo"), t("colIssue"), t("colDue"), t("colTotalYen"), t("colStatus"), t("colAccountingId"), t("colReason")];
  const rows = list.map((invoice) => [
    invoice.supplierName,
    invoice.partnerCode,
    invoice.invoiceNumber,
    formatDate(invoice.issueDate),
    formatDate(invoice.dueDate),
    invoice.total,
    statusLabel(invoice.status),
    invoice.accountingId,
    invoice.status === "failed" ? invoice.failure : invoice.status === "registered" ? "" : invoice.reasons.join(" / "),
  ]);
  const csv = "\uFEFF" + [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
  const link = el("a", { href: URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })), download: `invoices-${tab}${filters.month ? `-${filters.month}` : ""}.csv` });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function filterBar(tab: ListTab, all: Summary[], shown: Summary[]): HTMLElement {
  const search = el("input", { id: "filter-search", type: "search", value: filters.search, placeholder: t("fSearch"), "aria-label": t("fSearch") });
  search.addEventListener("input", () => {
    filters.search = search.value;
    render(true);
  });
  const suppliers = [...new Set(all.map((invoice) => invoice.supplierName ?? "").filter(Boolean))].sort((a, b) => a.localeCompare(b, "ja"));
  if (filters.supplier && !suppliers.includes(filters.supplier)) filters.supplier = "";
  const supplier = el(
    "select",
    { "aria-label": t("colSupplier") },
    el("option", { value: "", selected: filters.supplier === "" }, t("fSupplier")),
    ...suppliers.map((name) => el("option", { value: name, selected: filters.supplier === name }, name)),
  );
  supplier.addEventListener("change", () => {
    filters.supplier = supplier.value;
    render(true);
  });
  const sum = shown.reduce((total, invoice) => total + (invoice.total ?? 0), 0);
  const filtered = filters.search || filters.supplier || filters.month;
  return el(
    "div",
    { class: "filter-bar" },
    search,
    supplier,
    monthSelect(),
    filtered
      ? el("button", { type: "button", class: "secondary small", onclick: () => { filters.search = ""; filters.supplier = ""; filters.month = ""; render(true); } }, t("fClear"))
      : null,
    el("span", { class: "filter-count" }, t("fShown", { n: shown.length, total: all.length, sum: yen(sum) })),
    el("button", { type: "button", class: "secondary small", disabled: shown.length === 0, onclick: () => exportCsv(tab, shown) }, t("fExport")),
  );
}

function renderList(tab: ListTab): void {
  const all = invoices.filter((invoice) => invoice.status === tab);
  const titles: Record<ListTab, [WordKey, WordKey, WordKey]> = {
    needs_review: ["reviewTitle", "reviewLead", "reviewEmpty"],
    registered: ["registeredTitle", "registeredLead", "registeredEmpty"],
    rejected: ["rejectedTitle", "rejectedLead", "rejectedEmpty"],
    failed: ["failedTitle", "failedLead", "failedEmpty"],
  };
  const [title, lead, empty] = titles[tab];
  const withFilters = tab === "registered" || tab === "rejected";
  const shown = withFilters ? all.filter(matchesFilters) : all;
  view.replaceChildren(
    el("h1", {}, t(title)),
    el("p", { class: "subtle" }, t(lead)),
    withFilters && all.length > 0 ? filterBar(tab, all, shown) : "",
    invoiceRows(shown, all.length === 0 ? t(empty) : t("fNoMatch"), tab === "needs_review" || tab === "failed" ? "review" : "done"),
  );
}

function numberFrom(input: HTMLInputElement): number | null {
  const text = input.value.replace(/[,\s¥￥]/g, "").replace(/^[△▲]/, "-");
  if (text === "") return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

function rateFrom(select: HTMLSelectElement): Rate {
  return select.value === "8" ? 8 : select.value === "10" ? 10 : null;
}

function rateSelect(rate: Rate, field: string): HTMLSelectElement {
  return el(
    "select",
    { dataset: { field }, "aria-label": "Tax rate" },
    el("option", { value: "", selected: rate === null }, "—"),
    el("option", { value: "10", selected: rate === 10 }, "10%"),
    el("option", { value: "8", selected: rate === 8 }, "8%"),
  );
}

function input(value: string | number | null, field: string, extra: Record<string, unknown> = {}): HTMLInputElement {
  return el("input", { value: value === null ? "" : String(value), dataset: { field }, ...extra });
}

function collectDraft(form: HTMLElement): Draft {
  const pick = <T extends HTMLElement>(field: string) => form.querySelector<T>(`[data-field="${field}"]`) as T;
  const lines: Line[] = [...form.querySelectorAll<HTMLTableRowElement>("tr[data-line]")].map((row) => {
    const index = row.dataset.line as string;
    return {
      description: pick<HTMLInputElement>(`lines.${index}.description`).value.trim(),
      quantity: numberFrom(pick<HTMLInputElement>(`lines.${index}.quantity`)),
      unit: pick<HTMLInputElement>(`lines.${index}.unit`).value.trim(),
      unitPrice: numberFrom(pick<HTMLInputElement>(`lines.${index}.unitPrice`)),
      taxRate: rateFrom(pick<HTMLSelectElement>(`lines.${index}.taxRate`)),
      amount: numberFrom(pick<HTMLInputElement>(`lines.${index}.amount`)),
    };
  });
  const taxRows: TaxRow[] = [...form.querySelectorAll<HTMLElement>("[data-tax-row]")].map((row) => {
    const index = row.dataset.taxRow as string;
    return {
      rate: rateFrom(pick<HTMLSelectElement>(`taxRows.${index}.rate`)),
      taxableAmount: numberFrom(pick<HTMLInputElement>(`taxRows.${index}.taxableAmount`)),
      tax: numberFrom(pick<HTMLInputElement>(`taxRows.${index}.tax`)),
    };
  });
  const partner = pick<HTMLInputElement>("partnerCode").value;
  return {
    supplierName: pick<HTMLInputElement>("supplierName").value.trim(),
    registrationNumber: pick<HTMLInputElement>("registrationNumber").value.trim().toUpperCase(),
    partnerCode: partner === "" ? null : partner,
    invoiceNumber: pick<HTMLInputElement>("invoiceNumber").value.trim(),
    issueDate: pick<HTMLInputElement>("issueDate").value || null,
    dueDate: pick<HTMLInputElement>("dueDate").value || null,
    bankDetails: pick<HTMLInputElement>("bankDetails").value.trim(),
    lines,
    subtotal: numberFrom(pick<HTMLInputElement>("subtotal")),
    taxRows,
    total: numberFrom(pick<HTMLInputElement>("total")),
  };
}

async function saveNow(form: HTMLElement): Promise<void> {
  window.clearTimeout(saveTimer);
  if (!openReviewId) return;
  try {
    reviewDetails = await api<Details>("PUT", `/api/invoices/${openReviewId}/draft`, { draft: collectDraft(form), by: reviewerName() || "reviewer" });
    refreshFindings();
  } catch (error) {
    toast((error as Error).message);
  } finally {
    savePending = false;
    refreshDecision();
  }
}

function scheduleSave(form: HTMLElement): void {
  savePending = true;
  refreshDecision();
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => void saveNow(form), 600);
}

function describeChange(before: Issue[], after: Issue[]): string {
  const blocking = (list: Issue[]) => list.filter((issue) => issue.severity !== "note");
  const beforeCodes = new Set(blocking(before).map((issue) => issue.code));
  const afterCodes = new Set(blocking(after).map((issue) => issue.code));
  const cleared = [...beforeCodes].filter((code) => !afterCodes.has(code)).length;
  const added = [...afterCodes].filter((code) => !beforeCodes.has(code)).length;
  const toFix = blocking(after).filter((issue) => issue.severity === "fix").length;
  const toTick = blocking(after).filter((issue) => issue.severity === "confirm" && !acknowledgedHere.has(issue.code)).length;

  const parts: string[] = [];
  if (cleared) parts.push(`${cleared} finding(s) cleared`);
  if (added) parts.push(`${added} new finding(s)`);
  if (!cleared && !added) parts.push("No change");
  if (toFix) parts.push(`${toFix} still to fix`);
  else if (toTick) parts.push(`${toTick} still to tick (ticks are yours to give, checking again cannot clear them)`);
  else parts.push("ready to approve");
  return `Checked again: ${parts.join(", ")}.`;
}

async function checkAgain(button: HTMLButtonElement, id: string): Promise<void> {
  const label = button.textContent;
  button.disabled = true;
  button.textContent = t("checking");
  try {
    if (savePending && openForm) await saveNow(openForm);
    const before = reviewDetails?.issues ?? [];
    reviewDetails = await api<Details>("POST", `/api/invoices/${id}/check-again`);
    refreshFindings();
    toast(describeChange(before, reviewDetails.issues));
  } catch (error) {
    toast(`Could not check again: ${(error as Error).message}`);
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
}

function linesTable(draft: Draft, form: HTMLElement): HTMLElement {
  const body = el("tbody", {});
  const addRow = (line: Line, index: number) => {
    body.append(
      el(
        "tr",
        { dataset: { line: String(index) } },
        el("td", { dataset: { label: t("description") }, class: "cell-desc" }, input(line.description, `lines.${index}.description`, { "aria-label": `Line ${index + 1} description` })),
        el("td", { class: "num", dataset: { label: t("qty") } }, input(line.quantity, `lines.${index}.quantity`, { inputMode: "decimal", "aria-label": `Line ${index + 1} quantity` })),
        el("td", { dataset: { label: t("unit") } }, input(line.unit, `lines.${index}.unit`, { "aria-label": `Line ${index + 1} unit` })),
        el("td", { class: "num", dataset: { label: t("unitPrice") } }, input(line.unitPrice, `lines.${index}.unitPrice`, { inputMode: "decimal", "aria-label": `Line ${index + 1} unit price` })),
        el("td", { dataset: { label: t("taxRate") } }, rateSelect(line.taxRate, `lines.${index}.taxRate`)),
        el("td", { class: "num", dataset: { label: t("amount") } }, input(line.amount, `lines.${index}.amount`, { inputMode: "numeric", "aria-label": `Line ${index + 1} amount` })),
        el("td", { class: "cell-remove" }, el("button", { type: "button", class: "small secondary", title: "Remove line", "aria-label": `Remove line ${index + 1}`, onclick: () => removeLine(index) }, "×")),
      ),
    );
  };
  const removeLine = (index: number) => {
    const current = collectDraft(form);
    current.lines.splice(index, 1);
    rebuildLines(current);
  };
  const rebuildLines = (current: Draft) => {
    body.replaceChildren();
    current.lines.forEach(addRow);
    scheduleSave(form);
  };
  draft.lines.forEach(addRow);
  return el(
    "div",
    {},
    el(
      "table",
      { class: "lines", dataset: { field: "lines" } },
      el(
        "thead",
        {},
        el("tr", {}, el("th", { class: "col-desc" }, t("description")), el("th", { class: "col-qty" }, t("qty")), el("th", { class: "col-unit" }, t("unit")), el("th", { class: "col-price" }, t("unitPrice")), el("th", { class: "col-rate" }, t("taxRate")), el("th", { class: "col-amount" }, t("amount")), el("th", { class: "col-remove" }, "")),
      ),
      body,
    ),
    el(
      "button",
      {
        type: "button",
        class: "small secondary",
        onclick: () => {
          const current = collectDraft(form);
          current.lines.push({ description: "", quantity: null, unit: "", unitPrice: null, taxRate: null, amount: null });
          rebuildLines(current);
        },
      },
      t("addLine"),
    ),
  );
}

function totalsBlock(draft: Draft): HTMLElement {
  const rows: Child[] = [el("div", { class: "label" }, t("subtotal")), input(draft.subtotal, "subtotal", { inputMode: "numeric", "aria-label": "Subtotal" }), el("div", { class: "expect", dataset: { expect: "subtotal" } })];
  draft.taxRows.forEach((row, index) => {
    rows.push(
      el("div", { class: "label tax-label", dataset: { taxRow: String(index) } }, el("span", {}, t("taxLabel")), rateSelect(row.rate, `taxRows.${index}.rate`), el("span", {}, t("taxOn")), input(row.taxableAmount, `taxRows.${index}.taxableAmount`, { inputMode: "numeric", "aria-label": "Taxable amount" })),
      input(row.tax, `taxRows.${index}.tax`, { inputMode: "numeric", "aria-label": "Tax" }),
      el("div", { class: "expect", dataset: { expect: `tax-${index}` } }),
    );
  });
  rows.push(el("div", { class: "label" }, el("strong", {}, t("total"))), input(draft.total, "total", { inputMode: "numeric", "aria-label": "Total" }), el("div", { class: "expect", dataset: { expect: "total" } }));
  return el("div", { class: "totals", dataset: { field: "taxRows" } }, ...rows);
}

const comparable = (text: string) => text.normalize("NFKC").toLowerCase().replace(/株式会社|有限会社|合同会社|\s/g, "");

function partnerLabel(code: string | null): string {
  const partner = partners.find((entry) => entry.partner_code === code);
  return partner ? `${partner.name} (${partner.partner_code})` : t("notInList");
}

function partnerPicker(draft: Draft): HTMLElement {
  const chosen = el("input", { type: "hidden", value: draft.partnerCode ?? "", dataset: { field: "partnerCode" } });
  const search = el("input", {
    class: "combo-input",
    value: partnerLabel(draft.partnerCode),
    role: "combobox",
    autocomplete: "off",
    spellcheck: false,
    placeholder: t("supplierSearch"),
    "aria-autocomplete": "list",
    "aria-expanded": "false",
    "aria-controls": "partner-options",
    dataset: { highlightFor: "partnerCode" },
  });
  const list = el("ul", { class: "combo-list", id: "partner-options", role: "listbox", hidden: true });
  const picker = el("div", { class: "combo" }, search, chosen, list);
  let options: { code: string; label: string; detail: string }[] = [];
  let active = 0;

  const everyOption = () => [
    ...partners.map((partner) => ({
      code: partner.partner_code,
      label: partner.name,
      detail: [partner.partner_code, partner.registration_no, ...partner.aliases].join(" · "),
      haystack: comparable([partner.name, partner.partner_code, partner.registration_no, ...partner.aliases].join(" ")),
    })),
    { code: "", label: t("notInList"), detail: t("holdUntil"), haystack: comparable(`not in the supplier list none ${t("notInList")}`) },
  ];

  const paint = () => {
    list.replaceChildren(
      ...(options.length
        ? options.map((option, index) =>
            el(
              "li",
              {
                id: `partner-option-${index}`,
                role: "option",
                class: `combo-option${index === active ? " active" : ""}`,
                "aria-selected": String(option.code === chosen.value),
                onmousedown: (event: Event) => {
                  event.preventDefault();
                  pick(index);
                },
                onmousemove: () => {
                  if (active === index) return;
                  active = index;
                  paint();
                },
              },
              el("span", { class: "combo-name" }, option.label),
              el("span", { class: "combo-detail" }, option.detail),
            ),
          )
        : [el("li", { class: "combo-empty" }, t("noSupplierMatch"))]),
    );
    search.setAttribute("aria-activedescendant", options.length ? `partner-option-${active}` : "");
    list.querySelector(".combo-option.active")?.scrollIntoView({ block: "nearest" });
  };

  const open = (filter: string) => {
    const wanted = comparable(filter);
    options = everyOption().filter((option) => wanted === "" || option.haystack.includes(wanted));
    active = Math.max(0, options.findIndex((option) => option.code === chosen.value));
    list.hidden = false;
    search.setAttribute("aria-expanded", "true");
    paint();
  };

  const close = () => {
    list.hidden = true;
    search.setAttribute("aria-expanded", "false");
    search.value = partnerLabel(chosen.value || null);
  };

  const pick = (index: number) => {
    const option = options[index];
    if (!option) return;
    const changed = chosen.value !== option.code;
    chosen.value = option.code;
    close();
    if (changed) chosen.dispatchEvent(new Event("change", { bubbles: true }));
  };

  search.addEventListener("focus", () => {
    search.select();
    open("");
  });
  search.addEventListener("click", () => list.hidden && open(""));
  search.addEventListener("input", (event) => {
    event.stopPropagation();
    open(search.value);
  });
  search.addEventListener("change", (event) => event.stopPropagation());
  search.addEventListener("blur", close);
  search.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (list.hidden) return open("");
      if (options.length === 0) return;
      active = (active + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
      paint();
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (!list.hidden) pick(active);
    } else if (event.key === "Escape") {
      if (!list.hidden) {
        event.preventDefault();
        close();
      }
    }
  });

  return picker;
}

function field(labelText: string, control: HTMLElement, hint?: string, wide = false): HTMLElement {
  const id = `f-${Math.random().toString(36).slice(2, 9)}`;
  const labelled = control.querySelector<HTMLElement>(".combo-input") ?? control;
  labelled.id = labelled.id || id;
  return el("div", { class: wide ? "wide" : "" }, el("label", { htmlFor: labelled.id }, labelText), control, hint ? el("div", { class: "hint" }, hint) : null);
}

function documentPreview(details: Details): HTMLElement {
  const source = `/api/invoices/${details.id}/file`;
  const holder = el("div", { class: "card document" });
  if (details.mimeType === "application/pdf") {
    holder.append(el("iframe", { src: source, title: `Invoice ${details.fileName}` }));
  } else {
    const image = el("img", { src: source, alt: `Invoice ${details.fileName}. Click to zoom.` });
    image.addEventListener("click", () => holder.classList.toggle("zoomed"));
    holder.append(image);
  }
  return holder;
}

function reviewQueue(): Summary[] {
  return invoices.filter((invoice) => invoice.status === "needs_review");
}

function goToNeighbour(step: number): void {
  const queue = reviewQueue();
  const position = queue.findIndex((invoice) => invoice.id === openReviewId);
  const next = queue[position + step];
  if (next) location.hash = `#invoice/${next.id}`;
}

function refreshFindings(): void {
  const details = reviewDetails;
  const holder = document.getElementById("findings");
  if (!details || !holder) return;

  const groups: [Severity, string][] = [
    ["fix", t("mustFix")],
    ["confirm", ""],
    ["note", t("forInfo")],
  ];
  const items: HTMLElement[] = [];
  for (const [severity, label] of groups) {
    for (const issue of details.issues.filter((entry) => entry.severity === severity)) {
      const parts: Child[] = [];
      if (severity === "confirm") {
        const box = el("input", { type: "checkbox", checked: acknowledgedHere.has(issue.code), "aria-label": `I have checked: ${issue.message}` });
        box.addEventListener("change", () => {
          if (box.checked) acknowledgedHere.add(issue.code);
          else acknowledgedHere.delete(issue.code);
          refreshDecision();
        });
        parts.push(box);
      } else {
        parts.push(el("span", { class: "tag" }, label));
      }
      parts.push(el("span", {}, issue.message));
      items.push(el(severity === "confirm" ? "label" : "div", { class: `finding ${severity}` }, ...parts));
    }
  }
  holder.replaceChildren(...(items.length ? items : [el("div", { class: "all-clear" }, t("allClear"))]));

  document.querySelectorAll(".has-problem, .has-doubt").forEach((node) => node.classList.remove("has-problem", "has-doubt"));
  for (const issue of details.issues) {
    if (!issue.field || issue.severity === "note") continue;
    const target = document.querySelector(`[data-highlight-for="${issue.field}"]`) ?? document.querySelector(`[data-field="${issue.field}"]`);
    target?.classList.add(issue.severity === "fix" ? "has-problem" : "has-doubt");
  }

  const expected = details.expected;
  const setExpect = (key: string, printed: number | null, wanted: number | undefined) => {
    const cell = document.querySelector<HTMLElement>(`[data-expect="${key}"]`);
    if (!cell) return;
    if (wanted === undefined) {
      cell.textContent = "";
      return;
    }
    const matches = printed === wanted;
    cell.className = `expect ${matches ? "ok" : "off"}`;
    cell.textContent = matches ? t("matches") : t("systemValue", { v: yen(wanted) });
  };
  const draft = details.draft;
  if (draft) {
    setExpect("subtotal", draft.subtotal, expected?.subtotal);
    setExpect("total", draft.total, expected?.total);
    draft.taxRows.forEach((row, index) => {
      setExpect(`tax-${index}`, row.tax, expected?.taxByRate.find((entry) => entry.rate === row.rate)?.tax);
    });
  }
  refreshDecision();
}

function refreshDecision(): void {
  const approve = document.getElementById("approve") as HTMLButtonElement | null;
  const why = document.getElementById("why-disabled");
  if (!approve || !why || !reviewDetails) return;
  const mustFix = reviewDetails.issues.filter((issue) => issue.severity === "fix").length;
  const toTick = reviewDetails.issues.filter((issue) => issue.severity === "confirm" && !acknowledgedHere.has(issue.code)).length;
  const name = (document.getElementById("reviewer") as HTMLInputElement | null)?.value.trim() ?? "";
  const reasons: string[] = [];
  if (savePending) reasons.push(t("rSaving"));
  if (mustFix) reasons.push(t("rFix", { n: mustFix }));
  if (toTick) reasons.push(t("rTick", { n: toTick }));
  if (!name) reasons.push(t("rName"));
  approve.disabled = reasons.length > 0;
  why.textContent = reasons.length ? t("toApprove", { r: reasons.join(t("listJoin")) }) : t("ready");
}

async function approveOpenInvoice(): Promise<void> {
  const approve = document.getElementById("approve") as HTMLButtonElement | null;
  if (!openReviewId || !approve || approve.disabled) return;
  approve.disabled = true;
  approve.textContent = t("registering");
  try {
    const result = await api<Details>("POST", `/api/invoices/${openReviewId}/approve`, { by: reviewerName(), acknowledged: [...acknowledgedHere] });
    if (result.status === "registered") {
      toast(t("toastRegistered", { id: result.accountingId ?? "" }));
      await refreshList();
      const next = reviewQueue()[0];
      location.hash = next ? `#invoice/${next.id}` : "#needs_review";
    } else {
      reviewDetails = result;
      toast(t("toastNotRegistered"));
      refreshFindings();
    }
  } catch (error) {
    toast((error as Error).message);
  } finally {
    approve.textContent = t("approve");
    refreshDecision();
  }
}

function openRejectDialog(): void {
  if (!openReviewId) return;
  if (!reviewerName()) {
    toast(t("toastNameFirst"));
    document.getElementById("reviewer")?.focus();
    return;
  }
  const dialog = document.getElementById("reject-dialog") as HTMLDialogElement;
  (document.getElementById("reject-reason") as HTMLTextAreaElement).value = "";
  dialog.showModal();
}

async function rejectOpenInvoice(reason: string): Promise<void> {
  if (!openReviewId) return;
  const name = reviewerName();
  if (!name) {
    toast(t("toastNameFirst"));
    return;
  }
  try {
    await api("POST", `/api/invoices/${openReviewId}/reject`, { by: name, reason });
    toast(t("toastRejected"));
    await refreshList();
    const next = reviewQueue()[0];
    location.hash = next ? `#invoice/${next.id}` : "#needs_review";
  } catch (error) {
    toast((error as Error).message);
  }
}

function historyList(details: Details): HTMLElement {
  return el(
    "details",
    { class: "history" },
    el("summary", {}, t("history", { n: details.history.length })),
    el("ol", {}, ...details.history.map((entry) => el("li", {}, `${new Date(entry.at).toLocaleString(lang === "ja" ? "ja-JP" : undefined)} · ${entry.by} · ${entry.action}${entry.detail ? ` · ${entry.detail}` : ""}`))),
  );
}

function readOnlyBanner(details: Details): HTMLElement {
  if (details.status === "registered") return el("div", { class: "banner registered" }, t("bRegistered", { id: details.accountingId ?? "" }));
  if (details.status === "rejected") {
    const reason = [...details.history].reverse().find((entry) => entry.action === "rejected");
    return el("div", { class: "banner rejected" }, t("bRejected", { by: reason?.by ?? t("someone"), why: reason?.detail ?? "" }));
  }
  if (details.status === "failed") {
    return el(
      "div",
      { class: "banner failed" },
      t("bFailed", { why: details.failure ?? "" }),
      el(
        "button",
        {
          type: "button",
          class: "small",
          onclick: async () => {
            await api("POST", `/api/invoices/${details.id}/retry`).catch((error: Error) => toast(error.message));
            void showInvoice(details.id);
          },
        },
        t("tryAgain"),
      ),
    );
  }
  return el("div", { class: "banner working" }, t("bWorking", { s: statusLabel(details.status) }));
}

function reviewForm(details: Details): HTMLElement {
  const draft = details.draft as Draft;
  const form = el("form", { class: "panel card", onsubmit: (event: Event) => event.preventDefault() });
  openForm = form;
  const editable = details.status === "needs_review";

  form.append(
    el("h2", {}, t("invoiceDetails")),
    el(
      "div",
      { class: "form-grid" },
      field(t("supplierInSystem"), partnerPicker(draft), t("printedOn", { v: draft.supplierName || "—" }), true),
      field(t("nameAsPrinted"), input(draft.supplierName, "supplierName")),
      field(t("regNo"), input(draft.registrationNumber, "registrationNumber")),
      field(t("colInvoiceNo"), input(draft.invoiceNumber, "invoiceNumber")),
      el("div", {}),
      field(t("colIssue"), input(draft.issueDate, "issueDate", { type: "date" })),
      field(t("colDue"), input(draft.dueDate, "dueDate", { type: "date" })),
      field(t("bank"), input(draft.bankDetails, "bankDetails"), undefined, true),
    ),
    el("h2", { style: "margin-top:18px" }, t("lines")),
    linesTable(draft, form),
    totalsBlock(draft),
  );
  if (editable) {
    form.addEventListener("input", () => scheduleSave(form));
    form.addEventListener("change", () => scheduleSave(form));
  } else {
    form.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>("input, select, button").forEach((control) => (control.disabled = true));
  }
  return form;
}

function decisionPanel(): HTMLElement {
  const name = el("input", { id: "reviewer", value: reviewerName(), placeholder: t("yourName"), autocomplete: "name" });
  name.addEventListener("input", () => {
    localStorage.setItem("reviewerName", name.value.trim());
    refreshDecision();
  });
  return el(
    "section",
    { class: "panel card decision" },
    el(
      "div",
      { class: "row" },
      el("div", {}, el("label", { htmlFor: "reviewer" }, t("reviewedBy")), name),
      el("button", { type: "button", class: "outline-danger", onclick: openRejectDialog }, t("reject")),
      el("button", { type: "button", class: "good", id: "approve", onclick: () => void approveOpenInvoice() }, t("approve")),
    ),
    el("div", { class: "why-disabled", id: "why-disabled", "aria-live": "polite" }),
    el(
      "div",
      { class: "keys" },
      el("kbd", {}, "←"), " ", el("kbd", {}, "→"), t("keysPrevNext"),
      el("kbd", {}, "A"), t("keysApprove"),
      el("kbd", {}, "R"), t("keysReject"),
    ),
  );
}

async function showInvoice(id: string): Promise<void> {
  let details: Details;
  view.classList.add("busy");
  try {
    details = await api<Details>("GET", `/api/invoices/${id}`);
  } catch (error) {
    view.replaceChildren(el("div", { class: "card empty" }, (error as Error).message));
    return;
  } finally {
    view.classList.remove("busy");
  }
  if (location.hash !== `#invoice/${id}`) return;
  if (openReviewId !== id) acknowledgedHere.clear();
  openReviewId = id;
  reviewDetails = details;
  for (const code of details.acknowledged) acknowledgedHere.add(code);

  const queue = reviewQueue();
  const position = queue.findIndex((invoice) => invoice.id === id);
  const header = el(
    "div",
    { class: "review-head" },
    el("button", { type: "button", class: "secondary small", onclick: () => (location.hash = `#${tabForStatus(details.status)}`) }, t("back")),
    el("h1", {}, `${details.invoiceNumber || details.fileName}${details.supplierName ? ` · ${details.supplierName}` : ""}`),
    statusChip(details.status),
    position >= 0 ? el("span", { class: "position" }, t("position", { a: position + 1, b: queue.length })) : null,
    details.status === "needs_review"
      ? el(
          "button",
          {
            type: "button",
            class: "secondary small",
            title: "Saves your edits, then runs every check again against the accounting system. Use it after fixing fields, adding a supplier, or when the accounting system was offline.",
            onclick: (event: Event) => void checkAgain(event.currentTarget as HTMLButtonElement, id),
          },
          t("checkAgain"),
        )
      : null,
    canRemove(details.status)
      ? el(
          "button",
          {
            type: "button",
            class: "quiet-danger small",
            title: "Delete this upload, for example a wrong file or a test",
            onclick: async () => {
              if (await removeUpload(details)) location.hash = `#${tabForStatus(details.status)}`;
            },
          },
          t("remove"),
        )
      : null,
  );

  const right = el("div", {});
  if (details.status !== "needs_review") right.append(readOnlyBanner(details));
  if (details.issues.length > 0 || details.status === "needs_review") {
    right.append(el("section", { class: "panel card" }, el("h2", {}, t("findings")), el("div", { class: "findings", id: "findings" })));
  }
  if (details.draft) right.append(reviewForm(details));
  if (details.status === "needs_review") right.append(decisionPanel());
  right.append(historyList(details));

  view.replaceChildren(header, el("div", { class: "review" }, documentPreview(details), right));
  highlightTab();
  refreshFindings();
}

let lastPainted = "";

function render(force = false): void {
  highlightTab();
  updateCounts();
  const tab = currentTab();
  if (tab === "invoice") return;
  openReviewId = null;
  reviewDetails = null;
  openForm = null;
  const paint = `${lang}|${tab}|${JSON.stringify(filters)}|${lastBatch.join()}|${JSON.stringify(uploading)}|${JSON.stringify(invoices)}`;
  if (!force && paint === lastPainted) return;
  lastPainted = paint;
  const focusedRow = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>("tr[data-id]")?.dataset.id;
  const searching = document.activeElement?.id === "filter-search";
  if (tab === "upload") renderUpload();
  else renderList(tab as ListTab);
  if (focusedRow) view.querySelector<HTMLElement>(`tr[data-id="${focusedRow}"]`)?.focus({ preventScroll: true });
  if (searching) {
    const search = document.getElementById("filter-search") as HTMLInputElement | null;
    search?.focus({ preventScroll: true });
    search?.setSelectionRange(search.value.length, search.value.length);
  }
}

async function refreshList(): Promise<void> {
  try {
    const reply = await api<{ invoices: Summary[] }>("GET", "/api/invoices");
    invoices = reply.invoices;
  } catch {
    return;
  }
  if (currentTab() === "invoice" && openReviewId && reviewDetails) {
    const latest = invoices.find((invoice) => invoice.id === openReviewId);
    updateCounts();
    if (latest && latest.status !== reviewDetails.status) void showInvoice(openReviewId);
    return;
  }
  render();
}

async function refreshStatus(): Promise<void> {
  try {
    showStatus(await api<SystemStatus>("GET", "/api/status"));
  } catch {
    showStatus({ provider: null, problems: ["Invoice Reader is not responding. Is it still running?"], accountingOnline: false, waitingToRead: 0 });
  }
}

let lastListTab = "";

function onRouteChange(): void {
  const hash = location.hash.replace(/^#/, "");
  // Search and supplier belong to one list; the month carries over, since month-end work spans lists.
  const tab = currentTab();
  if (tab !== "invoice" && tab !== lastListTab) {
    filters.search = "";
    filters.supplier = "";
    lastListTab = tab;
  }
  highlightTab();
  if (hash.startsWith("invoice/")) void showInvoice(hash.slice("invoice/".length));
  else render(true);
  window.scrollTo({ top: 0 });
  view.focus({ preventScroll: true });
}

document.addEventListener("keydown", (event) => {
  if (currentTab() !== "invoice" || event.metaKey || event.ctrlKey || event.altKey) return;
  const target = event.target as HTMLElement;
  if (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || (document.getElementById("reject-dialog") as HTMLDialogElement).open) return;
  if (event.key === "ArrowRight") goToNeighbour(1);
  else if (event.key === "ArrowLeft") goToNeighbour(-1);
  else if (event.key.toLowerCase() === "a") void approveOpenInvoice();
  else if (event.key.toLowerCase() === "r" && reviewDetails?.status === "needs_review") openRejectDialog();
});

document.getElementById("reject-cancel")?.addEventListener("click", () => (document.getElementById("reject-dialog") as HTMLDialogElement).close());
document.getElementById("reject-form")?.addEventListener("submit", (event) => {
  const reason = (document.getElementById("reject-reason") as HTMLTextAreaElement).value.trim();
  if (!reason) {
    event.preventDefault();
    return;
  }
  void rejectOpenInvoice(reason);
});

window.addEventListener("hashchange", onRouteChange);

document.getElementById("lang-toggle")?.addEventListener("click", async () => {
  lang = lang === "ja" ? "en" : "ja";
  localStorage.setItem("lang", lang);
  applyStaticText();
  if (currentTab() === "invoice" && openReviewId) {
    if (savePending && openForm) await saveNow(openForm);
    void showInvoice(openReviewId);
  } else render(true);
});

async function start(): Promise<void> {
  applyStaticText();
  await Promise.all([refreshStatus(), refreshList()]);
  partners = (await api<{ partners: Partner[] }>("GET", "/api/partners").catch(() => ({ partners: [] }))).partners;
  onRouteChange();
  setInterval(() => void refreshList(), 2000);
  setInterval(() => void refreshStatus(), 10000);
}

void start();
