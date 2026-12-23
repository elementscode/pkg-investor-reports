import { Request, Response } from "@elements/app";
import { withoutUserIds } from "../../cap-table";
import { authorize, holderUsers, investorReportsOptions } from "../../configure";
import { CapTable, Holder, HolderUser, Holding, InvestorReportsAction, ShareClass } from "../../models";
import { currentCapTable, listHolders, listHoldings, listShareClasses } from "../../services";

/** What the cap table page shows, as its load function returns it. */
export interface CapTableData {
  /** The page's title, for the app's <title>. */
  title: string;

  /** Where the app routes this page: `${path}/cap-table`. */
  capTablePath: string;

  /** Where the app routes the founder's reports page. */
  reportsPath: string;

  /** The cap table as the holdings stand now. */
  capTable: CapTable;
  classes: ShareClass[];
  holders: Holder[];
  holdings: Holding[];

  /** The users a holder can be linked to, from the app's users hook. */
  users: HolderUser[];
}

/**
 * Loads the cap table page: the cap table, and the classes, holders and
 * holdings behind it for the forms that change them. It has a route's
 * signature, so an app's route passes its own req and res.
 *
 * @server
 */
export default function load(req: Request, res: Response): CapTableData {
  authorize(InvestorReportsAction.Manage);

  const options = investorReportsOptions();

  return {
    title: "Cap Table",
    capTablePath: `${options.path}/cap-table`,
    reportsPath: `${options.path}/reports`,
    capTable: withoutUserIds(currentCapTable()),
    classes: listShareClasses(),
    holders: listHolders(),
    holdings: listHoldings(),
    users: holderUsers(),
  };
}
