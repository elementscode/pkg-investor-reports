import { Request, Response } from "@elements/app";
import { authorize, metricsInvestorsOptions } from "../../configure";
import { MetricsInvestorsAction, Quarter, quartersToDraft } from "../../models";
import { ReportRow, rowOf } from "../../rows";
import { listReports, today } from "../../services";

/** What the founder's reports page shows, as its load function returns it. */
export interface ReportsData {
  /** The page's title, for the app's <title>. */
  title: string;

  /** The path option: where the app routes this page. One report is at `${path}/${id}`. */
  path: string;

  /** Every report, the newest quarter first, each with the numbers it shows. */
  reports: ReportRow[];

  /** The quarters a report can be started for today: this quarter and the one before, less those that have one. */
  toDraft: Quarter[];
}

/**
 * Loads the founder's reports page: every report with its numbers, and the
 * quarters that have no report yet. A draft's numbers are read live. It
 * has a route's signature, so an app's route passes its own req and res.
 *
 * @server
 */
export default function load(req: Request, res: Response): ReportsData {
  authorize(MetricsInvestorsAction.Manage);

  const reports = listReports();

  return {
    title: "Investor Reports",
    path: metricsInvestorsOptions().path,
    reports: reports.map(rowOf),
    toDraft: quartersToDraft(today(), reports),
  };
}
