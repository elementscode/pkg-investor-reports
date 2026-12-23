import { Request, Response } from "@elements/app";
import { withoutUserIds } from "../../cap-table";
import { authorize, holderUsers, investorReportsOptions } from "../../configure";
import { CapTable, Holder, HolderUser, HoldingRow, InvestorReportsAction, ShareClass } from "../../models";
import { currentCapTable, listHolders, listShareClasses, pageHoldings } from "../../services";

/** What the cap table page shows, as its load function returns it. */
export interface CapTableData {
  /** The page's title, for the app's <title> and the page's heading. */
  title: string;

  /** Where the app routes this page: `${path}/cap-table`. */
  capTablePath: string;

  /** Where the app routes the founder's reports page. */
  reportsPath: string;

  /** The cap table as the holdings stand now. */
  capTable: CapTable;

  /** The share classes and the holders, for the forms that add a holding. */
  classes: ShareClass[];
  holders: Holder[];

  /** One page of the holdings, the oldest issue first, each with the names of its holder and class. */
  holdings: HoldingRow[];

  /** The count of the holdings on every page together. */
  total: number;

  /** The page that was read, counted from 1, from the `page` query. */
  page: number;

  /** The most holdings on one page. */
  pageSize: number;

  /** The users a holder can be linked to, from the app's users hook. */
  users: HolderUser[];
}

/**
 * Loads the cap table page: the cap table, one page of the holdings behind
 * it, and the classes and holders for the forms that add a holding. It
 * reads `page` from the query string. It has a route's signature, so an
 * app's route passes its own req and res.
 *
 * @server
 */
export default function load(req: Request, res: Response): CapTableData {
  authorize(InvestorReportsAction.Manage);

  const options = investorReportsOptions();
  const listed = pageHoldings(Number(req.query?.page) || 1);

  return {
    title: "Cap Table",
    capTablePath: `${options.path}/cap-table`,
    reportsPath: `${options.path}/reports`,
    capTable: withoutUserIds(currentCapTable()),
    classes: listShareClasses(),
    holders: listHolders(),
    holdings: listed.holdings,
    total: listed.total,
    page: listed.page,
    pageSize: listed.pageSize,
    users: holderUsers(),
  };
}
