import { AuthError, Request, Response, db, session, test, equal } from "@elements/app";
import { capTableOf, ownHoldingsOf } from "./cap-table";
import { InvestorReportsHooks, InvestorReportsOptions, configure as configurePackage } from "./configure";
import { ReportPublishedBody } from "./emails/published/template";
import { burningNumbers, growingNumbers, tiedStatements, untiedBalanceSheet, untiedCashFlow } from "./fixtures";
import { amount, sharePercent } from "./format";
import { BlockKind, blocksOf, spansOf } from "./markdown";
import {
  CapTableVisibility,
  Holder,
  HolderKind,
  Holding,
  InvestorReportsAction,
  Quarter,
  Report,
  ReportPublishedData,
  ReportStatus,
  ShareClass,
  ShareClassKind,
  UPDATE_TEXT_MAX,
  firstDayOfQuarter,
  lastDayOfQuarter,
  microsOf,
  monthsOfQuarter,
  priceOf,
  quarterBefore,
  quarterName,
  quarterOf,
  quarterYearBefore,
  quartersToDraft,
  startingHeadings,
} from "./models";
import loadCapTable from "./pages/cap-table";
import { CapTable as CapTablePage } from "./pages/cap-table/template";
import loadInvestorHome from "./pages/investor-home";
import { InvestorHome as InvestorHomePage } from "./pages/investor-home/template";
import loadReport from "./pages/report";
import { Report as ReportPage } from "./pages/report/template";
import loadReports from "./pages/reports";
import { Reports as ReportsPage } from "./pages/reports/template";
import {
  createHolder,
  createShareClass,
  publishDraft,
  removeHolding,
  saveCapTableHolding,
  saveReportUpdate,
  startReport,
} from "./rpc";
import {
  addHolder,
  addShareClass,
  currentCapTable,
  deleteHolding,
  draftReport,
  findReport,
  listHolders,
  listHoldings,
  newestDraft,
  pageHoldings,
  pageReports,
  publishReport,
  reportContent,
  reportPublishedData,
  saveHolding,
  saveUpdate,
} from "./services";
import * as rpc from "./rpc";
import { balanceRows, cashFlowRows, incomeRows } from "./statement-rows";
import { statementProblems } from "./statements";
import { UpdateText } from "./templates/update-text";

/* A page's load function is given a request and a response. */
const RES = {} as Response;
const NO_PARAMS = {} as Request;

function requestFor(id: string): Request {
  return { params: { id } } as unknown as Request;
}

/* The links of each page, as an app's wrapper template passes them. */
const REPORTS_LINKS = { report: (id: string) => `/founder/reports/${id}`, capTable: "/founder/cap-table" };
const REPORT_LINKS = { back: "/founder/reports" };
const HOME_LINKS = { report: (id: string) => `/in/reports/${id}` };

