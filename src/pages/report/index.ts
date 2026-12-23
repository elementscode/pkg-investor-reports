import { NotFoundError, Request, Response } from "@elements/app";
import { authorize, investorReportsOptions } from "../../configure";
import { InvestorReportsAction, ReportStatus } from "../../models";
import { ReportRow, currentReader, rowFor } from "../../rows";
import { findReport } from "../../services";

/** What the page of one report shows, as its load function returns it. */
export interface ReportData {
  /** The page's title, for the app's <title>: "Q3 2026 Investor Report". */
  title: string;

  /** The company option, written over the title. "" writes nothing. */
  company: string;

  /** Where the link back leads: the founder's reports page, or the investor's home. */
  backPath: string;

  /** The report as this reader may see it. Its capTable is null when the reader may see only their own holding. */
  report: ReportRow;
}

/**
 * Loads the page of the report named by req.params.id. An app routes it at
 * `<path>/reports/:id` for the founder and at `<investorPath>/reports/:id`
 * for an investor.
 *
 * A reader needs InvestorReportsAction.Read. A draft is shown only to a
 * reader who also has InvestorReportsAction.Manage, and is not found for
 * anyone else. A reader who cannot manage sees the cap table only when
 * the capTableVisibility option is full. It has a route's signature, so
 * an app's route passes its own req and res.
 *
 * @server
 */
export default function load(req: Request, res: Response): ReportData {
  authorize(InvestorReportsAction.Read);

  const reader = currentReader();
  const report = findReport(String(req.params?.id ?? ""));

  if (!report || (report.status === ReportStatus.Draft && !reader.manages)) {
    throw new NotFoundError("There is no report at this address.");
  }

  const options = investorReportsOptions();
  const row = rowFor(report, reader);

  return {
    title: `${row.name} Investor Report`,
    company: options.company,
    backPath: reader.manages ? `${options.path}/reports` : options.investorPath,
    report: row,
  };
}
