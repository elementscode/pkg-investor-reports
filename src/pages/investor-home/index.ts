import { Request, Response } from "@elements/app";
import { ownHoldingsOf } from "../../cap-table";
import { authorize, currentUserId, investorReportsOptions, numbersOf } from "../../configure";
import { InvestorReportsAction, OwnHolding, ReportNumbers, ReportStatus, quarterOf } from "../../models";
import { ReportListItem, storedListItemOf } from "../../rows";
import { currentCapTable, pageReports, today } from "../../services";

/** What the investor's home page shows, as its load function returns it. */
export interface InvestorHomeData {
  /** The page's title, for the app's <title> and the page's heading. */
  title: string;

  /** The company option. "" writes nothing. */
  company: string;

  /** The headline numbers as they are today. */
  today: ReportNumbers;

  /** What the reader holds today, when a holder is linked to the reader's user. No other holder is in it. */
  ownHoldings: OwnHolding[];

  /** One page of the published reports, the newest quarter first, each with its stored numbers. */
  reports: ReportListItem[];

  /** The count of the published reports on every page together. */
  total: number;

  /** The page that was read, counted from 1, from the `page` query. */
  page: number;

  /** The most reports on one page. */
  pageSize: number;
}

/**
 * The links of the investor's home page, which the app's wrapper template
 * passes as `links`. report returns the address the app routes the page of
 * one report at for an investor, for the report with the id.
 */
export interface InvestorHomeLinks {
  report: (id: string) => string;
}

/**
 * Loads the investor's home page: one page of the published reports, the
 * reader's own holding and today's numbers. It reads `page` from the query
 * string. A draft is never on it, and neither is any other holder. It has
 * a route's signature, so an app's route passes its own req and res.
 *
 * @server
 */
export default function load(req: Request, res: Response): InvestorHomeData {
  authorize(InvestorReportsAction.Read);

  const options = investorReportsOptions();
  const listed = pageReports(Number(req.query?.page) || 1, ReportStatus.Published);

  return {
    title: "Investor Reports",
    company: options.company,
    today: numbersOf(quarterOf(today())),
    ownHoldings: ownHoldingsOf(currentCapTable(), currentUserId()),
    reports: listed.reports.map(storedListItemOf),
    total: listed.total,
    page: listed.page,
    pageSize: listed.pageSize,
  };
}
