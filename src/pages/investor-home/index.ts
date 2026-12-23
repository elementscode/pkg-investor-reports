import { Request, Response } from "@elements/app";
import { ownHoldingsOf } from "../../cap-table";
import { authorize, currentUserId, investorReportsOptions, numbersOf } from "../../configure";
import { InvestorReportsAction, OwnHolding, ReportNumbers, quarterOf } from "../../models";
import { ReportListItem, storedListItemOf } from "../../rows";
import { currentCapTable, listPublishedReports, today } from "../../services";

/** What the investor's home page shows, as its load function returns it. */
export interface InvestorHomeData {
  /** The page's title, for the app's <title>. */
  title: string;

  /** The company option. "" writes nothing. */
  company: string;

  /** The investorPath option. One report is at `${investorPath}/reports/${id}`. */
  investorPath: string;

  /** The headline numbers as they are today. */
  today: ReportNumbers;

  /** What the reader holds today, when a holder is linked to the reader's user. No other holder is in it. */
  ownHoldings: OwnHolding[];

  /** The published reports, the newest quarter first, each with its stored numbers. */
  reports: ReportListItem[];
}

/**
 * Loads the investor's home page: the published reports, the reader's own
 * holding and today's numbers. A draft is never on it, and neither is any
 * other holder. It has a route's signature, so an app's route passes its
 * own req and res.
 *
 * @server
 */
export default function load(req: Request, res: Response): InvestorHomeData {
  authorize(InvestorReportsAction.Read);

  const options = investorReportsOptions();

  return {
    title: "Investor Reports",
    company: options.company,
    investorPath: options.investorPath,
    today: numbersOf(quarterOf(today())),
    ownHoldings: ownHoldingsOf(currentCapTable(), currentUserId()),
    reports: listPublishedReports().map(storedListItemOf),
  };
}
