import { NotFoundError, Sql, ValidationError, db, sql } from "@elements/app";
import { metricsInvestorsHooks, numbersOf, settle } from "./configure";
import {
  Day,
  Quarter,
  Report,
  ReportNumbers,
  ReportSections,
  ReportStatus,
  isQuarter,
  quarterName,
  quarterOf,
} from "./models";

/*
 * The reports table, read and written. These functions take plain
 * arguments and never ask who the current user is: the pages and the rpc
 * functions call authorize() before they call one.
 */

const REPORT: Sql = sql`
  id,
  createdAt,
  updatedAt,
  year,
  quarter,
  status,
  publishedAt,
  highlights,
  lowlights,
  asks,
  snapshot
`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Today as a UTC day.
 *
 * @server
 */
export function today(): Day {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Every report, the newest quarter first.
 *
 * @server
 */
export function listReports(): Report[] {
  return db.query<Report>`
    select ${REPORT}
    from metricsInvestors.reports
    order by
      year desc,
      quarter desc
  `.all();
}

/**
 * The published reports, the newest quarter first. These are the reports
 * an investor reads.
 *
 * @server
 */
export function listPublishedReports(): Report[] {
  return db.query<Report>`
    select ${REPORT}
    from metricsInvestors.reports
    where status = ${ReportStatus.Published}::metricsInvestors.reportStatus
    order by
      year desc,
      quarter desc
  `.all();
}

/**
 * The report with an id, or undefined. Text that is not an id finds nothing.
 *
 * @server
 */
export function findReport(id: string): Report | undefined {
  if (!UUID.test(id)) {
    return undefined;
  }

  return db.query<Report>`
    select ${REPORT}
    from metricsInvestors.reports
    where id = ${id}
  `.first();
}

/**
 * The report of a quarter, or undefined.
 *
 * @server
 */
export function findReportOfQuarter(quarter: Quarter): Report | undefined {
  return db.query<Report>`
    select ${REPORT}
    from metricsInvestors.reports
    where year = ${quarter.year}
      and quarter = ${quarter.quarter}
  `.first();
}

/* The report with an id. Throws NotFoundError when there is none. */
function requireReport(id: string): Report {
  const report = findReport(id);

  if (!report) {
    throw new NotFoundError("There is no report with that id.");
  }

  return report;
}

/**
 * Starts the report of a quarter as a draft with no section written, and
 * returns it. A quarter that already has a report returns that report
 * unchanged. A quarter that has not begun is refused.
 *
 * @server
 */
export function draftReport(quarter: Quarter): Report {
  if (!isQuarter(quarter)) {
    throw new ValidationError("A report is for a year and a quarter from 1 to 4.");
  }

  const current = quarterOf(today());

  if (quarter.year > current.year || (quarter.year === current.year && quarter.quarter > current.quarter)) {
    throw new ValidationError(`${quarterName(quarter)} has not begun.`);
  }

  const added = db.query<Report>`
    insert into metricsInvestors.reports (
      year,
      quarter
    ) values (
      ${quarter.year},
      ${quarter.quarter}
    )
    on conflict (year, quarter) do nothing
    returning ${REPORT}
  `.first();

  if (added) {
    return added;
  }

  const existing = findReportOfQuarter(quarter);

  if (!existing) {
    throw new Error("@elements/metrics-investors: the report was neither inserted nor found.");
  }

  return existing;
}

/* A section as it is stored: its text with no space at either end, or null for none. */
function sectionText(text: string | null | undefined): string | null {
  const trimmed = (text ?? "").trim();

  return trimmed === "" ? null : trimmed;
}

/**
 * Saves the three written sections of a draft and returns it. An empty
 * text clears its section. A published report is refused, because it no
 * longer changes.
 *
 * @server
 */
export function saveSections(id: string, sections: ReportSections): Report {
  const report = requireReport(id);

  if (report.status === ReportStatus.Published) {
    throw new ValidationError(`The ${quarterName(report)} report is published and can no longer be changed.`);
  }

  const saved = db.query<Report>`
    update metricsInvestors.reports
    set
      highlights = ${sectionText(sections.highlights)},
      lowlights = ${sectionText(sections.lowlights)},
      asks = ${sectionText(sections.asks)}
    where id = ${id}
    returning ${REPORT}
  `.first();

  return saved ?? report;
}

/**
 * Publishes a draft: stores the quarter's numbers as they are now, marks
 * the report published, and calls the `onPublished` hook, all in one
 * database transaction. A throw from the hook leaves the report a draft.
 * A report that is already published is returned unchanged, and the hook
 * is not called again.
 *
 * publishedAt is the time the report says it was published, which is now
 * unless a caller that loads past reports passes another time.
 *
 * @server
 */
export async function publishReport(id: string, publishedAt: Date = new Date()): Promise<Report> {
  return await db.tx(async () => {
    const report = requireReport(id);

    if (report.status === ReportStatus.Published) {
      return report;
    }

    const numbers = numbersOf({ year: report.year, quarter: report.quarter });

    const published = db.query<Report>`
      update metricsInvestors.reports
      set
        status = ${ReportStatus.Published}::metricsInvestors.reportStatus,
        publishedAt = ${publishedAt},
        snapshot = ${JSON.stringify(numbers)}::jsonb
      where id = ${id}
        and status = ${ReportStatus.Draft}::metricsInvestors.reportStatus
      returning ${REPORT}
    `.first();

    if (!published) {
      return requireReport(id);
    }

    const hook = metricsInvestorsHooks().onPublished;

    if (hook) {
      settle(hook(published));
    }

    return published;
  });
}

/**
 * The numbers a report shows: the stored ones for a published report, and
 * the quarter's numbers as they are now for a draft.
 *
 * @server
 */
export function reportNumbers(report: Report): ReportNumbers {
  return report.snapshot ?? numbersOf({ year: report.year, quarter: report.quarter });
}

/**
 * The numbers as they are today: those of the quarter that is running.
 *
 * @server
 */
export function numbersToday(): ReportNumbers {
  return numbersOf(quarterOf(today()));
}
