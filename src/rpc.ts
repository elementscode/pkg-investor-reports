import { ValidationError } from "@elements/app";
import { authorize, holderUsers } from "./configure";
import {
  Holder,
  Holding,
  InvestorReportsAction,
  NewHolder,
  NewShareClass,
  Quarter,
  Report,
  SavedHolding,
  ShareClass,
} from "./models";
import {
  addHolder,
  addShareClass,
  deleteHolding,
  draftReport,
  publishReport,
  saveHolding,
  saveUpdate,
} from "./services";

/*
 * What the founder's pages call from the browser. Each function asks the
 * app's authorize hook first.
 */

/**
 * Starts the report of a quarter as a draft and returns it.
 *
 * @rpc
 */
export function startReport(quarter: Quarter): Report {
  authorize(InvestorReportsAction.Manage);

  return draftReport(quarter);
}

/**
 * Saves the written update of a draft and returns it.
 *
 * @rpc
 */
export function saveReportUpdate(id: string, text: string | null): Report {
  authorize(InvestorReportsAction.Manage);

  return saveUpdate(id, text);
}

/**
 * Saves the written update of a draft, then publishes it with the
 * statements, the cap table and the numbers as they are now, and returns
 * it. Statements that do not tie are refused.
 *
 * @rpc
 */
export async function publishDraft(id: string, text: string | null): Promise<Report> {
  authorize(InvestorReportsAction.Manage);

  saveUpdate(id, text);

  return await publishReport(id);
}

/**
 * Adds a share class to the cap table.
 *
 * @rpc
 */
export function createShareClass(input: NewShareClass): ShareClass {
  authorize(InvestorReportsAction.Manage);

  return addShareClass(input);
}

/**
 * Adds a holder to the cap table. A `userId` links the holder to a user,
 * who then sees the holding as their own, so it must be the id of a user
 * the app's `users` hook lists: the users the cap table page offers. Any
 * other id is refused, and so is every id in an app that passed no hook.
 *
 * @rpc
 */
export function createHolder(input: NewHolder): Holder {
  authorize(InvestorReportsAction.Manage);

  const userId = input.userId ? input.userId : null;

  if (userId !== null && !holderUsers().some((user) => user.id === userId)) {
    throw new ValidationError("Choose a user from the list.");
  }

  return addHolder({ name: input.name, kind: input.kind, userId });
}

/**
 * Adds a holding, or with an id changes that holding.
 *
 * @rpc
 */
export function saveCapTableHolding(input: SavedHolding): Holding {
  authorize(InvestorReportsAction.Manage);

  return saveHolding(input);
}

/**
 * Deletes a holding.
 *
 * @rpc
 */
export function removeHolding(id: string): void {
  authorize(InvestorReportsAction.Manage);

  deleteHolding(id);
}
