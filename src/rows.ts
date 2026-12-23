import { Day, Report, ReportNumbers, ReportStatus, quarterName } from "./models";
import { reportNumbers } from "./services";

/**
 * A report as a page shows it: its fields as plain text, and the numbers
 * it shows. The numbers of a published report are the stored ones. The
 * numbers of a draft are read as they are now.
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
  highlights: string | null;
  lowlights: string | null;
  asks: string | null;
  numbers: ReportNumbers;
}

/**
 * A stored report as a page shows it.
 *
 * @server
 */
export function rowOf(report: Report): ReportRow {
  return {
    id: report.id,
    year: report.year,
    quarter: report.quarter,
    name: quarterName(report),
    status: report.status,
    publishedOn: report.publishedAt ? report.publishedAt.toISOString().slice(0, 10) : null,
    highlights: report.highlights,
    lowlights: report.lowlights,
    asks: report.asks,
    numbers: reportNumbers(report),
  };
}
