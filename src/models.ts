/** What a person can do with the investor reports. The app's authorize hook is given one. */
export enum InvestorReportsAction {
  /** Draft a report, write its update and publish it, keep the cap table, and see today's numbers. The founder's side. */
  Manage,

  /** Read every published report and the reader's own holding. An investor, and the founder. */
  Read,
}

/**
 * The states of a report. The values are the ones the check constraint
 * reportsStatusCheck allows in investorReports.reports.status, and a test
 * compares the two lists.
 */
export enum ReportStatus {
  /** The founder is writing it. Its statements and cap table are read live and no investor sees it. */
  Draft = "draft",

  /** Investors read it, and it no longer changes. */
  Published = "published",
}

/**
 * The kinds of share class. The values are the ones the check constraint
 * shareClassesKindCheck allows in investorReports.shareClasses.kind, and a
 * test compares the two lists.
 */
export enum ShareClassKind {
  /** Ordinary shares, such as the founders hold. */
  Common = "common",

  /** Shares sold to investors in a round. */
  Preferred = "preferred",

  /** Shares set aside for employee options. */
  OptionPool = "optionPool",
}

/**
 * The kinds of holder. The values are the ones the check constraint
 * holdersKindCheck allows in investorReports.holders.kind, and a test
 * compares the two lists.
 */
export enum HolderKind {
  Founder = "founder",
  Investor = "investor",
  Employee = "employee",

  /** The option pool itself, which holds the shares no person has been granted. */
  Pool = "pool",
}

/** How much of the cap table a reader who is not the founder sees. The capTableVisibility option. */
export enum CapTableVisibility {
  /** Every holder by name. */
  Full = "full",

  /** Only the reader's own holding. No other holder's name or shares. */
  OwnOnly = "ownOnly",
}

/** A calendar day in UTC, written "2026-12-22". */
export type Day = string;

/** A calendar month in UTC, written "2026-12". */
export type Month = string;

/** A quarter of a calendar year: quarter is 1 to 4. */
export interface Quarter {
  year: number;
  quarter: number;
}

/** Whether a runway is good news, bad news or neither. The values are the tones of a StatCard. */
export type RunwayTone = "good" | "bad" | "neutral";

/**
 * How long the cash lasts, in the words the app gives. The report draws
 * the three values as they are and writes no sentence about a runway
 * itself, so the report and the app's own runway page say the same thing.
 * A runway that is not known has words that say so, such as "No month
 * yet", and is never written as zero months.
 */
export interface ReportRunway {
  /** The runway as a card's number: "14.2 months" or "Not burning". */
  value: string;

  /** The sentence under the number, such as "Cash runs out on Feb 22, 2028". */
  detail: string;

  /** How the card is drawn: bad for a short runway, good for cash that is not going down. */
  tone: RunwayTone;
}

/**
 * The headline numbers of a report, as the app's `numbers` hook returns
 * them for a quarter. The numbers are those at the end of asOf: the last
 * day of the quarter, or today for the quarter that is running.
 */
export interface ReportNumbers {
  asOf: Day;
  currency: string;

  /** Cash at the end of asOf. */
  cashCents: number;

  /**
   * The average net burn of a month, cash out less cash in, over the last
   * three complete months at asOf. Below zero, cash grew by that much a
   * month. Null when it is not known, such as before the first complete
   * month. An unknown burn is never written as 0.
   */
  netBurnCents: number | null;

  /** How long the cash lasts, in the app's words. */
  runway: ReportRunway;

  /** Monthly recurring revenue at the end of asOf. */
  mrrCents: number;

  /**
   * How much monthly recurring revenue grew over the quarter, as a fraction
   * of what it was at the end of the quarter before: 0.12 is 12%. Null when
   * it was zero then.
   */
  mrrGrowthRate: number | null;

  /** Customers paying at the end of asOf. */
  payingCustomers: number;

