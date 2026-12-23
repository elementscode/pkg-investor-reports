/** What a person can do with the investor reports. The app's authorize hook is given one. */
export enum MetricsInvestorsAction {
  /** Draft a report, write its sections and publish it. The founder's side. */
  Manage,

  /** Read the published reports and today's numbers. An investor, and the founder. */
  Read,
}

/** The states of a report. The labels are those of the metricsInvestors.reportStatus type. */
export enum ReportStatus {
  /** The founder is writing it. Its numbers are read live and no investor sees it. */
  Draft = "draft",

  /** Investors read it, and it no longer changes. */
  Published = "published",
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

/** Whether the company is spending its cash or adding to it. */
export enum RunwayState {
  /** Cash goes down on average, so it runs out on a day. */
  Burning = "burning",

  /** Cash grows or stays level on average, so it does not run out. */
  NotBurning = "notBurning",
}

/** How long the cash lasts. A company that is not burning has no number of months and no day. */
export type ReportRunway =
  | { state: RunwayState.Burning; months: number; runsOutOn: Day }
  | { state: RunwayState.NotBurning };

/** One month of the report's two charts, in whole cents. */
export interface ReportMonth {
  month: Month;

  /** Cash at the end of the month. */
  cashCents: number;

  /** Monthly recurring revenue at the end of the month. */
  mrrCents: number;
}

/** The short income statement of the quarter, in whole cents. */
export interface ReportIncome {
  revenueCents: number;
  costOfSalesCents: number;

  /** Revenue less cost of sales. */
  grossProfitCents: number;
  operatingExpensesCents: number;

  /** Gross profit less operating expenses. */
  netIncomeCents: number;
}

/**
 * Every number of a report, as the app's `numbers` hook returns it for a
 * quarter. The numbers are those at the end of asOf: the last day of the
 * quarter, or today for the quarter that is running. A published report
 * stores this object as it was when it was published.
 */
export interface ReportNumbers {
  asOf: Day;
  currency: string;

  /** Cash at the end of asOf. */
  cashCents: number;

  /**
   * The average net burn of a month, cash out less cash in, over the last
   * three complete months at asOf. For a finished quarter those are the
   * quarter's own months. Below zero, cash grew by that much a month.
   */
  netBurnCents: number;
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

  /** The months of the charts, the oldest first: the quarter's months and the ones before. */
  months: ReportMonth[];

  /** The income statement of the quarter, up to asOf. */
  income: ReportIncome;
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

  /** What the founder wrote. Null for a section that is not written. */
  highlights: string | null;
  lowlights: string | null;
  asks: string | null;

  /** The numbers as they were when it was published. Null for a draft. */
  snapshot: ReportNumbers | null;
}

/** The three sections a founder writes. An empty text clears the section. */
export interface ReportSections {
  highlights: string | null;
  lowlights: string | null;
  asks: string | null;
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
