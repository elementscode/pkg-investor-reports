import { Request, Response } from "@elements/app";
import { authorize, metricsInvestorsOptions } from "../../configure";
import { MetricsInvestorsAction, ReportNumbers } from "../../models";
import { ReportRow, rowOf } from "../../rows";
import { listPublishedReports, numbersToday } from "../../services";

/** What the investor's home page shows, as its load function returns it. */
export interface InvestorHomeData {
  /** The page's title, for the app's <title>. */
  title: string;

  /** The company option. "" writes nothing. */
  company: string;

  /** The investorPath option. One report is at `${investorPath}/reports/${id}`. */
  investorPath: string;

  /** The numbers as they are today. */
  today: ReportNumbers;

  /** The published reports, the newest quarter first. */
  reports: ReportRow[];
}

/**
 * Loads the investor's home page: today's numbers and the published
 * reports. A draft is never on it. It has a route's signature, so an
 * app's route passes its own req and res.
 *
 * @server
 */
export default function load(req: Request, res: Response): InvestorHomeData {
  authorize(MetricsInvestorsAction.Read);

  const options = metricsInvestorsOptions();

  return {
    title: "Investor Reports",
    company: options.company,
    investorPath: options.investorPath,
    today: numbersToday(),
    reports: listPublishedReports().map(rowOf),
  };
}
