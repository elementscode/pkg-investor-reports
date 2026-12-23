import { ownHoldingsOf, withoutUserIds } from "./cap-table";
import { allows, currentUserId, investorReportsOptions } from "./configure";
import {
  CapTable,
  CapTableVisibility,
  Day,
  FinancialStatements,
  InvestorReportsAction,
  OwnHolding,
  Report,
  ReportNumbers,
  ReportStatus,
  quarterName,
} from "./models";
import { reportContent } from "./services";
import { statementProblems } from "./statements";

/** Who is reading a page: whether they manage the reports, and which user they are. */
export interface Reader {
  /** True for a reader the app's authorize hook allows to Manage. */
  manages: boolean;

  /** The signed-in user's id from the app's currentUserId hook, or null. */
  userId: string | null;
}

/**
 * A report as a page shows it to one reader. A published report shows its
 * stored copy. A draft shows the statements, the cap table and the
 * numbers as they are now.
 */
export interface ReportRow {
  id: string;
  year: number;
  quarter: number;

  /** The quarter in words: "Q3 2026". */
  name: string;
  status: ReportStatus;

  /** The UTC day it was published, or null for a draft. */
  publishedOn: Day | null;

  /** The written update as Markdown, or null when it is not written. */
  updateText: string | null;
  numbers: ReportNumbers;
  statements: FinancialStatements;

  /**
   * The cap table, with no user id in it. Null for a reader who cannot
   * manage when the capTableVisibility option is ownOnly.
   */
  capTable: CapTable | null;

  /** What the reader holds, when a holder is linked to the reader's user. */
  ownHoldings: OwnHolding[];

  /** What does not tie in a draft's statements, one sentence each. Empty for a published report. */
  problems: string[];
}

/**
 * The reader of the current request.
 *
 * @server
 */
export function currentReader(): Reader {
  return {
    manages: allows(InvestorReportsAction.Manage),
    userId: currentUserId(),
  };
}

/**
 * The cap table a reader may see: every holder for a reader who manages
 * or when the capTableVisibility option is full, and none otherwise. No
 * user id is left in it.
 *
 * @server
 */
export function capTableFor(capTable: CapTable, reader: Reader): CapTable | null {
  if (reader.manages || investorReportsOptions().capTableVisibility === CapTableVisibility.Full) {
    return withoutUserIds(capTable);
  }

  return null;
}

/**
 * A stored report as a page shows it to a reader.
 *
 * @server
 */
export function rowFor(report: Report, reader: Reader): ReportRow {
  const content = reportContent(report);

  return {
    id: report.id,
    year: report.year,
    quarter: report.quarter,
    name: quarterName(report),
    status: report.status,
    publishedOn: report.publishedAt ? report.publishedAt.toISOString().slice(0, 10) : null,
    updateText: report.updateText,
    numbers: content.numbers,
    statements: content.statements,
    capTable: capTableFor(content.capTable, reader),
    ownHoldings: ownHoldingsOf(content.capTable, reader.userId),
    problems: report.status === ReportStatus.Draft ? statementProblems(content.statements) : [],
  };
}

/** A report as a list shows it: its quarter, its state and its headline numbers. */
export interface ReportListItem {
  id: string;

  /** The quarter in words: "Q3 2026". */
  name: string;
  status: ReportStatus;

  /** The UTC day it was published, or null for a draft. */
  publishedOn: Day | null;

  /** The headline numbers. Null for a draft whose numbers were not read from the books for this list. */
  numbers: ReportNumbers | null;
}

/** The part of a report's row that a list shows. */
export function listItemOf(row: ReportRow): ReportListItem {
  return {
    id: row.id,
    name: row.name,
    status: row.status,
    publishedOn: row.publishedOn,
    numbers: row.numbers,
  };
}

/**
 * A stored report as a list shows it, from the row alone: the stored
 * numbers of a published report, and no numbers for a draft. It calls no
 * hook, so a list of any length reads the books no times.
 */
export function storedListItemOf(report: Report): ReportListItem {
  return {
    id: report.id,
    name: quarterName(report),
    status: report.status,
    publishedOn: report.publishedAt ? report.publishedAt.toISOString().slice(0, 10) : null,
    numbers: report.snapshot ? report.snapshot.numbers : null,
  };
}