  /**
   * The average share of paying customers lost in a month of the quarter:
   * 0.02 is 2%. Null when no month of the quarter can be measured.
   */
  customerChurnRate: number | null;
}

/** One line of a statement: a caption and its amount in whole cents. */
export interface StatementLine {
  label: string;
  cents: number;
}

/** The income statement of one period. Costs are positive amounts. */
export interface IncomePeriod {
  /** The heading of the period's column: "Q3 2026". */
  label: string;
  from: Day;
  to: Day;
  revenue: StatementLine[];
  totalRevenueCents: number;
  costOfSales: StatementLine[];
  totalCostOfSalesCents: number;

  /** Total revenue less total cost of sales. */
  grossProfitCents: number;
  operatingExpenses: StatementLine[];
  totalOperatingExpensesCents: number;

  /** Gross profit less total operating expenses. */
  netIncomeCents: number;
}

/**
 * The income statement of the quarter, and of the period it is compared
 * with: the same quarter a year earlier, or the quarter before when the
 * books do not go back a year. comparison is null when the books cover
 * neither.
 */
export interface IncomeStatement {
  current: IncomePeriod;
  comparison: IncomePeriod | null;
}

/** What the company has and who has a claim on it, at the end of asOf. */
export interface BalanceSheet {
  asOf: Day;
  assets: StatementLine[];
  totalAssetsCents: number;
  liabilities: StatementLine[];
  totalLiabilitiesCents: number;
  equity: StatementLine[];
  totalEquityCents: number;
}

/** One part of a cash flow statement, such as operating activities, with its lines and their sum. */
export interface CashFlowSection {
  label: string;
  lines: StatementLine[];

  /** The sum of the lines. Cash that left is below zero. */
  totalCents: number;
}

/**
 * Why cash changed over the quarter. The sections are whatever the books
 * can state: operating, investing and financing activities, or cash in
 * and cash out.
 */
export interface CashFlowStatement {
  from: Day;
  to: Day;

  /** Cash held when the period began. */
  openingCashCents: number;
  sections: CashFlowSection[];

  /** The sum of the sections' totals. */
  netChangeCents: number;

  /** Cash held when the period ended. */
  closingCashCents: number;
}

/** The three financial statements of a quarter, as the app's `statements` hook returns them. */
export interface FinancialStatements {
  currency: string;
  income: IncomeStatement;
  balanceSheet: BalanceSheet;
  cashFlow: CashFlowStatement;
}

/** A share class as it is stored. */
export interface ShareClass {
  id: string;
  createdAt: Date;
  updatedAt: Date;
  name: string;
  kind: ShareClassKind;

  /** The order of the classes on the cap table, the lowest first. */
  position: number;
}

/** A holder as it is stored. */
export interface Holder {
  id: string;
  createdAt: Date;
  updatedAt: Date;
  name: string;
  kind: HolderKind;

  /** The id of the app's user who signs in as this holder, or null. */
  userId: string | null;
}

/** One issue of shares to a holder, as it is stored. */
export interface Holding {
  id: string;
  createdAt: Date;
  updatedAt: Date;
  holderId: string;
  shareClassId: string;
  shares: number;

  /** The day the shares were issued, or null. */
  issuedOn: Day | null;

  /**
   * What one share cost, in millionths of one unit of the currency, or
   * null: 100 is $0.0001 and 600000 is $0.60. priceOf() writes it as a
   * decimal and microsOf() reads a decimal.
   */
  pricePerShareMicros: number | null;
}

/** How many millionths one unit of the currency is. */
const MICROS = 1000000;

/** A price with up to twelve digits before the point and up to six after. */
const PRICE = /^\d{1,12}(\.\d{1,6})?$/;

/**
 * A typed price such as "0.0001" in millionths of one unit of the
 * currency: 100. Null for text that is not a price with at most six
 * decimal places. The digits are read as text, so no rounding happens.
 */
