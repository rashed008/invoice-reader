// Hand-typed readings of the 12 sample invoices, used by the demo reader and the tests. Not AI output.
import type { ReadInvoice } from "../invoiceSchema.js";

const bank = "架空銀行 丸の内支店 普通 1234567";

function line(description: string, quantity: string | null, unit: string, unitPrice: string | null, amount: string, taxRate: string | null = null): ReadInvoice["lines"][number] {
  return { description, quantity, unit, unit_price: unitPrice, tax_rate: taxRate, amount };
}

function invoice(fields: Omit<ReadInvoice, "is_invoice" | "bank_details" | "handwriting" | "unsure_fields" | "reader_notes"> & Partial<ReadInvoice>): ReadInvoice {
  return {
    is_invoice: true,
    bank_details: bank,
    handwriting: [],
    unsure_fields: [],
    reader_notes: null,
    ...fields,
  };
}

const osakaLines = Array.from({ length: 26 }, (_, index) => {
  const quantity = index + 6;
  const price = 930 + 130 * index;
  return line(`治具部材 No.${String(index + 1).padStart(3, "0")}`, String(quantity), "個", price.toLocaleString("en-US"), (quantity * price).toLocaleString("en-US"));
});

export const sampleReadings: Record<string, ReadInvoice> = {
  "01": invoice({ supplier_name: "株式会社山田製作所", registration_number: "T1010001000101", invoice_number: "YM-2026-0107", issue_date: "2026年1月7日", due_date: "2026年2月28日",
    lines: [line("精密部品A-100", "120", "個", "1,250", "150,000"), line("精密部品B-220", "40", "個", "3,400", "136,000"), line("梱包・輸送費", null, "式", null, "18,000")],
    subtotal: "304,000", tax_rows: [{ rate: "10%", taxable_amount: "304,000", tax: "30,400" }], total: "334,400" }),
  "02": invoice({ supplier_name: "大阪機械工業株式会社", registration_number: "T4040004000404", invoice_number: "OSK-26-0112", issue_date: "2026年1月12日", due_date: "2026年2月20日",
    lines: osakaLines, subtotal: "1,419,080", tax_rows: [{ rate: "10%", taxable_amount: "1,419,080", tax: "141,908" }], total: "1,560,988" }),
  "03": invoice({ supplier_name: "東京フーズ株式会社", registration_number: "T3030003000303", invoice_number: "TF-2026-0115", issue_date: "2026年1月15日", due_date: "2026年2月15日",
    lines: [line("業務用コーヒー豆 1kg", "24", "袋", "2,800", "67,200", "8%"), line("紙コップ 100個入", "30", "箱", "1,200", "36,000", "10%"), line("ミネラルウォーター 2L", "48", "本", "180", "8,640", "8%"), line("配送手数料", null, "式", null, "3,500", "10%")],
    subtotal: "115,340", tax_rows: [{ rate: "10%", taxable_amount: "39,500", tax: "3,950" }, { rate: "8%", taxable_amount: "75,840", tax: "6,067" }], total: "125,357" }),
  "04": invoice({ supplier_name: "有限会社佐藤商店", registration_number: "T2020002000202", invoice_number: "SATO-260118", issue_date: "2026/01/18", due_date: "2026/03/31",
    lines: [line("事務用品セット", "15", "セット", "4,800", "¥72,000"), line("コピー用紙 A4", "60", "箱", "2,450", "¥147,000")],
    subtotal: "¥219,000", tax_rows: [{ rate: "10%", taxable_amount: "219,000", tax: "¥21,900" }], total: "¥240,900",
    handwriting: [{ text: "受領 1/20 経理", location: "next to the addressee", possible_meaning: "Received by accounting on 20 January" }] }),
  "05": invoice({ supplier_name: "みらいITソリューションズ株式会社", registration_number: "T5050005000505", invoice_number: "MIT-2026-011", issue_date: "2026年1月20日", due_date: "2026年2月28日",
    lines: [line("基幹システム保守 (1月分)", null, "式", null, "280,000"), line("障害対応 (時間外)", "6", "時間", "12,000", "72,000"), line("VPN 回線利用料", null, "式", null, "45,000")],
    subtotal: "397,000", tax_rows: [{ rate: "10%", taxable_amount: "397,000", tax: "39,700" }], total: "436,700" }),
  "06": invoice({ supplier_name: "ヤマダ製作所", registration_number: "T1010001000101", invoice_number: "YM-2026-0122", issue_date: "2026年1月22日", due_date: "2026年2月28日",
    lines: [line("表面処理加工", "200", "個", "340", "68,000"), line("特急対応費", null, "式", null, "25,000")],
    subtotal: "93,000", tax_rows: [{ rate: "10%", taxable_amount: "93,000", tax: "9,300" }], total: "102,300" }),
  "07": invoice({ supplier_name: "株式会社山田製作所", registration_number: "T1010001000101", invoice_number: "YM-2026-0107", issue_date: "2026年1月7日", due_date: "2026年2月28日",
    lines: [line("精密部品A-100", "120", "個", "1,250", "150,000"), line("精密部品B-220", "40", "個", "3,400", "136,000"), line("梱包・輸送費", null, "式", null, "18,000")],
    subtotal: "304,000", tax_rows: [{ rate: "10%", taxable_amount: "304,000", tax: "30,400" }], total: "334,400" }),
  "08": invoice({ supplier_name: "東京フーズ株式会社", registration_number: "T3030003000303", invoice_number: "TF-2026-0125", issue_date: "2026年1月25日", due_date: "2026年2月25日",
    lines: [line("冷凍食材セット", "12", "箱", "8,600", "103,200", "8%"), line("保冷配送料", null, "式", null, "6,800", "10%")],
    subtotal: "110,000", tax_rows: [{ rate: "10%", taxable_amount: "6,800", tax: "680" }, { rate: "8%", taxable_amount: "103,200", tax: "8,256" }], total: "118,936",
    handwriting: [{ text: "至急", location: "after the addressee", possible_meaning: "Urgent" }, { text: "→ 3/15 に変更", location: "over the bank account line, near the due date", possible_meaning: "Due date changed to 15 March" }] }),
  "09": invoice({ supplier_name: "大阪機械工業株式会社", registration_number: "T4040004000404", invoice_number: "OSK-26-0128", issue_date: "2026年1月28日", due_date: "2026年2月20日",
    lines: [line("シャフト加工", "37", "個", "2,733", "101,121"), line("熱処理", "37", "個", "891", "32,967")],
    subtotal: "134,088", tax_rows: [{ rate: "10%", taxable_amount: "134,088", tax: "13,408" }], total: "147,497" }),
  "10": invoice({ supplier_name: "新星ロジスティクス株式会社", registration_number: "T9090009000909", invoice_number: "SSL-2026-0203", issue_date: "2026年2月3日", due_date: "2026年3月31日",
    lines: [line("倉庫保管料 (1月分)", null, "式", null, "120,000"), line("入出庫作業", "340", "件", "220", "74,800")],
    subtotal: "194,800", tax_rows: [{ rate: "10%", taxable_amount: "194,800", tax: "19,480" }], total: "214,280" }),
  "11": invoice({ supplier_name: "有限会社佐藤商店", registration_number: "T2020002000202", invoice_number: "SATO-260205", issue_date: "令和8年2月5日", due_date: "令和8年3月31日",
    lines: [line("清掃用品一式", null, "式", null, "34,500"), line("トイレットペーパー", "40", "箱", "1,980", "79,200")],
    subtotal: "113,700", tax_rows: [{ rate: "10%", taxable_amount: "113,700", tax: "11,370" }], total: "125,070" }),
  "12": invoice({ supplier_name: "みらいITソリューションズ株式会社", registration_number: "T5050005000505", invoice_number: "MIT-2026-014", issue_date: "2026年2月10日", due_date: "2026年3月31日",
    lines: [line("業務システム改修", null, "式", null, "450,000"), line("追加ライセンス", "5", "本", "24,000", "120,000"), line("値引き", null, "式", null, "△30,000")],
    subtotal: "540,000", tax_rows: [{ rate: "10%", taxable_amount: "540,000", tax: "54,000" }], total: "594,000" }),
};

