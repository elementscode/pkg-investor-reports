import { Request, Response } from "@elements/app";
import { authorize, investorReportsOptions } from "../../configure";
import { InvestorReportsAction, Quarter, ReportStatus, quartersToDraft } from "../../models";
import { ReportListItem, ReportRow, currentReader, listItemOf, rowFor, storedListItemOf } from "../../rows";
import { listReports, today } from "../../services";

/** What the founder's reports page shows, as its load function returns it. */
export interface ReportsData {
  /** The page's title, for the app's <title>. */
  title: string;

  /** Where the app routes this page: `${path}/reports`. One report is at `${reportsPath}/${id}`. */
  reportsPath: string;

  /** Where the app routes the cap table page. */
  capTablePath: string;

  /**
   * Every report, the newest quarter first. A published report has its
   * stored numbers. A draft has numbers only when it is the draft being
   * edited, because a draft's numbers are read from the books.
   */
  reports: ReportListItem[];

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
 * Loads the founder's reports page: every report, the one draft being
 * edited with its live numbers, and the quarters that have no report
 * yet. The app's numbers and statements hooks run once, for that draft.
 * It has a route's signature, so an app's route passes its own req and res.
 *
 * @server
 */
export default function load(req: Request, res: Response): ReportsData {
  authorize(InvestorReportsAction.Manage);

  const options = investorReportsOptions();
  const reports = listReports();
  const drafts = reports.filter((report) => report.status === ReportStatus.Draft);
  const wanted = String(req.query?.edit ?? "");
  const editing = drafts.find((report) => report.id === wanted) ?? drafts[0];
  const draft = editing ? rowFor(editing, currentReader()) : null;

  return {
    title: "Investor Reports",
    reportsPath: `${options.path}/reports`,
    capTablePath: `${options.path}/cap-table`,
    reports: reports.map((report) => (draft && report.id === draft.id ? listItemOf(draft) : storedListItemOf(report))),
    draft,
    toDraft: quartersToDraft(today(), reports),
  };
}
