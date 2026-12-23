import { Request, Response } from "@elements/app";
import { authorize } from "../../configure";
import {
  InvestorReportsAction,
  Quarter,
  Report,
  ReportStatus,
  quarterBefore,
  quarterOf,
  quartersToDraft,
} from "../../models";
import { ReportListItem, ReportRow, currentReader, listItemOf, rowFor, storedListItemOf } from "../../rows";
import { findReport, findReportOfQuarter, newestDraft, pageReports, today } from "../../services";

/** What the founder's reports page shows, as its load function returns it. */
export interface ReportsData {
  /** The page's title, for the app's <title> and the page's heading. */
  title: string;

  /**
   * One page of the reports, the newest quarter first. A published report
   * has its stored numbers. A draft has numbers only when it is the draft
   * being edited, because a draft's numbers are read from the books.
   */
  reports: ReportListItem[];

  /** The count of the reports on every page together. */
  total: number;

  /** The page that was read, counted from 1, from the `page` query. */
  page: number;

  /** The most reports on one page. */
  pageSize: number;

  /** The `edit` query when it names a draft, or "". The links to the other pages keep it. */
  edit: string;

  /**
   * The draft being edited, with its update to write and what does not
   * tie in its statements: the draft named by the `edit` query, or the
   * newest draft. Null when there is no draft.
   */
  draft: ReportRow | null;

  /** The quarters a report can be started for today: this quarter and the one before, less those that have one. */
  toDraft: Quarter[];
}

/**
 * The links of the founder's reports page, which the app's wrapper template
 * passes as `links`. report returns the address the app routes the page of
 * one report at, for the report with the id. capTable is the address of
 * the cap table page, or null in an app that does not route the cap table
 * page, and the reports page then has no "Cap table" button.
 */
export interface ReportsLinks {
  report: (id: string) => string;
  capTable: string | null;
}

/* The draft the `edit` query names, or undefined when it names no draft. */
function draftNamed(id: string): Report | undefined {
  const report = id === "" ? undefined : findReport(id);

  return report && report.status === ReportStatus.Draft ? report : undefined;
}

/* This quarter and the one before, the newer first, less those that have a report. */
function quartersWithNoReport(): Quarter[] {
  const day = today();
  const current = quarterOf(day);
  const existing: Quarter[] = [];

  for (const quarter of [current, quarterBefore(current)]) {
    const report = findReportOfQuarter(quarter);

    if (report) {
      existing.push(report);
    }
  }

  return quartersToDraft(day, existing);
}

/**
 * Loads the founder's reports page: one page of the reports, the one
 * draft being edited with its live numbers, and the quarters that have no
 * report yet. It reads `page` and `edit` from the query string. The app's
 * numbers and statements hooks run once, for that draft. It has a route's
 * signature, so an app's route passes its own req and res.
 *
 * @server
 */
export default function load(req: Request, res: Response): ReportsData {
  authorize(InvestorReportsAction.Manage);

  const listed = pageReports(Number(req.query?.page) || 1);
  const named = draftNamed(String(req.query?.edit ?? ""));
  const editing = named ?? newestDraft();
  const draft = editing ? rowFor(editing, currentReader()) : null;

  return {
    title: "Investor Reports",
    reports: listed.reports.map((report) => {
      return draft && report.id === draft.id ? listItemOf(draft) : storedListItemOf(report);
    }),
    total: listed.total,
    page: listed.page,
    pageSize: listed.pageSize,
    edit: named ? named.id : "",
    draft,
    toDraft: quartersWithNoReport(),
  };
}