export const sampleFileHashes: Record<string, string> = {
  "86bc70cae7810fca47f86b8fe6da02889d4586dc653f10ad2d753e2dfe449f7d": "01",
  "4df466bd36beeb4cb968cecb11e3c652dcc6b6fdca989209c9bd29019988eb3f": "02",
  "40a5e04e550a4ebe6557db200c38d8a5915fc772e8ae5c8152301883343a94df": "03",
  "e96b7baf7f1ea8d92cccfc62efd9dcbf1571125dbca8e466d0f8494ab1e1ae82": "04",
  "5a34aa1b75084139a294a6257bd646a8f55039de1b5c50f19138a663863f81af": "05",
  "9e73f7a8693b6ab25d4335f6ffc15645ff795381ce654d5def6a634e4f763353": "06",
  "e50ba1855a427d89aaef091a5adff7d1e05aec133a593e783cc5f65f09e6b747": "07",
  "a004d02759f4841f024e19581721a0c3cd18d7f7352c35d6a833bdbcaf0da651": "08",
  "8c645d7f4a685893373858ca75479ede112364b767a980b0a0040402253e8aa1": "09",
  "678b89743f76d18ee21a2d6c046419411d2b10013ad1c2bf7abf211ecf57b310": "10",
  "e23134068c7d25e5ff08b3637b539fae94cff4cba4b3a11121326887173b9e41": "11",
  "87a3d62cf96a5945ce4a809af0b266103b737e88141962b90159509253cb0740": "12",
};