export function microsOf(price: string): number | null {
  const text = price.trim();

  if (!PRICE.test(text)) {
    return null;
  }

  const [whole, decimals = ""] = text.split(".");

  return Number(whole) * MICROS + Number(decimals.padEnd(6, "0"));
}

/** A price in millionths as a decimal with no zeros at its end: 100 is "0.0001" and 600000 is "0.6". */
export function priceOf(micros: number): string {
  const whole = Math.floor(micros / MICROS);
  const decimals = String(micros % MICROS).padStart(6, "0").replace(/0+$/, "");

  return decimals === "" ? String(whole) : `${whole}.${decimals}`;
}

/** A share class to add. */
export interface NewShareClass {
  name: string;
  kind: ShareClassKind;
}

/** A holder to add. */
export interface NewHolder {
  name: string;
  kind: HolderKind;
  userId?: string | null;
}

/** A holding to add, or with an id the holding to change. */
export interface SavedHolding {
  id?: string;
  holderId: string;
  shareClassId: string;
  shares: number;
  issuedOn?: Day | null;
  pricePerShareMicros?: number | null;
}

/** A user of the app who can be linked to a holder, as the app's `users` hook returns it. */
export interface HolderUser {
  id: string;
  name: string;
}

/** One class of the cap table with the shares issued in it. */
export interface CapTableClass {
  id: string;
  name: string;
  kind: ShareClassKind;
  shares: number;

  /** The class's share of every share, fully diluted, as a fraction: 0.25 is 25%. */
  percent: number;
}

/** One holder of the cap table with the shares they hold. */
export interface CapTableHolder {
  id: string;
  name: string;
  kind: HolderKind;

  /** The app's user who signs in as this holder, or null. A page never sends it to a browser. */
  userId: string | null;

  /** The holder's shares in each class, in the order of CapTable.classes. 0 for a class they hold none of. */
  sharesByClass: number[];
  shares: number;

  /** The holder's share of every share, fully diluted, as a fraction. */
  percent: number;
}

/**
 * The cap table: shares by holder and by class. Fully diluted means every
 * share of every class counts, the option pool's included. The
 * percentages are computed from the holdings and are never stored.
 */
export interface CapTable {
  classes: CapTableClass[];
  holders: CapTableHolder[];
  totalShares: number;
}

/** What one holder holds in one class, for the reader who is that holder. */
export interface OwnHolding {
  holder: string;
  className: string;
  shares: number;

  /** These shares as a fraction of every share, fully diluted. */
  percent: number;
}

/** The version of the form a snapshot is stored in. It goes up when ReportSnapshot changes. */
export const SNAPSHOT_VERSION = 2;

/** What a published report stores: the report as of publication. */
export interface ReportSnapshot {
  /** The version of this form: SNAPSHOT_VERSION when the report was published. */
  version: number;
  numbers: ReportNumbers;
  statements: FinancialStatements;
  capTable: CapTable;
}

/** A report as it is stored. */
export interface Report {
  id: string;
  createdAt: Date;
  updatedAt: Date;
  year: number;
  quarter: number;
  status: ReportStatus;

  /** When it was published. Null for a draft. */
  publishedAt: Date | null;

  /** The update the founder wrote, as Markdown. Null when it is not written. */
  updateText: string | null;

  /** The report as of publication. Null for a draft. */
  snapshot: ReportSnapshot | null;
}

/**
 * What the email about a published report says. The `onPublished` hook is
 * given it, the app passes it to its own `@email` template, and
 * `<ReportPublishedBody>` draws it. reportPublishedData() returns it for a
 * published report.
 */
export interface ReportPublishedData {
  reportId: string;

  /** The company option. "" when the app set none. */
  company: string;

  /** The quarter in words: "Q3 2026". */
  name: string;

  /** The subject of the email, which `<ReportPublishedBody>` also draws as its heading. */
  subject: string;

  /** The UTC day the report was published. */
  publishedOn: Day;
}

/** One page of reports. total is the count of the reports on every page together. */
export interface ReportsPage {
  reports: Report[];
  total: number;

