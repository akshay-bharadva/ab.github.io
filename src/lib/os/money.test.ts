import { describe, expect, it } from "vitest";
import {
  addMonths,
  balances,
  budgetRows,
  categoryMemory,
  cents,
  formatMoney,
  guessCurrency,
  guessDateFormat,
  guessMapping,
  importRows,
  monthFlow,
  netWorth,
  parseCsv,
  parseDate,
  parseMoney,
  spendingPace,
  toAmount,
  type Account,
  type Budget,
  type Category,
  type Txn,
} from "./money";

const acct = (id: string, over: Partial<Account> = {}): Account => ({ id, name: id, type: "checking", currency: "EUR", institution: "", opening_balance: 0, sort_order: 0, created_at: "", updated_at: "", archived_at: null, ...over });
let n = 0;
const txn = (account_id: string, date: string, amount: number | string, over: Partial<Txn> = {}): Txn => ({ id: `t${++n}`, account_id, date, amount, payee: "", category_id: null, note: "", transfer_id: null, created_at: "", updated_at: "", ...over });
const cat = (id: string, kind: Category["kind"] = "expense"): Category => ({ id, name: id, kind, color: "gray", sort_order: 0, created_at: "", updated_at: "", archived_at: null });

describe("cents", () => {
  it("is exact where floats aren't", () => {
    expect(cents(0.1) + cents(0.2)).toBe(30);
    expect(cents("1234.56")).toBe(123456);
    expect(cents(-0.29)).toBe(-29);
    expect(toAmount(-123456)).toBe("-1234.56");
  });
});

describe("parseMoney", () => {
  it.each([
    ["12", 1200],
    ["12.5", 1250],
    ["-12.50", -1250],
    ["1,234.56", 123456],
    ["1.234,56", 123456],
    ["1 234,5", 123450],
    ["1,234", 123400],
    ["1,23,456.78", 12345678],
    ["(12.00)", -1200],
    ["12.00-", -1200],
    ["€ -3,20", -320],
    ["-€3.20", -320],
    ["₹1,23,456", 12345600],
    ["Rs.1,234.50", 123450],
    ["USD 99.99", 9999],
    ["+5", 500],
    ["−7.25", -725],
  ])("%s → %i cents", (input, want) => expect(parseMoney(input)).toBe(want));
  it.each(["", "abc", "1.2.3,4,5", "12.345,678", "."])("refuses %j", (input) => expect(parseMoney(input)).toBeNull());
});

describe("formatMoney", () => {
  it("uses a real minus sign and optional plus", () => {
    expect(formatMoney(-1250, "EUR")).toMatch(/^−.*12[.,]50/);
    expect(formatMoney(1250, "EUR", { signed: true }).startsWith("+")).toBe(true);
    expect(formatMoney(100, "XYZ")).toMatch(/1[.,]00/);
  });
});

describe("balances and net worth", () => {
  const accounts = [acct("a", { opening_balance: "100.10" }), acct("b", { currency: "INR" }), acct("c")];
  const txns = [txn("a", "2026-12-01", -0.1), txn("a", "2026-12-05", "-0.2"), txn("c", "2026-12-02", 50), txn("b", "2026-12-03", 1000)];
  it("starts from the opening balance and adds every transaction exactly", () => {
    const bal = balances(accounts, txns);
    expect(bal.get("a")).toBe(9980);
    expect(balances(accounts, txns, "2026-12-02").get("a")).toBe(10000);
  });
  it("totals net worth per currency, without converting", () => {
    expect(netWorth(accounts, balances(accounts, txns))).toEqual([
      { currency: "INR", cents: 100000 },
      { currency: "EUR", cents: 14980 },
    ]);
  });
});

describe("months", () => {
  it("steps across years", () => {
    expect(addMonths("2026-12-01", 1)).toBe("2027-01-01");
    expect(addMonths("2026-01-01", -1)).toBe("2025-12-01");
  });
  it("counts money in and out, but not transfers", () => {
    const txns = [txn("a", "2026-12-01", 3000), txn("a", "2026-12-02", -40.5), txn("a", "2026-12-03", -100, { transfer_id: "x" }), txn("b", "2026-12-03", 100, { transfer_id: "x" }), txn("a", "2026-11-30", -9)];
    expect(monthFlow(txns, "2026-12-01")).toEqual({ income: 300000, spending: 4050 });
  });
});

describe("budgetRows", () => {
  const categories = [cat("food"), cat("fun"), cat("rent"), cat("salary", "income"), cat("unused")];
  const budgets: Budget[] = [
    { id: "1", category_id: "food", month: "2026-12-01", amount: "300", created_at: "", updated_at: "" },
    { id: "2", category_id: "rent", month: "2026-12-01", amount: 1000, created_at: "", updated_at: "" },
    { id: "3", category_id: "food", month: "2026-11-01", amount: 999, created_at: "", updated_at: "" },
  ];
  const txns = [
    txn("a", "2026-12-02", -120.25, { category_id: "food" }),
    txn("a", "2026-12-09", -200, { category_id: "food" }),
    txn("a", "2026-12-10", 20.25, { category_id: "food" }), // a refund
    txn("a", "2026-12-04", -30, { category_id: "fun" }),
    txn("a", "2026-12-01", 3000, { category_id: "salary" }),
  ];
  it("compares this month's net spending with the budget", () => {
    const rows = budgetRows(categories, budgets, txns, "2026-12-01");
    expect(rows.map((r) => [r.category.id, r.budget, r.spent, r.left])).toEqual([
      ["food", 30000, 30000, 0],
      ["fun", 0, 3000, -3000],
      ["rent", 100000, 0, 100000],
    ]);
    expect(rows[1].ratio).toBe(Infinity);
  });
});

