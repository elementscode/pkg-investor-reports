import { NotFoundError, Request, Response } from "@elements/app";
import { allows, authorize, metricsInvestorsOptions } from "../../configure";
import { MetricsInvestorsAction, ReportStatus } from "../../models";
import { ReportRow, rowOf } from "../../rows";
import { findReport } from "../../services";

/** What the page of one report shows, as its load function returns it. */
export interface ReportData {
  /** The page's title, for the app's <title>: "Q3 2026 Investor Report". */
  title: string;

  /** The company option, written over the title. "" writes nothing. */
  company: string;

  /** Where the link back leads: the founder's reports page, or the investor's home. */
  backPath: string;
  report: ReportRow;
}

/**
 * Loads the page of the report named by req.params.id. An app routes it at
 * `<path>/:id` for the founder and at `<investorPath>/reports/:id` for an
 * investor.
 *
 * A reader needs MetricsInvestorsAction.Read. A draft is shown only to a
 * reader who also has MetricsInvestorsAction.Manage, and is not found for
 * anyone else. It has a route's signature, so an app's route passes its
 * own req and res.
 *
 * @server
 */
export default function load(req: Request, res: Response): ReportData {
  authorize(MetricsInvestorsAction.Read);

  const manages = allows(MetricsInvestorsAction.Manage);
  const report = findReport(String(req.params?.id ?? ""));

  if (!report || (report.status === ReportStatus.Draft && !manages)) {
    throw new NotFoundError("There is no report at this address.");
  }

  const options = metricsInvestorsOptions();
  const row = rowOf(report);

  return {
    title: `${row.name} Investor Report`,
    company: options.company,
    backPath: manages ? options.path : options.investorPath,
    report: row,
  };
}