  /** The page that was read, counted from 1. */
  page: number;
  pageSize: number;
}

/** A holding with the names of its holder and its share class, as the cap table page lists it. */
export interface HoldingRow extends Holding {
  holderName: string;
  shareClassName: string;
}

/** One page of holdings. total is the count of the holdings on every page together. */
export interface HoldingsPage {
  holdings: HoldingRow[];
  total: number;

  /** The page that was read, counted from 1. */
  page: number;
  pageSize: number;
}

/**
 * The link to one page of a list: a query such as `?page=2`. It names no
 * path, so the browser keeps the address of the page it is on. edit is the
 * id of the draft being edited on the founder's reports page, which the
 * link keeps, or "" for none.
 */
export function pageQuery(page: number, edit: string = ""): string {
  const query = new URLSearchParams();

  if (edit !== "") {
    query.set("edit", edit);
  }

  query.set("page", String(page));

  return `?${query.toString()}`;
}

/** The most characters the written update of a report holds. */
export const UPDATE_TEXT_MAX = 20000;

/** The headings the editor offers to start an update with. */
export const UPDATE_HEADINGS: string[] = ["Highlights", "Lowlights", "Asks"];

/** The Markdown of the starting headings, each with an empty line to write under. */
export function startingHeadings(): string {
  return UPDATE_HEADINGS.map((heading) => `## ${heading}\n\n`).join("");
}

/** The quarter of a day: the fourth quarter of 2026 for "2026-12-22". */
export function quarterOf(day: Day): Quarter {
  const month = Number(day.slice(5, 7));

  return { year: Number(day.slice(0, 4)), quarter: Math.ceil(month / 3) };
}

/** The quarter before a quarter. */
export function quarterBefore(quarter: Quarter): Quarter {
  if (quarter.quarter === 1) {
    return { year: quarter.year - 1, quarter: 4 };
  }

  return { year: quarter.year, quarter: quarter.quarter - 1 };
}

/** The same quarter of the year before. */
export function quarterYearBefore(quarter: Quarter): Quarter {
  return { year: quarter.year - 1, quarter: quarter.quarter };
}

/** The three months of a quarter, the oldest first: "2026-10", "2026-11", "2026-12". */
export function monthsOfQuarter(quarter: Quarter): Month[] {
  const first = (quarter.quarter - 1) * 3 + 1;

  return [first, first + 1, first + 2].map((month) => `${quarter.year}-${String(month).padStart(2, "0")}`);
}

/** The first day of a quarter. */
export function firstDayOfQuarter(quarter: Quarter): Day {
  return `${monthsOfQuarter(quarter)[0]}-01`;
}

/** The last day of a quarter. */
export function lastDayOfQuarter(quarter: Quarter): Day {
  const last = monthsOfQuarter(quarter)[2];
  const [year, month] = last.split("-").map(Number);

  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

/** A quarter in words: "Q4 2026". */
export function quarterName(quarter: Quarter): string {
  return `Q${quarter.quarter} ${quarter.year}`;
}

/** True for a year and a quarter number from 1 to 4. */
export function isQuarter(quarter: Quarter): boolean {
  return Number.isInteger(quarter.year)
    && quarter.year >= 1900
    && quarter.year <= 9999
    && Number.isInteger(quarter.quarter)
    && quarter.quarter >= 1
    && quarter.quarter <= 4;
}

/** True when two quarters are the same quarter. */
export function sameQuarter(a: Quarter, b: Quarter): boolean {
  return a.year === b.year && a.quarter === b.quarter;
}

/**
 * The quarters a founder can start a report for on a day: the quarter of
 * the day and the quarter before, the newer first, less those that already
 * have a report.
 */
export function quartersToDraft(today: Day, existing: Quarter[]): Quarter[] {
  const current = quarterOf(today);

  return [current, quarterBefore(current)].filter((each) => {
    return !existing.some((report) => sameQuarter(report, each));
  });
}