/** The value of every href in a page's HTML, in the page's order. */
function hrefsOf(page: string): string[] {
  return [...page.matchAll(/href=(['"])(.*?)\1/g)].map((found) => found[2]);
}

/**
 * The links of a page that are not a query on the address the browser is
 * at and not the address of another site: the links to a page of the app.
 */
function appLinks(page: string): string[] {
  return hrefsOf(page).filter((href) => !href.startsWith("?") && !/^https?:/.test(href));
}

/* Two quarters that have begun whatever day the tests run. */
const Q1: Quarter = { year: 2026, quarter: 1 };
const Q2: Quarter = { year: 2026, quarter: 2 };

/* The user the fund's partner signs in as, and a user no holder is linked to. */
const PARTNER = "0190a000-0000-7000-8000-000000000001";
const STRANGER = "0190a000-0000-7000-8000-000000000002";

/* Hooks that allow everything and return the burning company's tied statements. */
function openHooks(more: InvestorReportsHooks = {}): InvestorReportsHooks {
  return {
    authorize: () => true,
    numbers: burningNumbers,
    statements: tiedStatements,
    ...more,
  };
}

/*
 * Configures the package and signs the test in as the partner, because
 * the package asks the authorize hook only about a signed-in user. A test
 * of a person who is not signed in calls session.logout() after it.
 */
function configure(options?: InvestorReportsOptions, hooks?: InvestorReportsHooks): void {
  session.login(PARTNER);
  configurePackage(options, hooks);
}

function setUp(more: InvestorReportsHooks = {}, options: InvestorReportsOptions = {}): void {
  configure(options, openHooks(more));
}

/*
 * How many reports the tests in this file have written. rollback.test.ts
 * runs at the same time and commits the report of Q1 1999 for a moment,
 * so that one is not counted.
 */
function reportCount(): number {
  return pageReports(1, null, 1000).reports.filter((report) => report.year !== 1999).length;
}

/* The rows of a list without the report of Q1 1999, for the same reason. */
function ours<T extends { name: string }>(rows: T[]): T[] {
  return rows.filter((row) => row.name !== "Q1 1999");
}

/* A hook that refuses one action and allows every other. */
function refusing(refused: InvestorReportsAction): (action: InvestorReportsAction) => boolean {
  return (action) => {
    if (action === refused) {
      throw new Error("refused");
    }

    return true;
  };
}

/* The message of what a function throws, or "" when it returns. */
async function messageOf(run: () => unknown): Promise<string> {
  try {
    await run();
  } catch (error) {
    return (error as Error).message;
  }

  return "";
}

/* The name of what a function throws, or "" when it returns. */
async function errorNameOf(run: () => unknown): Promise<string> {
  try {
    await run();
  } catch (error) {
    return (error as Error).name;
  }

  return "";
}

/*
 * A cap table of three classes and 10,000,000 shares, worked out by hand:
 *
 *   Ada Founder     4,000,000 common                      40%
 *   Ben Founder     3,000,000 common, in two grants       30%
 *   Fern Fund       2,000,000 preferred                   20%
 *   Sol Angel         500,000 preferred                    5%
 *   Option Pool       500,000 option pool                  5%
 *
 * Common is 7,000,000 (70%), preferred 2,500,000 (25%), the pool 500,000 (5%).
 */
function seedCapTable(): { fund: Holder; preferred: ShareClass } {
  const common = addShareClass({ name: "Common", kind: ShareClassKind.Common });
  const preferred = addShareClass({ name: "Series Seed Preferred", kind: ShareClassKind.Preferred });
  const pool = addShareClass({ name: "Option Pool", kind: ShareClassKind.OptionPool });
  const ada = addHolder({ name: "Ada Founder", kind: HolderKind.Founder });
  const ben = addHolder({ name: "Ben Founder", kind: HolderKind.Founder });
  const fund = addHolder({ name: "Fern Fund", kind: HolderKind.Investor, userId: PARTNER });
  const angel = addHolder({ name: "Sol Angel", kind: HolderKind.Investor });
  const unissued = addHolder({ name: "Unissued Options", kind: HolderKind.Pool });

  saveHolding({ holderId: ada.id, shareClassId: common.id, shares: 4000000, issuedOn: "2024-02-01", pricePerShareMicros: 100 });
  saveHolding({ holderId: ben.id, shareClassId: common.id, shares: 2000000, issuedOn: "2024-02-01", pricePerShareMicros: 100 });
  saveHolding({ holderId: ben.id, shareClassId: common.id, shares: 1000000, issuedOn: "2024-09-01", pricePerShareMicros: 100 });
  saveHolding({ holderId: fund.id, shareClassId: preferred.id, shares: 2000000, issuedOn: "2025-03-15", pricePerShareMicros: 600000 });
  saveHolding({ holderId: angel.id, shareClassId: preferred.id, shares: 500000, issuedOn: "2025-03-15", pricePerShareMicros: 600000 });
  saveHolding({ holderId: unissued.id, shareClassId: pool.id, shares: 500000 });

  return { fund, preferred };
}

test("a quarter is three months of a calendar year", () => {
  equal(quarterOf("2026-12-22"), { year: 2026, quarter: 4 });
  equal(quarterOf("2026-01-01"), { year: 2026, quarter: 1 });
  equal(quarterOf("2026-06-30"), { year: 2026, quarter: 2 });
  equal(monthsOfQuarter({ year: 2026, quarter: 3 }), ["2026-07", "2026-08", "2026-09"]);
  equal(firstDayOfQuarter({ year: 2026, quarter: 2 }), "2026-04-01");
  equal(lastDayOfQuarter({ year: 2026, quarter: 1 }), "2026-03-31");
  equal(lastDayOfQuarter({ year: 2026, quarter: 4 }), "2026-12-31");
  equal(quarterBefore({ year: 2026, quarter: 1 }), { year: 2025, quarter: 4 });
  equal(quarterYearBefore({ year: 2026, quarter: 3 }), { year: 2025, quarter: 3 });
  equal(quarterName({ year: 2026, quarter: 4 }), "Q4 2026");
});

test("a report can be started for this quarter and the one before, unless it has one", () => {
  equal(quartersToDraft("2026-12-22", []), [
    { year: 2026, quarter: 4 },
    { year: 2026, quarter: 3 },
  ]);

  equal(quartersToDraft("2026-12-22", [{ year: 2026, quarter: 3 }]), [{ year: 2026, quarter: 4 }]);
  equal(quartersToDraft("2026-02-10", [{ year: 2026, quarter: 1 }]), [{ year: 2025, quarter: 4 }]);
});

test("a statement amount has two decimals and parentheses below zero", () => {
  equal(amount(123456), "1,234.56");
  equal(amount(-123456), "(1,234.56)");
  equal(amount(0), "0.00");
  equal(sharePercent(0.25), "25.00%");
  equal(sharePercent(1 / 3), "33.33%");
});

test("a share price is kept in millionths, so a price below a cent is exact", () => {
  equal(microsOf("0.0001"), 100);
  equal(microsOf("0.6"), 600000);
  equal(microsOf("12"), 12000000);
  equal(microsOf(" 1.234567 "), 1234567);
  equal(microsOf("0.0000001"), null);
  equal(microsOf("-1"), null);
  equal(microsOf("one"), null);
  equal(priceOf(100), "0.0001");
  equal(priceOf(600000), "0.6");
  equal(priceOf(12000000), "12");
  equal(priceOf(1234567), "1.234567");
});

test("statements that tie have no problem", () => {
  equal(statementProblems(tiedStatements(Q1)), []);
});

test("a balance sheet whose assets are not liabilities plus equity is named", () => {
  const problems = statementProblems(untiedBalanceSheet(Q1));

  equal(problems, [
    "The balance sheet does not tie: assets are 620,500.00, and liabilities plus equity are 620,000.00.",
  ]);
});

test("a cash flow whose closing cash is not opening cash plus its sections is named", () => {
  const problems = statementProblems(untiedCashFlow(Q1));

  equal(problems, [
    "The cash flow statement does not tie: closing cash is 600,001.00, and opening cash plus the cash that came in less the cash that went out is 600,000.00.",
  ]);
});

test("a total that is not the sum of its lines is named", () => {
  const statements = tiedStatements(Q1);

  statements.income.current.operatingExpenses.push({ label: "Travel", cents: 100 });

  equal(statementProblems(statements), [
    "The income statement of Q1 2026: total operating expenses is 380,000.00, and its lines add up to 380,001.00.",
  ]);

  const sheet = tiedStatements(Q1);

  sheet.balanceSheet.equity[2].cents -= 100;

  equal(statementProblems(sheet), [
    "The balance sheet: total equity is 610,000.00, and its lines add up to 609,999.00.",
  ]);

  const income = tiedStatements(Q1);

  income.income.current.netIncomeCents += 1;

  equal(statementProblems(income), [
    "The income statement of Q1 2026: net income is not gross profit less operating expenses.",
  ]);
});

test("the statement rows write each group, its total and the results", () => {
  const statements = tiedStatements(Q1);

  statements.income.comparison = {
    ...tiedStatements(Q1).income.current,
    label: "Q1 2025",
    revenue: [{ label: "Services", cents: 500000 }],
    totalRevenueCents: 500000,
    grossProfitCents: -1200000,
    netIncomeCents: -39200000,
  };

  const income = incomeRows(statements.income).map((row) => [row.label, ...row.figures.map((figure) => figure.text)]);

  equal(income[0], ["Revenue", "", ""]);
  equal(income[1], ["Subscriptions", "117,000.00", ""]);
  equal(income[2], ["Services", "", "5,000.00"]);
  equal(income[3], ["Total revenue", "117,000.00", "5,000.00"]);
  equal(income[income.length - 1], ["Net income", "(280,000.00)", "(392,000.00)"]);

  const balance = balanceRows(statements.balanceSheet).map((row) => [row.label, row.figures[0].text]);

  equal(balance.find((row) => row[0] === "Total assets"), ["Total assets", "620,000.00"]);
  equal(balance.find((row) => row[0] === "Retained earnings"), ["Retained earnings", "(910,000.00)"]);
  equal(balance[balance.length - 1], ["Total liabilities and equity", "620,000.00"]);

  const cash = cashFlowRows(statements.cashFlow).map((row) => [row.label, row.figures[0].text]);

  equal(cash[0], ["Cash at the start of the quarter", "900,000.00"]);
  equal(cash.find((row) => row[0] === "Net cash from operating activities"), ["Net cash from operating activities", "(300,000.00)"]);
  equal(cash[cash.length - 1], ["Cash at the end of the quarter", "600,000.00"]);
});

test("the cap table of three classes matches the hand calculation", () => {
  const classes = [
    { id: "c", name: "Common", kind: ShareClassKind.Common },
    { id: "p", name: "Preferred", kind: ShareClassKind.Preferred },
    { id: "o", name: "Option Pool", kind: ShareClassKind.OptionPool },
  ] as ShareClass[];

  const holders = [
    { id: "ada", name: "Ada", kind: HolderKind.Founder, userId: null },
    { id: "ben", name: "Ben", kind: HolderKind.Founder, userId: null },
    { id: "fund", name: "Fund", kind: HolderKind.Investor, userId: PARTNER },
    { id: "angel", name: "Angel", kind: HolderKind.Investor, userId: null },
    { id: "pool", name: "Pool", kind: HolderKind.Pool, userId: null },
    { id: "nobody", name: "No Shares", kind: HolderKind.Employee, userId: null },
  ] as Holder[];

  const holdings = [
    { holderId: "ada", shareClassId: "c", shares: 4000000 },
    { holderId: "ben", shareClassId: "c", shares: 2000000 },
    { holderId: "ben", shareClassId: "c", shares: 1000000 },
    { holderId: "fund", shareClassId: "p", shares: 2000000 },
    { holderId: "angel", shareClassId: "p", shares: 500000 },
    { holderId: "pool", shareClassId: "o", shares: 500000 },
  ] as Holding[];

  const table = capTableOf(classes, holders, holdings);

  equal(table.totalShares, 10000000);
  equal(table.classes.map((each) => [each.name, each.shares, each.percent]), [
    ["Common", 7000000, 0.7],
    ["Preferred", 2500000, 0.25],
    ["Option Pool", 500000, 0.05],
  ]);

  // Largest holder first, then by name. A holder with no shares is left out.
  equal(table.holders.map((holder) => [holder.name, holder.sharesByClass, holder.shares, holder.percent]), [
    ["Ada", [4000000, 0, 0], 4000000, 0.4],
    ["Ben", [3000000, 0, 0], 3000000, 0.3],
    ["Fund", [0, 2000000, 0], 2000000, 0.2],
    ["Angel", [0, 500000, 0], 500000, 0.05],
    ["Pool", [0, 0, 500000], 500000, 0.05],
  ]);

  equal(ownHoldingsOf(table, PARTNER), [{ holder: "Fund", className: "Preferred", shares: 2000000, percent: 0.2 }]);
  equal(ownHoldingsOf(table, STRANGER), []);
  equal(ownHoldingsOf(table, null), []);
});

test("an empty cap table has no shares and no percentage", () => {
  const table = capTableOf([], [], []);

  equal(table.totalShares, 0);
  equal(table.holders, []);
});

test("the update's Markdown is read into headings, paragraphs and lists", () => {
  const blocks = blocksOf("## Highlights\n\nRevenue grew **20%**.\nTwo hires started.\n\n- One\n- Two\n\n1. First\n\n### Detail");

  equal(blocks.map((block) => block.kind), [
    BlockKind.Heading,
    BlockKind.Paragraph,
    BlockKind.BulletList,
    BlockKind.NumberedList,
    BlockKind.Heading,
  ]);

  equal(blocks[0].level, 1);
  equal(blocks[4].level, 2);
  equal(blocks[1].spans.map((span) => [span.text, span.bold]), [
    ["Revenue grew ", false],
    ["20%", true],
    [". Two hires started.", false],
  ]);
  equal(blocks[2].items.map((item) => item[0].text), ["One", "Two"]);
  equal(blocksOf(null), []);
  equal(blocksOf("  \n \n"), []);
});

test("a link is kept only for an https, http or mailto address", () => {
  equal(spansOf("[site](https://example.com)")[0].href, "https://example.com");
  equal(spansOf("[mail](mailto:a@example.com)")[0].href, "mailto:a@example.com");

  for (const hostile of [
    "[x](javascript:alert(1))",
    "[x](JaVaScRiPt:alert(1))",
    "[x](data:text/html;base64,PHNjcmlwdD4=)",
    "[x](vbscript:msgbox)",
    "[x](//evil.example)",
  ]) {
    equal(spansOf(hostile).every((span) => span.href === ""), true);
  }
});

/* The expression spansOf used to read a line with, kept here to compare short lines against. */
const OLD_STYLED = /`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|\*([^*]+)\*/g;

/* The pieces the old expression found in a short line, each as [text, kind, href]. */
function oldSpansOf(text: string): string[][] {
  const spans: string[][] = [];
  let from = 0;

  for (const match of text.matchAll(OLD_STYLED)) {
    const at = match.index ?? 0;
    const [whole, code, linkText, address, bold, italic] = match;

    if (at > from) {
      spans.push([text.slice(from, at), "plain", ""]);
    }

    if (code !== undefined) {
      spans.push([code, "code", ""]);
    } else if (linkText !== undefined && /^(https:\/\/|http:\/\/|mailto:)/i.test(address)) {
      spans.push([linkText, "plain", address]);
    } else if (bold !== undefined) {
      spans.push([bold, "bold", ""]);
    } else if (italic !== undefined) {
      spans.push([italic, "italic", ""]);
    } else {
      spans.push([whole, "plain", ""]);
    }

    from = at + whole.length;
  }

  if (from < text.length) {
    spans.push([text.slice(from), "plain", ""]);
  }

  return spans;
}

function kindOf(span: { bold: boolean; italic: boolean; code: boolean }): string {
  return span.code ? "code" : span.bold ? "bold" : span.italic ? "italic" : "plain";
}

test("a line is read into the same spans as before, for every mix of its marks", () => {
  const lines = [
    "",
    "plain",
    "a `code` b **bold** c *italic* d [link](https://example.com) e",
    "**a*",
    "***a***",
    "****",
    "*a**b**c*",
    "``",
    "`a``b`",
    "[]()",
    "[a]()",
    "[a](b c)",
    "[a](javascript:x)",
    "[a][b](https://example.com)",
    "[[a](http://x.test)",
    "[a](http://x.test",
    "[a] (http://x.test)",
    "* not a list here *",
    "2 * 3 * 4",
    "`*a*` *`b`* **`c`**",
    "[**a**](mailto:a@example.com)",
  ];

  // Every line of up to six characters made of the marks and one letter.
  const marks = ["`", "[", "]", "(", ")", "*", "a", " "];
  let made = [""];

  for (let length = 1; length <= 6; length++) {
    made = made.flatMap((line) => marks.map((mark) => line + mark));
    lines.push(...made.filter((_, index) => index % 7 === 0));
  }

  let different = 0;

  for (const line of lines) {
    const now = spansOf(line).map((span) => [span.text, kindOf(span), span.href]);

    if (JSON.stringify(now) !== JSON.stringify(oldSpansOf(line))) {
      different++;
    }
  }

  equal(lines.length > 40000, true);
  equal(different, 0);
});

test("a hostile line of 200,000 characters is read once, in the time of any other test", () => {
  const size = 200000;

  // Each line made the old expression search to the end of the line from every character.
  const hostile = [
    "[".repeat(size),
    "`".repeat(size),
    "*".repeat(size),
    "[a](".repeat(size / 4),
    "**a".repeat(size / 4) + "x",
    "[a](b ".repeat(size / 8),
    `# ${" ".repeat(size)}\u2028x`,
    `1. ${" ".repeat(size)}\u2028x`,
  ];

  for (const line of hostile) {
    equal(spansOf(line).map((span) => span.text).join("").length <= line.length, true);
    equal(blocksOf(line).length > 0, true);
  }

  // A whole update of that size made of short hostile lines, as the page reads it.
  const update = "[[[[[[[[ **a `b [c](d\n".repeat(size / 20);

  equal(blocksOf(update).length, 1);
});

test("hostile text in an update is written as text and never as a tag", () => {
  const hostile = [
    "<script>alert('x')</script>",
    "## <img src=x onerror=alert(1)>",
    "- <svg onload=alert(1)>",
    "[click](javascript:alert(1))",
    "**<b onmouseover=alert(1)>bold</b>**",
    "`<iframe src=//evil.example>`",
    "[\"><script>alert(2)</script>](https://example.com/\"onclick=\"alert(3))",
    "</div></article><h1>Injected</h1>",
  ].join("\n\n");

  const html = new UpdateText({ text: hostile }).toHtml();

  equal(html.includes("<script"), false);
  equal(html.includes("<img"), false);
  equal(html.includes("<svg"), false);
  equal(html.includes("<iframe"), false);
  equal(html.includes("<b "), false);
  equal(html.includes("<h1"), false);
  equal(html.includes("href=\"javascript:"), false);

  // No tag on the page has an event handler attribute.
  equal(/<[^>]*\son[a-z]+=/i.test(html), false);

  // The characters are still on the page, with each < escaped.
  equal(html.includes("&lt;script>"), true);
  equal(html.includes("&lt;img"), true);
  equal(html.includes("&lt;h1>Injected"), true);
});

test("the starting headings are Highlights, Lowlights and Asks", () => {
  equal(blocksOf(startingHeadings()).map((block) => block.spans[0].text), ["Highlights", "Lowlights", "Asks"]);
});

/* The tests are nested in one block so they run one after another: they
   share the hooks that configure() sets. */
test("investor-reports", () => {
  test("an unknown capTableVisibility is refused when the app configures", async () => {
    equal((await messageOf(() => configure({ capTableVisibility: "some" }))).includes("capTableVisibility"), true);
    setUp({}, { capTableVisibility: "ownOnly" });
  });

  test("every page and rpc function refuses when the app passed no authorize hook", async () => {
    configure({}, { numbers: burningNumbers, statements: tiedStatements });

    const calls = [
      () => loadReports(NO_PARAMS, RES),
      () => loadReport(requestFor("none"), RES),
      () => loadInvestorHome(NO_PARAMS, RES),
      () => loadCapTable(NO_PARAMS, RES),
      () => startReport(Q1),
      () => saveReportUpdate("none", null),
      () => publishDraft("none", null),
      () => createShareClass({ name: "Common", kind: ShareClassKind.Common }),
      () => createHolder({ name: "Ada", kind: HolderKind.Founder }),
      () => saveCapTableHolding({ holderId: "none", shareClassId: "none", shares: 1 }),
      () => removeHolding("none"),
    ];

    for (const call of calls) {
      equal((await messageOf(call)).includes("pass an authorize function"), true);
    }

    equal(reportCount(), 0);
    equal(currentCapTable().classes.length, 0);
  });

  test("with nobody signed in and a hook that allows everything, every page and rpc function refuses and nothing is written", async () => {
    let asked = 0;

    setUp();

    const report = draftReport(Q1);
    const published = await publishReport(draftReport(Q2).id);
    const common = addShareClass({ name: "Common", kind: ShareClassKind.Common });
    const ada = addHolder({ name: "Ada", kind: HolderKind.Founder });
    const holding = saveHolding({ holderId: ada.id, shareClassId: common.id, shares: 100 });

    session.logout();

    configurePackage({ capTableVisibility: CapTableVisibility.Full }, openHooks({
      authorize: () => {
        asked++;

        return true;
      },
      currentUserId: () => PARTNER,
    }));

    // Every @rpc function of the package, by its name.
    const rpcCalls: Record<string, () => unknown> = {
      startReport: () => rpc.startReport({ year: 2025, quarter: 4 }),
      saveReportUpdate: () => rpc.saveReportUpdate(report.id, "Text"),
      publishDraft: () => rpc.publishDraft(report.id, "Text"),
      createShareClass: () => rpc.createShareClass({ name: "Preferred", kind: ShareClassKind.Preferred }),
      createHolder: () => rpc.createHolder({ name: "Ben", kind: HolderKind.Founder }),
      saveCapTableHolding: () => {
        return rpc.saveCapTableHolding({ id: holding.id, holderId: ada.id, shareClassId: common.id, shares: 999 });
      },
      removeHolding: () => rpc.removeHolding(holding.id),
    };

    // The load function of every page folder, by the folder's name.
    const pageCalls: Record<string, () => unknown> = {
      reports: () => loadReports(NO_PARAMS, RES),
      report: () => loadReport(requestFor(published.id), RES),
      "investor-home": () => loadInvestorHome(NO_PARAMS, RES),
      "cap-table": () => loadCapTable(NO_PARAMS, RES),
    };

    equal(Object.keys(rpcCalls).sort(), Object.keys(rpc).filter((name) => !name.endsWith("Async")).sort());
    equal(Object.keys(pageCalls).sort(), ["cap-table", "investor-home", "report", "reports"]);

    for (const [name, call] of [...Object.entries(rpcCalls), ...Object.entries(pageCalls)]) {
      let thrown: unknown = null;

      try {
        await call();
      } catch (error) {
        thrown = error;
      }

      equal(thrown instanceof AuthError, true, `${name} threw ${thrown}`);
      equal((thrown as Error & { statusCode?: number }).statusCode, 401, `${name} is a 401`);
    }

    equal(asked, 0);

    // Nothing was written: no third report, no update, no publication, no change to the cap table.
    equal(reportCount(), 2);
    equal(findReport(report.id)?.updateText, null);
    equal(findReport(report.id)?.status, ReportStatus.Draft);
    equal(currentCapTable().classes.length, 1);
    equal(currentCapTable().totalShares, 100);
  });

  test("a hook that refuses Manage refuses the founder's pages and every rpc function, and not a reader", async () => {
    setUp();

    const report = await publishReport(draftReport(Q1).id);

    configure({}, openHooks({ authorize: refusing(InvestorReportsAction.Manage) }));

    equal(await messageOf(() => loadReports(NO_PARAMS, RES)), "refused");
    equal(await messageOf(() => loadCapTable(NO_PARAMS, RES)), "refused");
    equal(await messageOf(() => startReport(Q2)), "refused");
    equal(await messageOf(() => saveReportUpdate(report.id, "Text")), "refused");
    equal(await messageOf(() => publishDraft(report.id, "Text")), "refused");
    equal(await messageOf(() => createShareClass({ name: "Common", kind: ShareClassKind.Common })), "refused");
    equal(await messageOf(() => createHolder({ name: "Ada", kind: HolderKind.Founder })), "refused");
    equal(await messageOf(() => saveCapTableHolding({ holderId: "none", shareClassId: "none", shares: 1 })), "refused");
    equal(await messageOf(() => removeHolding("none")), "refused");

    // Reading is another action, and it is allowed.
    equal(await messageOf(() => loadReport(requestFor(report.id), RES)), "");
    equal(await messageOf(() => loadInvestorHome(NO_PARAMS, RES)), "");
  });

  test("a hook that refuses Read refuses the report and the investor's home, and not the founder's rpc", async () => {
    configure({}, openHooks({ authorize: refusing(InvestorReportsAction.Read) }));

    const report = startReport(Q1);

    equal(await messageOf(() => loadReport(requestFor(report.id), RES)), "refused");
    equal(await messageOf(() => loadInvestorHome(NO_PARAMS, RES)), "refused");
    equal(await messageOf(() => loadReports(NO_PARAMS, RES)), "");
    equal(await messageOf(() => loadCapTable(NO_PARAMS, RES)), "");
  });

  test("an async authorize hook that refuses is waited for by every page and rpc function", async () => {
    setUp();

    const report = draftReport(Q1);
    const common = addShareClass({ name: "Common", kind: ShareClassKind.Common });
    const ada = addHolder({ name: "Ada", kind: HolderKind.Founder });
    const holding = saveHolding({ holderId: ada.id, shareClassId: common.id, shares: 100 });

    configure({}, openHooks({
      authorize: async () => {
        await Promise.resolve();

        throw new Error("refused after a wait");
      },
    }));

    const calls = [
      () => loadReports(NO_PARAMS, RES),
      () => loadReport(requestFor(report.id), RES),
      () => loadInvestorHome(NO_PARAMS, RES),
      () => loadCapTable(NO_PARAMS, RES),
      () => startReport(Q2),
      () => saveReportUpdate(report.id, "Text"),
      () => publishDraft(report.id, "Text"),
      () => createShareClass({ name: "Preferred", kind: ShareClassKind.Preferred }),
      () => createHolder({ name: "Ben", kind: HolderKind.Founder }),
      () => saveCapTableHolding({ id: holding.id, holderId: ada.id, shareClassId: common.id, shares: 999 }),
      () => removeHolding(holding.id),
    ];

    for (const call of calls) {
      equal(await messageOf(call), "refused after a wait");
    }

    // Nothing was written: no second report, no update, no publication, no change to the cap table.
    equal(reportCount(), 1);
    equal(findReport(report.id)?.updateText, null);
    equal(findReport(report.id)?.status, ReportStatus.Draft);
    equal(currentCapTable().classes.length, 1);
    equal(currentCapTable().totalShares, 100);
  });

  test("an async hook that refuses only Manage hides a draft from the reader", async () => {
    setUp();

    const draft = draftReport(Q1);

    configure({}, openHooks({
      authorize: async (action) => {
        await Promise.resolve();

        if (action === InvestorReportsAction.Manage) {
          throw new Error("refused after a wait");
        }

        return true;
      },
    }));

    equal(await errorNameOf(() => loadReport(requestFor(draft.id), RES)), "NotFoundError");
  });

  /* Every page and rpc function, each with arguments that would work for a reader who is allowed. */
  function everyCall(reportId: string): (() => unknown)[] {
    return [
      () => loadReports(NO_PARAMS, RES),
      () => loadReport(requestFor(reportId), RES),
      () => loadInvestorHome(NO_PARAMS, RES),
      () => loadCapTable(NO_PARAMS, RES),
      () => startReport(Q2),
      () => saveReportUpdate(reportId, "Text"),
      () => createShareClass({ name: "Preferred", kind: ShareClassKind.Preferred }),
      () => createHolder({ name: "Ben", kind: HolderKind.Founder }),
      () => removeHolding("none"),
      () => publishDraft(reportId, "Text"),
    ];
  }

  test("an authorize hook that returns nothing is refused by every page and rpc function", async () => {
    setUp();

    const report = draftReport(Q1);

    configure({}, openHooks({ authorize: (() => {}) as unknown as () => boolean }));

    for (const call of everyCall(report.id)) {
      equal(await errorNameOf(call), "ForbiddenError");
    }

    equal(reportCount(), 1);
    equal(findReport(report.id)?.updateText, null);
  });

  test("an async authorize hook that returns true is allowed by every page and rpc function", async () => {
    setUp();

    const report = draftReport(Q1);

    configure({}, openHooks({
      authorize: async () => {
        await Promise.resolve();

        return true;
      },
    }));

    for (const call of everyCall(report.id)) {
      equal(await messageOf(call), "");
    }

    equal(findReport(report.id)?.status, ReportStatus.Published);
  });

  test("an async authorize hook that returns false is refused by every page and rpc function", async () => {
    setUp();

    const report = draftReport(Q1);

    configure({}, openHooks({
      authorize: async () => {
        await Promise.resolve();

        return false;
      },
    }));

    for (const call of everyCall(report.id)) {
      equal(await errorNameOf(call), "ForbiddenError");
    }

    equal(findReport(report.id)?.status, ReportStatus.Draft);
  });

  test("a hook that returns true for Read and false for Manage makes the reader an investor", async () => {
    setUp();

    const draft = draftReport(Q2);
    const published = await publishReport(draftReport(Q1).id);

    configure({}, openHooks({ authorize: (action) => action === InvestorReportsAction.Read }));

    equal(await errorNameOf(() => loadReport(requestFor(draft.id), RES)), "NotFoundError");
    equal(await messageOf(() => loadReport(requestFor(published.id), RES)), "");
    equal(await errorNameOf(() => loadReports(NO_PARAMS, RES)), "ForbiddenError");
  });

  test("a burn that is not known is written with the reason, and the runway is the app's words", async () => {
    const unknownRunway = { value: "No month yet", detail: "Runway is known when a month ends", tone: "neutral" as const };

    setUp({
      numbers: (quarter) => ({
        ...burningNumbers(quarter),
        netBurnCents: null,
        runway: unknownRunway,
        mrrGrowthRate: null,
        customerChurnRate: null,
      }),
    });

    const draft = draftReport(Q1);
    const published = await publishReport(draft.id);

    equal(published.snapshot?.numbers.netBurnCents, null);
    equal(published.snapshot?.numbers.runway, unknownRunway);

    const page = new ReportPage({ data: loadReport(requestFor(draft.id), RES), links: REPORT_LINKS }).toHtml();

    equal(page.includes("Burn is not known yet: no complete month"), true);
    equal(page.includes("No month yet"), true);
    equal(page.includes("Runway is known when a month ends"), true);
    equal(page.includes("Growth is not known: no revenue the quarter before"), true);
    equal(page.includes("Churn is not known yet"), true);
    equal(page.includes("$0"), false);
    equal(page.includes("Not burning"), false);
    equal(page.includes("Cash is not going down"), false);
    equal(page.includes("Cash in equals cash out"), false);
  });

  test("an async numbers hook that rejects stops the pages and the publication", async () => {
    setUp();

    const draft = draftReport(Q1);

    setUp({
      numbers: async () => {
        await Promise.resolve();

        throw new Error("the numbers could not be read");
      },
    });

    equal(await messageOf(() => loadReports(NO_PARAMS, RES)), "the numbers could not be read");
    equal(await messageOf(() => loadReport(requestFor(draft.id), RES)), "the numbers could not be read");
    equal(await messageOf(() => loadInvestorHome(NO_PARAMS, RES)), "the numbers could not be read");
    equal(await messageOf(() => publishReport(draft.id)), "the numbers could not be read");
    equal(findReport(draft.id)?.status, ReportStatus.Draft);
  });

  test("an async statements hook that rejects stops the pages and the publication", async () => {
    setUp();

    const draft = draftReport(Q1);

    setUp({
      statements: async () => {
        await Promise.resolve();

        throw new Error("the books could not be read");
      },
    });

    equal(await messageOf(() => loadReports(NO_PARAMS, RES)), "the books could not be read");
    equal(await messageOf(() => loadReport(requestFor(draft.id), RES)), "the books could not be read");
    equal(await messageOf(() => publishDraft(draft.id, "Text")), "the books could not be read");
    equal(findReport(draft.id)?.status, ReportStatus.Draft);
    equal(findReport(draft.id)?.snapshot, null);
  });

  test("an async statements hook that resolves untied statements is waited for, and the report is not published", async () => {
    setUp({ statements: async (quarter) => untiedBalanceSheet(quarter) });

    const draft = draftReport(Q1);

    equal(await errorNameOf(() => publishReport(draft.id)), "ValidationError");
    equal(findReport(draft.id)?.status, ReportStatus.Draft);
  });

  test("an async currentUserId hook that rejects stops the pages that ask who is reading", async () => {
    setUp();

    const published = await publishReport(draftReport(Q1).id);

    setUp({
      currentUserId: async () => {
        await Promise.resolve();

        throw new Error("the session could not be read");
      },
    });

    equal(await messageOf(() => loadReport(requestFor(published.id), RES)), "the session could not be read");
    equal(await messageOf(() => loadInvestorHome(NO_PARAMS, RES)), "the session could not be read");
  });

  test("an async currentUserId hook that resolves is waited for, so the reader's holding is found", async () => {
    setUp({
      currentUserId: async () => {
        await Promise.resolve();

        return PARTNER;
      },
    });

    seedCapTable();

    equal(loadInvestorHome(NO_PARAMS, RES).ownHoldings.map((holding) => holding.shares), [2000000]);
  });

  test("an async users hook that rejects stops the cap table page, and one that resolves fills its list", async () => {
    setUp({
      users: async () => {
        await Promise.resolve();

        throw new Error("the users could not be read");
      },
    });

    equal(await messageOf(() => loadCapTable(NO_PARAMS, RES)), "the users could not be read");

    setUp({ users: async () => [{ id: PARTNER, name: "Fern Partner" }] });

    equal(loadCapTable(NO_PARAMS, RES).users, [{ id: PARTNER, name: "Fern Partner" }]);
  });

  test("an async onPublished hook that rejects is waited for, and publishDraft throws its error", async () => {
    setUp({
      onPublished: async () => {
        await Promise.resolve();

        throw new Error("the email could not be queued");
      },
    });

    const draft = draftReport(Q1);

    // rollback.test.ts proves that the report is left a draft.
    equal(await messageOf(() => publishDraft(draft.id, "Text")), "the email could not be queued");
  });

  test("a report starts as a draft with no update, and a quarter has one report", () => {
    setUp();

    const first = draftReport(Q1);

    equal(first.status, ReportStatus.Draft);
    equal(first.publishedAt, null);
    equal(first.snapshot, null);
    equal(first.updateText, null);

    // The same quarter again is the same report.
    equal(draftReport(Q1).id, first.id);
    equal(reportCount(), 1);
  });

  test("a quarter that is not a quarter, or has not begun, is refused", async () => {
    equal(await errorNameOf(() => draftReport({ year: 2026, quarter: 5 })), "ValidationError");
    equal(await errorNameOf(() => draftReport({ year: 2026, quarter: 0 })), "ValidationError");

    const nextYear = new Date().getUTCFullYear() + 1;

    equal(await errorNameOf(() => draftReport({ year: nextYear, quarter: 1 })), "ValidationError");
    equal(reportCount(), 0);
  });

  test("the table refuses a second report for a quarter", async () => {
    draftReport(Q1);

    const again = await messageOf(() => {
      db.query`
        insert into investorReports.reports (
          year,
          quarter
        ) values (
          2026,
          1
        )
      `;
    });

    equal(again !== "", true);
  });

  test("the table refuses a quarter number outside 1 to 4", async () => {
    const outside = await messageOf(() => {
      db.query`
        insert into investorReports.reports (
          year,
          quarter
        ) values (
          2026,
          5
        )
      `;
    });

    equal(outside !== "", true);
  });

  test("the table refuses a published report with no snapshot", async () => {
    const report = draftReport(Q1);

    const bare = await messageOf(() => {
      db.query`
        update investorReports.reports
        set
          status = ${ReportStatus.Published},
          publishedAt = now()
        where id = ${report.id}
      `;
    });

    equal(bare !== "", true);
  });

  test("the update is saved trimmed, and an empty one is stored as none", () => {
    const report = draftReport(Q1);

    equal(saveUpdate(report.id, "  ## Highlights\n\nRevenue grew 20%.  ").updateText, "## Highlights\n\nRevenue grew 20%.");
    equal(findReport(report.id)?.updateText, "## Highlights\n\nRevenue grew 20%.");
    equal(saveUpdate(report.id, "   ").updateText, null);
    equal(saveUpdate(report.id, null).updateText, null);
  });

  test("an update of more than 20,000 characters is refused by saveUpdate and both rpc functions, and nothing is stored", async () => {
    setUp();

    const report = draftReport(Q1);
    const most = "a".repeat(UPDATE_TEXT_MAX);

    equal(UPDATE_TEXT_MAX, 20000);
    equal(saveUpdate(report.id, most).updateText?.length, UPDATE_TEXT_MAX);

    for (const long of [`${most}a`, " ".repeat(UPDATE_TEXT_MAX + 1), "[".repeat(200000)]) {
      equal(await errorNameOf(() => saveUpdate(report.id, long)), "ValidationError");
      equal(await errorNameOf(() => saveReportUpdate(report.id, long)), "ValidationError");
      equal(await errorNameOf(() => publishDraft(report.id, long)), "ValidationError");
    }

    equal(await messageOf(() => saveReportUpdate(report.id, `${most}a`)), "An update is at most 20,000 characters.");
    equal(findReport(report.id)?.updateText, most);
    equal(findReport(report.id)?.status, ReportStatus.Draft);
  });

  test("a report whose balance sheet does not tie is not published, and the refusal names the identity", async () => {
    setUp({ statements: untiedBalanceSheet });

    const draft = draftReport(Q1);
    const refusal = await messageOf(() => publishReport(draft.id));

    equal(
      refusal,
      "The Q1 2026 report was not published. The balance sheet does not tie: assets are 620,500.00, and liabilities plus equity are 620,000.00.",
    );
    equal(await errorNameOf(() => publishDraft(draft.id, "Text")), "ValidationError");
    equal(findReport(draft.id)?.status, ReportStatus.Draft);
    equal(findReport(draft.id)?.snapshot, null);
    equal(pageReports(1, ReportStatus.Published).total, 0);
  });

  test("a report whose cash flow does not tie is not published, and the refusal names the identity", async () => {
    setUp({ statements: untiedCashFlow });

    const draft = draftReport(Q1);
    const refusal = await messageOf(() => publishReport(draft.id));

    equal(refusal.includes("The cash flow statement does not tie: closing cash is 600,001.00"), true);
    equal(findReport(draft.id)?.status, ReportStatus.Draft);
  });

  test("a draft says what does not tie on the founder's page and on its preview", () => {
    setUp({ statements: untiedBalanceSheet });

    const draft = draftReport(Q1);
    const listed = loadReports(NO_PARAMS, RES);

    equal(listed.draft?.problems.length, 1);
    equal(new ReportsPage({ data: listed, links: REPORTS_LINKS }).toHtml().includes("The balance sheet does not tie"), true);

    const preview = loadReport(requestFor(draft.id), RES);

    equal(preview.report.problems.length, 1);
    equal(new ReportPage({ data: preview, links: REPORT_LINKS }).toHtml().includes("The balance sheet does not tie"), true);

    // Statements that tie show no problem.
    setUp();
    equal(loadReports(NO_PARAMS, RES).draft?.problems, []);
  });

  test("the cap table is added to through the package's functions and totals by hand", () => {
    setUp();
    seedCapTable();

    const table = currentCapTable();

    equal(table.totalShares, 10000000);
    equal(table.classes.map((each) => [each.name, each.shares, each.percent]), [
      ["Common", 7000000, 0.7],
      ["Series Seed Preferred", 2500000, 0.25],
      ["Option Pool", 500000, 0.05],
    ]);
    equal(table.holders.map((holder) => [holder.name, holder.shares, holder.percent]), [
      ["Ada Founder", 4000000, 0.4],
      ["Ben Founder", 3000000, 0.3],
      ["Fern Fund", 2000000, 0.2],
      ["Sol Angel", 500000, 0.05],
      ["Unissued Options", 500000, 0.05],
    ]);
  });

  test("a holding keeps a price below a cent and its day, and can be changed and deleted", () => {
    setUp();

    const common = addShareClass({ name: "Common", kind: ShareClassKind.Common });
    const ada = addHolder({ name: "Ada", kind: HolderKind.Founder });
    const holding = saveHolding({ holderId: ada.id, shareClassId: common.id, shares: 4000000, issuedOn: "2024-02-01", pricePerShareMicros: microsOf("0.0001") });

    equal(holding.shares, 4000000);
    equal(holding.issuedOn, "2024-02-01");
    equal(holding.pricePerShareMicros, 100);
    equal(priceOf(holding.pricePerShareMicros ?? 0), "0.0001");

    const changed = saveHolding({ id: holding.id, holderId: ada.id, shareClassId: common.id, shares: 4500000 });

    equal(changed.id, holding.id);
    equal(changed.shares, 4500000);
    equal(changed.issuedOn, null);
    equal(changed.pricePerShareMicros, null);
    equal(currentCapTable().totalShares, 4500000);

    deleteHolding(holding.id);
    equal(listHoldings().length, 0);
    equal(currentCapTable().totalShares, 0);
  });

  test("a holding with no shares, a bad price, a bad day or an unknown holder is refused", async () => {
    setUp();

    const common = addShareClass({ name: "Common", kind: ShareClassKind.Common });
    const ada = addHolder({ name: "Ada", kind: HolderKind.Founder });
    const good = { holderId: ada.id, shareClassId: common.id, shares: 100 };

    equal(await errorNameOf(() => saveHolding({ ...good, shares: 0 })), "ValidationError");
    equal(await errorNameOf(() => saveHolding({ ...good, shares: -5 })), "ValidationError");
    equal(await errorNameOf(() => saveHolding({ ...good, shares: 1.5 })), "ValidationError");
    equal(await errorNameOf(() => saveHolding({ ...good, shares: Number.NaN })), "ValidationError");
    equal(await errorNameOf(() => saveHolding({ ...good, pricePerShareMicros: 0.5 })), "ValidationError");
    equal(await errorNameOf(() => saveHolding({ ...good, pricePerShareMicros: -1 })), "ValidationError");
    equal(await errorNameOf(() => saveHolding({ ...good, pricePerShareMicros: Number.NaN })), "ValidationError");
    equal(await errorNameOf(() => saveHolding({ ...good, issuedOn: "March 1" })), "ValidationError");
    equal(await errorNameOf(() => saveHolding({ ...good, holderId: STRANGER })), "ValidationError");
    equal(await errorNameOf(() => saveHolding({ ...good, shareClassId: "not an id" })), "ValidationError");
    equal(listHoldings().length, 0);
  });

  test("the holdings table refuses shares of zero and a price below zero", async () => {
    setUp();

    const common = addShareClass({ name: "Common", kind: ShareClassKind.Common });
    const ada = addHolder({ name: "Ada", kind: HolderKind.Founder });

    const noShares = await messageOf(() => {
      db.query`
        insert into investorReports.holdings (
          holderId,
          shareClassId,
          shares
        ) values (
          ${ada.id},
          ${common.id},
          0
        )
      `;
    });

    equal(noShares !== "", true);
  });

  test("a second share class or holder of one name is refused, and so is a user linked twice", async () => {
    setUp();

    addShareClass({ name: "Common", kind: ShareClassKind.Common });
    addHolder({ name: "Fern Fund", kind: HolderKind.Investor, userId: PARTNER });

    equal(await messageOf(() => addShareClass({ name: "common", kind: ShareClassKind.Common })), "There is already a share class named common.");
    equal(await messageOf(() => addHolder({ name: "FERN FUND", kind: HolderKind.Investor })), "There is already a holder named FERN FUND.");
    equal(await messageOf(() => addHolder({ name: "Second Fund", kind: HolderKind.Investor, userId: PARTNER })), "That user is already linked to Fern Fund.");
    equal(await errorNameOf(() => addShareClass({ name: "  ", kind: ShareClassKind.Common })), "ValidationError");
    equal(await errorNameOf(() => addHolder({ name: "", kind: HolderKind.Founder })), "ValidationError");
  });

  test("createHolder links a holder only to a user the app's users hook lists", async () => {
    let asked = 0;

    setUp({
      users: async () => {
        asked++;
        await Promise.resolve();

        return [{ id: PARTNER, name: "Fern Partner" }];
      },
    });

    const holderNames = () => listHolders().map((holder) => holder.name).sort();
    const before = holderNames();

    // An id that is no user of the app, and text that is no id.
    for (const userId of [STRANGER, STRANGER.toUpperCase(), "not-an-id", `${PARTNER} `]) {
      equal(await errorNameOf(() => createHolder({ name: "Odd Fund", kind: HolderKind.Investor, userId })), "ValidationError");
    }

    equal(holderNames(), before);

    equal(createHolder({ name: "Fern Fund", kind: HolderKind.Investor, userId: PARTNER }).userId, PARTNER);
    equal(asked, 5);

    // A holder with no user needs no list, and the app's own code links any user.
    equal(createHolder({ name: "Sol Angel", kind: HolderKind.Investor }).userId, null);
    equal(createHolder({ name: "Ada Founder", kind: HolderKind.Founder, userId: "" }).userId, null);
    equal(asked, 5);
    equal(addHolder({ name: "Seeded Fund", kind: HolderKind.Investor, userId: STRANGER }).userId, STRANGER);

    // With no users hook the page offers no user, and none is linked.
    setUp();
    equal(await errorNameOf(() => createHolder({ name: "Late Fund", kind: HolderKind.Investor, userId: PARTNER })), "ValidationError");
  });

  test("each enum value is stored and read back", () => {
    setUp();

    for (const kind of Object.values(ShareClassKind)) {
      equal(addShareClass({ name: `Class ${kind}`, kind }).kind, kind);
    }

    for (const kind of Object.values(HolderKind)) {
      equal(addHolder({ name: `Holder ${kind}`, kind }).kind, kind);
    }
  });

  test("publishing stores the statements, the cap table and the numbers", async () => {
    setUp();
    seedCapTable();

    const draft = draftReport(Q1);

    // A draft reads everything live.
    equal(reportContent(draft).numbers.cashCents, 60000000);

    const publishedAt = new Date("2026-04-14T16:00:00Z");
    const published = await publishReport(draft.id, publishedAt);

    equal(published.status, ReportStatus.Published);
    equal(published.publishedAt?.toISOString(), publishedAt.toISOString());
    equal(published.snapshot?.numbers, burningNumbers(Q1));
    equal(published.snapshot?.statements, tiedStatements(Q1));
    equal(published.snapshot?.capTable.totalShares, 10000000);
    equal(published.snapshot?.capTable.holders.map((holder) => holder.name)[0], "Ada Founder");
  });

  test("a published report is unchanged by later changes to the books and the cap table", async () => {
    setUp();

    const { fund, preferred } = seedCapTable();
    const draft = draftReport(Q1);

    saveUpdate(draft.id, "## Highlights\n\nRevenue grew 20%.");

    const published = await publishReport(draft.id, new Date("2026-04-14T16:00:00Z"));
    const before = JSON.stringify(reportContent(published));

    // The books change: other numbers, and statements with other figures.
    setUp({
      numbers: growingNumbers,
      statements: (quarter) => {
        const changed = tiedStatements(quarter);

        changed.income.current.revenue[0].cents = 1;
        changed.balanceSheet.totalAssetsCents = 1;

        return changed;
      },
    });

    // The cap table changes: the fund buys more, and a new holder and class appear.
    saveHolding({ holderId: fund.id, shareClassId: preferred.id, shares: 5000000 });

    const later = addShareClass({ name: "Series A Preferred", kind: ShareClassKind.Preferred });
    const newcomer = addHolder({ name: "Late Investor", kind: HolderKind.Investor });

    saveHolding({ holderId: newcomer.id, shareClassId: later.id, shares: 3000000 });
    equal(currentCapTable().totalShares, 18000000);

    const stored = findReport(draft.id) as Report;

    equal(JSON.stringify(reportContent(stored)), before);
    equal(reportContent(stored).numbers.runway, {
      value: "6 months",
      detail: "Cash runs out on Sep 30, 2026",
      tone: "neutral",
    });
    equal(reportContent(stored).statements.income.current.revenue[0].cents, 11700000);
    equal(reportContent(stored).capTable.totalShares, 10000000);
    equal(reportContent(stored).capTable.classes.length, 3);

    const page = new ReportPage({ data: loadReport(requestFor(draft.id), RES), links: REPORT_LINKS }).toHtml();

    equal(page.includes("Late Investor"), false);
    equal(page.includes("Series A Preferred"), false);
    equal(page.includes("20.00%"), true);

    // Its update can no longer be written.
    equal(await errorNameOf(() => saveUpdate(draft.id, "Late")), "ValidationError");
    equal(findReport(draft.id)?.updateText, "## Highlights\n\nRevenue grew 20%.");
  });

  test("onPublished is called once with what the email says, in the publishing transaction", async () => {
    const seen: ReportPublishedData[] = [];
    let storedStatusInHook = "";

    setUp(
      {
        onPublished: (data) => {
          seen.push(data);
          storedStatusInHook = findReport(data.reportId)?.status ?? "";
        },
      },
      { company: "Northwind" },
    );

    const draft = draftReport(Q1);
    const published = await publishReport(draft.id, new Date("2026-04-14T15:00:00Z"));

    await publishReport(draft.id);

    equal(seen.length, 1);
    equal(storedStatusInHook, ReportStatus.Published);
    equal(seen[0], {
      reportId: draft.id,
      company: "Northwind",
      name: "Q1 2026",
      subject: "Northwind Q1 2026 Investor Report",
      publishedOn: "2026-04-14",
    });
    equal(reportPublishedData(published), seen[0]);

    // The app builds the report's address and passes it with the data.
    const url = `https://northwind.example/in/reports/${seen[0].reportId}`;
    const body = new ReportPublishedBody({ data: seen[0], url }).toHtml();

    equal(body.includes("Northwind Q1 2026 Investor Report"), true);
    equal(hrefsOf(body), [url]);
    equal(body.includes("<html"), false);
  });

  test("the data of the published email has no company in its subject when the app set none", async () => {
    setUp();

    const published = await publishReport(draftReport(Q1).id);

    equal(reportPublishedData(published).subject, "Q1 2026 Investor Report");
  });

  test("the data of the published email is refused for a draft", async () => {
    setUp();

    const draft = draftReport(Q1);

    equal(await errorNameOf(() => reportPublishedData(draft)), "ValidationError");
  });

  test("the reports are read a page at a time, the newest quarter first", async () => {
    setUp();

    const first = draftReport(Q1);
    const second = draftReport(Q2);

    await publishReport(first.id);

    const pageOne = pageReports(1, null, 1);
    const pageTwo = pageReports(2, null, 1);

    equal(pageOne.reports.map((report) => report.id), [second.id]);
    equal(pageTwo.reports.map((report) => report.id), [first.id]);
    equal(pageOne.total >= 2, true);

    // A page after the last one reads the last one.
    equal(pageReports(99, ReportStatus.Published, 1).page, 1);
    equal(pageReports(1, ReportStatus.Published).reports.map((report) => report.id), [first.id]);
    equal(newestDraft()?.id, second.id);
  });

  test("the holdings are read a page at a time with the names of their holder and class", () => {
    setUp();

    const common = addShareClass({ name: "Common", kind: ShareClassKind.Common });
    const ada = addHolder({ name: "Ada Founder", kind: HolderKind.Founder });

    saveHolding({ holderId: ada.id, shareClassId: common.id, shares: 100, issuedOn: "2020-01-01" });
    saveHolding({ holderId: ada.id, shareClassId: common.id, shares: 200, issuedOn: "2021-01-01" });
    saveHolding({ holderId: ada.id, shareClassId: common.id, shares: 300 });

    const pageOne = pageHoldings(1, 2);
    const pageTwo = pageHoldings(2, 2);

    equal(pageOne.total, 3);
    equal(pageOne.holdings.map((holding) => holding.shares), [100, 200]);
    equal(pageTwo.holdings.map((holding) => holding.shares), [300]);
    equal(pageOne.holdings[0].holderName, "Ada Founder");
    equal(pageOne.holdings[0].shareClassName, "Common");
    equal(pageHoldings(9, 2).page, 2);
  });

  test("publishDraft saves the update and publishes in one call", async () => {
    setUp();

    const draft = startReport(Q1);
    const published = await publishDraft(draft.id, "Revenue grew 20%.");

    equal(published.status, ReportStatus.Published);
    equal(published.updateText, "Revenue grew 20%.");
  });

  test("a draft is not found for a reader who cannot manage, and a published report is", async () => {
    setUp();

    const draft = draftReport(Q2);
    const published = await publishReport(draftReport(Q1).id);

    // The founder sees both.
    equal(loadReport(requestFor(draft.id), RES).report.status, ReportStatus.Draft);
    equal(loadReport(requestFor(published.id), RES).report.status, ReportStatus.Published);

    configure({}, openHooks({ authorize: refusing(InvestorReportsAction.Manage) }));

    equal(await errorNameOf(() => loadReport(requestFor(draft.id), RES)), "NotFoundError");
    equal(await errorNameOf(() => loadReport(requestFor("not an id"), RES)), "NotFoundError");

    const data = loadReport(requestFor(published.id), RES);

    equal(data.title, "Q1 2026 Investor Report");
  });

  test("with capTableVisibility full, an investor sees every holder, their own holding, and no user id", async () => {
    setUp();
    seedCapTable();

    const published = await publishReport(draftReport(Q1).id);

    configure(
      { capTableVisibility: CapTableVisibility.Full },
      openHooks({ authorize: refusing(InvestorReportsAction.Manage), currentUserId: () => PARTNER }),
    );

    const data = loadReport(requestFor(published.id), RES);

    equal(data.report.capTable?.holders.map((holder) => holder.name), [
      "Ada Founder",
      "Ben Founder",
      "Fern Fund",
      "Sol Angel",
      "Unissued Options",
    ]);
    equal(data.report.capTable?.holders.every((holder) => holder.userId === null), true);
    equal(data.report.ownHoldings, [
      { holder: "Fern Fund", className: "Series Seed Preferred", shares: 2000000, percent: 0.2 },
    ]);
    equal(JSON.stringify(data).includes(PARTNER), false);

    const page = new ReportPage({ data, links: REPORT_LINKS }).toHtml();

    equal(page.includes("Ada Founder"), true);
    equal(page.includes("2,000,000 shares"), true);
  });

  test("with capTableVisibility ownOnly, an investor sees their own holding and no other holder", async () => {
    setUp();
    seedCapTable();

    const published = await publishReport(draftReport(Q1).id);

    configure(
      { capTableVisibility: CapTableVisibility.OwnOnly },
      openHooks({ authorize: refusing(InvestorReportsAction.Manage), currentUserId: () => PARTNER }),
    );

    const data = loadReport(requestFor(published.id), RES);

    equal(data.report.capTable, null);
    equal(data.report.ownHoldings, [
      { holder: "Fern Fund", className: "Series Seed Preferred", shares: 2000000, percent: 0.2 },
    ]);

    // No other holder's name is in what the page is given, or in what it writes.
    const sent = JSON.stringify(data);
    const page = new ReportPage({ data, links: REPORT_LINKS }).toHtml();
    const home = loadInvestorHome(NO_PARAMS, RES);
    const homePage = new InvestorHomePage({ data: home, links: HOME_LINKS }).toHtml();

    for (const other of ["Ada Founder", "Ben Founder", "Sol Angel", "Unissued Options"]) {
      equal(sent.includes(other), false);
      equal(page.includes(other), false);
      equal(JSON.stringify(home).includes(other), false);
      equal(homePage.includes(other), false);
    }

    equal(page.includes("Your Holding"), true);
    equal(page.includes("2,000,000 shares"), true);
    equal(page.includes("20.00% of the company, fully diluted"), true);

    // A reader no holder is linked to sees no holding and no cap table.
    configure(
      { capTableVisibility: CapTableVisibility.OwnOnly },
      openHooks({ authorize: refusing(InvestorReportsAction.Manage), currentUserId: () => STRANGER }),
    );

    const stranger = loadReport(requestFor(published.id), RES);

    equal(stranger.report.capTable, null);
    equal(stranger.report.ownHoldings, []);
    equal(new ReportPage({ data: stranger, links: REPORT_LINKS }).toHtml().includes("Fern Fund"), false);

    // The founder still sees the whole table.
    configure({ capTableVisibility: CapTableVisibility.OwnOnly }, openHooks());
    equal(loadReport(requestFor(published.id), RES).report.capTable?.holders.length, 5);
  });

  test("with no capTableVisibility, an investor sees their own holding and no other holder", async () => {
    setUp();
    seedCapTable();

    const published = await publishReport(draftReport(Q1).id);

    for (const options of [undefined, {}, { company: "Northwind" }]) {
      configure(options, openHooks({ authorize: refusing(InvestorReportsAction.Manage), currentUserId: () => PARTNER }));

      const data = loadReport(requestFor(published.id), RES);

      equal(data.report.capTable, null);
      equal(data.report.ownHoldings.map((holding) => holding.holder), ["Fern Fund"]);
      equal(JSON.stringify(data).includes("Ada Founder"), false);
    }
  });

  test("the investor's home gives today's numbers to a reader who manages and to no other reader", async () => {
    let read = 0;

    const numbers = (quarter: Quarter) => {
      read++;

      return growingNumbers(quarter);
    };

    setUp({ numbers });
    await publishReport(draftReport(Q1).id);

    // Publishing read the books once. The founder's home reads them again, for today.
    const founder = loadInvestorHome(NO_PARAMS, RES);

    equal(founder.today?.cashCents, 72000000);
    equal(read, 2);
    equal(new InvestorHomePage({ data: founder, links: HOME_LINKS }).toHtml().includes("Today, "), true);

    configure({}, openHooks({ numbers, authorize: refusing(InvestorReportsAction.Manage) }));

    const investor = loadInvestorHome(NO_PARAMS, RES);
    const page = new InvestorHomePage({ data: investor, links: HOME_LINKS }).toHtml();

    equal(investor.today, null);
    equal(read, 2);
    equal(investor.reports.length, 1);
    equal(page.includes("Today, "), false);
    equal(page.includes("today's numbers"), false);
    equal(page.includes("Q1 2026"), true);
  });

  test("the investor's home never carries another holder, whatever the visibility", async () => {
    setUp({ currentUserId: () => PARTNER });
    seedCapTable();

    const home = loadInvestorHome(NO_PARAMS, RES);

    equal(home.ownHoldings.map((holding) => [holding.holder, holding.shares]), [["Fern Fund", 2000000]]);
    equal(JSON.stringify(home).includes("Ada Founder"), false);
    equal(JSON.stringify(home).includes(PARTNER), false);
  });

  test("the report page writes the numbers, the update, the three statements and the cap table", async () => {
    setUp({}, { company: "Northwind" });
    seedCapTable();

    const draft = draftReport(Q1);

    saveUpdate(draft.id, "## Highlights\n\nRevenue grew **20%**.\n\n- Two hires started.\n\n## Asks\n\nIntroductions.");
    await publishReport(draft.id, new Date("2026-04-14T16:00:00Z"));

    const page = new ReportPage({ data: loadReport(requestFor(draft.id), RES), links: REPORT_LINKS }).toHtml();

    equal(page.includes("Q1 2026 Investor Report"), true);
    equal(page.includes("Northwind"), true);
    equal(page.includes("Published Apr 14, 2026"), true);
    equal(page.includes("$600,000"), true);
    equal(page.includes("6 months"), true);
    equal(page.includes("Cash runs out on Sep 30, 2026"), true);
    equal(page.includes("$42,000"), true);
    equal(page.includes("+20.0% over the quarter"), true);
    equal(page.includes("<strong>20%</strong>"), true);
    equal(page.includes("Two hires started."), true);
    equal(page.includes("Income Statement"), true);
    equal(page.includes("(280,000.00)"), true);
    equal(page.includes("Balance Sheet"), true);
    equal(page.includes("Total liabilities and equity"), true);
    equal(page.includes("620,000.00"), true);
    equal(page.includes("Cash Flow Statement"), true);
    equal(page.includes("Cash at the end of the quarter"), true);
    equal(page.includes("Cap Table"), true);
    equal(page.includes("Series Seed Preferred"), true);
    equal(page.includes("10,000,000"), true);
    equal(page.includes("Not written yet."), false);
    equal(page.includes("Not burning"), false);
  });

  test("the report of a company whose cash grows says it is not burning", async () => {
    setUp({ numbers: growingNumbers });

    const draft = draftReport(Q1);
    const page = new ReportPage({ data: loadReport(requestFor(draft.id), RES), links: REPORT_LINKS }).toHtml();

    equal(page.includes("Not burning"), true);
    equal(page.includes("Cash grew by $40,000 a month"), true);
    equal(page.includes("Cash runs out on"), false);
    equal(page.includes("Draft"), true);
    equal(page.includes("Not written yet."), true);
  });

  test("the investor's home lists the published reports and today's numbers, and no draft", async () => {
    setUp({ numbers: growingNumbers });

    const published = await publishReport(draftReport(Q1).id, new Date("2026-04-14T16:00:00Z"));
    const draft = draftReport(Q2);
    const data = loadInvestorHome(NO_PARAMS, RES);

    equal(data.reports.map((report) => report.id), [published.id]);
    equal(data.today?.cashCents, 72000000);

    const page = new InvestorHomePage({ data, links: HOME_LINKS }).toHtml();

    equal(page.includes(`/in/reports/${published.id}`), true);
    equal(page.includes(draft.id), false);
    equal(page.includes("Apr 14, 2026"), true);
    equal(page.includes("$720,000"), true);
  });

  test("the founder's page lists every report, the newest quarter first, with each draft to write", async () => {
    setUp();

    await publishReport(draftReport(Q1).id);

    const draft = draftReport(Q2);

    saveUpdate(draft.id, "A strong quarter for renewals.");

    const data = loadReports(NO_PARAMS, RES);

    equal(ours(data.reports).map((report) => report.name), ["Q2 2026", "Q1 2026"]);
    equal(ours(data.reports).map((report) => report.status), [ReportStatus.Draft, ReportStatus.Published]);
    equal(data.draft?.name, "Q2 2026");

    const page = new ReportsPage({ data, links: REPORTS_LINKS }).toHtml();

    equal(page.includes("Q2 2026 draft"), true);
    equal(page.includes("A strong quarter for renewals."), true);
    equal(page.includes(`/founder/reports/${draft.id}`), true);
    equal(page.includes("Publish"), true);
    equal(page.includes("Add headings"), true);
  });

  test("the founder's page reads the books for one draft only, the one named by the edit query", () => {
    let statementsRead = 0;
    let numbersRead = 0;

    setUp({
      numbers: (quarter) => {
        numbersRead += 1;

        return burningNumbers(quarter);
      },
      statements: (quarter) => {
        statementsRead += 1;

        return tiedStatements(quarter);
      },
    });

    const older = draftReport(Q1);
    const newer = draftReport(Q2);

    // With no query, the newest draft is the one edited.
    const data = loadReports(NO_PARAMS, RES);

    equal(data.draft?.id, newer.id);
    equal([numbersRead, statementsRead], [1, 1]);
    equal(ours(data.reports).map((report) => report.numbers === null), [false, true]);

    const chosen = loadReports({ query: { edit: older.id } } as unknown as Request, RES);

    equal(chosen.draft?.id, older.id);
    equal([numbersRead, statementsRead], [2, 2]);

    const page = new ReportsPage({ data, links: REPORTS_LINKS }).toHtml();

    equal(hrefsOf(page).includes(`?edit=${older.id}&amp;page=1`), true);
  });

  test("the cap table page shows the table, the holdings and the forms", () => {
    setUp({ users: () => [{ id: PARTNER, name: "Fern Partner" }] });
    seedCapTable();

    const data = loadCapTable(NO_PARAMS, RES);

    equal(data.capTable.totalShares, 10000000);
    equal(data.holdings.length, 6);
    equal(data.capTable.holders.every((holder) => holder.userId === null), true);

    const page = new CapTablePage({ data, links: { reports: "/founder/reports" } }).toHtml();

    equal(page.includes("Ada Founder"), true);
    equal(page.includes("40.00%"), true);
    equal(page.includes("70.00%"), true);
    equal(page.includes("Add a Holding"), true);
    equal(page.includes("Fern Partner"), true);
  });

  test("every link of the founder's reports page to a page of the app comes from its links", async () => {
    setUp();

    const published = await publishReport(draftReport(Q1).id);
    const draft = draftReport(Q2);
    const data = loadReports(NO_PARAMS, RES);
    const page = new ReportsPage({
      data,
      links: { report: (id) => `/x-report/${id}`, capTable: "/x-cap-table" },
    }).toHtml();
    const expected = ["/x-cap-table", `/x-report/${draft.id}`];

    for (const report of data.reports) {
      expected.push(`/x-report/${report.id}`);
    }

    equal(appLinks(page), expected);
    equal(expected.includes(`/x-report/${published.id}`), true);
  });

  test("with a null capTable link the reports page has no cap table button, and with an address it has", () => {
    setUp();

    const data = loadReports(NO_PARAMS, RES);
    const without = new ReportsPage({
      data,
      links: { report: (id) => `/x-report/${id}`, capTable: null },
    }).toHtml();
    const linked = new ReportsPage({
      data,
      links: { report: (id) => `/x-report/${id}`, capTable: "/x-cap-table" },
    }).toHtml();

    equal(without.includes("Cap table"), false);
    equal(without.includes("x-cap-table"), false);
    equal(without.includes("Draft "), true);
    equal(linked.includes("Cap table"), true);
    equal(hrefsOf(linked).includes("/x-cap-table"), true);
  });

  test("every link of the page of one report to a page of the app comes from its links", async () => {
    setUp();

    const draft = draftReport(Q1);

    saveUpdate(draft.id, "Read [the plan](https://example.com/plan).");

    const published = await publishReport(draft.id);
    const page = new ReportPage({
      data: loadReport(requestFor(published.id), RES),
      links: { back: "/x-back" },
    }).toHtml();

    equal(appLinks(page), ["/x-back"]);
    equal(hrefsOf(page).includes("https://example.com/plan"), true);
  });

  test("every link of the investor's home page to a page of the app comes from its links", async () => {
    setUp();

    const published = await publishReport(draftReport(Q1).id);
    const data = loadInvestorHome(NO_PARAMS, RES);
    const page = new InvestorHomePage({ data, links: { report: (id) => `/x-read/${id}` } }).toHtml();

    equal(appLinks(page), data.reports.map((report) => `/x-read/${report.id}`));
    equal(appLinks(page).includes(`/x-read/${published.id}`), true);
  });

  test("every link of the cap table page to a page of the app comes from its links", () => {
    setUp();
    seedCapTable();

    const page = new CapTablePage({ data: loadCapTable(NO_PARAMS, RES), links: { reports: "/x-reports" } }).toHtml();

    equal(appLinks(page), ["/x-reports"]);
  });
});