describe("categoryMemory", () => {
  it("remembers the latest category per payee, ignoring card numbers", () => {
    const mem = categoryMemory([txn("a", "2026-01-01", -1, { payee: "TESCO STORES 4821", category_id: "food" }), txn("a", "2026-02-01", -1, { payee: "Tesco Stores 9912", category_id: "shop" })]);
    expect(mem.get("tesco stores")).toBe("shop");
  });
});

describe("guessCurrency", () => {
  it("follows the browser's region", () => {
    expect(guessCurrency("en-IN")).toBe("INR");
    expect(guessCurrency("de-DE")).toBe("EUR");
    expect(guessCurrency("en")).toBe("USD");
  });
});

describe("CSV import", () => {
  it("parses quotes, embedded commas and newlines, and ; files", () => {
    expect(parseCsv('Date,Description,Amount\r\n2026-12-01,"Shop, Inc ""Main""",-12.50\n2026-12-02,"Two\nlines",3\n\n')).toEqual([
      ["Date", "Description", "Amount"],
      ["2026-12-01", 'Shop, Inc "Main"', "-12.50"],
      ["2026-12-02", "Two\nlines", "3"],
    ]);
    expect(parseCsv("Datum;Betrag\n01.12.2026;-1.234,56")[1]).toEqual(["01.12.2026", "-1.234,56"]);
  });
  it("reads common date formats and refuses impossible dates", () => {
    expect(parseDate("2026-12-03", "DMY")).toBe("2026-12-03");
    expect(parseDate("03/12/2026", "DMY")).toBe("2026-12-03");
    expect(parseDate("12/3/26", "MDY")).toBe("2026-12-03");
    expect(parseDate("3.12.2026", "DMY")).toBe("2026-12-03");
    expect(parseDate("03 Dec 2026", "MDY")).toBe("2026-12-03");
    expect(parseDate("31/02/2026", "DMY")).toBeNull();
  });
  it("guesses day-first or month-first from the data", () => {
    expect(guessDateFormat(["03/12/2026", "25/12/2026"])).toBe("DMY");
    expect(guessDateFormat(["12/03/2026", "12/25/2026"])).toBe("MDY");
    expect(guessDateFormat(["03/12/2026", "25/12/2026", "31/02/2026"])).toBe("DMY"); // one bad row doesn't decide
  });
  it("finds columns, including separate debit and credit", () => {
    expect(guessMapping(["Date", "Description", "Amount"])).toMatchObject({ date: 0, payee: 1, amount: 2, debit: -1, credit: -1 });
    expect(guessMapping(["Txn Date", "Narration", "Withdrawal Amt.", "Deposit Amt.", "Closing Balance"])).toMatchObject({ date: 0, payee: 1, amount: -1, debit: 2, credit: 3 });
  });
  it("builds rows, flags problems and skips what's already there", () => {
    const rows = [
      ["01/12/2026", "Coffee", "4.50", ""],
      ["02/12/2026", "Salary", "", "3,000.00"],
      ["31/02/2026", "Bad date", "1", ""],
      ["03/12/2026", "Nothing", "", ""],
    ];
    const map = { date: 0, payee: 1, amount: -1, debit: 2, credit: 3, note: -1 };
    const existing = [txn("a", "2026-12-01", -4.5, { payee: "COFFEE" })];
    const out = importRows(rows, map, "DMY", "a", existing);
    expect(out.map((r) => [r.date, r.amount, r.problem, r.duplicate])).toEqual([
      ["2026-12-01", -450, null, true],
      ["2026-12-02", 300000, null, false],
      [null, 100 - 100 - 100, "Can’t read the date", false],
      ["2026-12-03", 0, "Amount is zero", false],
    ]);
    expect(out[0].line).toBe(2);
    expect(importRows([["2026-12-05", "Card", "20"]], { date: 0, payee: 1, amount: 2, debit: -1, credit: -1, note: -1 }, "YMD", "a", [], true)[0].amount).toBe(-2000);
  });
});

describe("spending pace", () => {
  it("compares this month so far with the same days of last month", () => {
    const txns = [txn("a", "2026-11-03", -100), txn("a", "2026-11-14", -100), txn("a", "2026-11-20", -500), txn("a", "2026-12-02", -150), txn("a", "2026-12-10", 2000), txn("a", "2026-12-12", -50, { transfer_id: "x" })];
    expect(spendingPace(txns, "2026-12-15")).toEqual({ now: 15000, then: 20000, less: true, line: "25% less than this time last month." });
    expect(spendingPace([...txns, txn("a", "2026-12-15", -150)], "2026-12-15")?.line).toBe("50% more than this time last month.");
    expect(spendingPace([...txns, txn("a", "2026-12-15", -52)], "2026-12-15")?.line).toBe("About the same as this time last month.");
  });
  it("clamps to the end of a short month, and says nothing without a comparison", () => {
    expect(spendingPace([txn("a", "2026-02-28", -100), txn("a", "2026-03-30", -50)], "2026-03-31")?.less).toBe(true);
    expect(spendingPace([txn("a", "2026-12-02", -150)], "2026-12-15")).toBeNull();
    expect(spendingPace([txn("a", "2026-11-02", -15000), txn("a", "2026-12-02", -1)], "2026-12-15")?.line).toBe("99% less than this time last month.");
    expect(spendingPace([txn("a", "2026-11-02", -150)], "2026-12-15")?.line).toBe("Nothing spent yet this month.");
  });
});
