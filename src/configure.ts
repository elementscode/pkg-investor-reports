import { ForbiddenError } from "@elements/app";
import {
  CapTableVisibility,
  FinancialStatements,
  HolderUser,
  InvestorReportsAction,
  Quarter,
  Report,
  ReportNumbers,
} from "./models";

/**
 * Plain values from the app's config.jsoc, passed as `config.investorReports`.
 */
export interface InvestorReportsOptions {
  /**
   * The path the app routes the founder's pages under. The reports page is
   * at `${path}/reports`, one report at `${path}/reports/${id}` and the cap
   * table at `${path}/cap-table`.
   */
  path?: string;

  /**
   * The path the app routes the investor's home page at. An investor reads
   * one report at `${investorPath}/reports/${id}`.
   */
  investorPath?: string;

  /** The company's name, which is written at the top of a report. */
  company?: string;

  /**
   * How much of the cap table a reader who cannot manage sees: "full" for
   * every holder by name, or "ownOnly" for the reader's own holding and no
   * other holder. A value of CapTableVisibility. "full" when left out.
   */
  capTableVisibility?: string;
}

/** The options with every default filled in, as the package reads them. */
export interface InvestorReportsSettings {
  path: string;
  investorPath: string;
  company: string;
  capTableVisibility: CapTableVisibility;
}

/** Functions the app passes to the investor reports. The package waits for each one. */
export interface InvestorReportsHooks {
  /**
   * Decides whether the current session may take an action. It is given
   * the action and returns true to allow it. Any other result refuses:
   * false, nothing, or a throw. Every page's load and every rpc function
   * calls it first. With no `authorize` passed, they refuse.
   */
  authorize?: (action: InvestorReportsAction) => boolean | Promise<boolean>;

  /**
   * Returns the headline numbers of a quarter: as of its last day, or as
   * of today for the quarter that is running.
   */
  numbers?: (quarter: Quarter) => ReportNumbers | Promise<ReportNumbers>;

  /**
   * Returns the financial statements of a quarter from the app's books:
   * the income statement, the balance sheet as of the quarter's last day
   * and the cash flow statement.
   */
  statements?: (quarter: Quarter) => FinancialStatements | Promise<FinancialStatements>;

  /**
   * Returns the id of the signed-in user, or null. The package uses it to
   * find the holder a reader is, for the reader's own holding.
   */
  currentUserId?: () => string | null | Promise<string | null>;

  /**
   * Returns the users a holder can be linked to, for the cap table page:
   * usually the users who hold the app's investor role. With none passed,
   * the page offers no user.
   */
  users?: () => HolderUser[] | Promise<HolderUser[]>;

  /**
   * Called when a report is published, inside the database transaction
   * that publishes it. A throw undoes the publication.
   */
  onPublished?: (report: Report) => unknown;
}

const DEFAULTS: InvestorReportsSettings = {
  path: "/investor-reports",
  investorPath: "/investors",
  company: "",
  capTableVisibility: CapTableVisibility.Full,
};

let options: InvestorReportsSettings = DEFAULTS;

let hooks: InvestorReportsHooks = {};

/* The capTableVisibility option as its enum. Throws for a value that is not one. */
function visibilityOf(value: string | undefined): CapTableVisibility {
  switch (value) {
    case undefined:
    case CapTableVisibility.Full:
      return CapTableVisibility.Full;

    case CapTableVisibility.OwnOnly:
      return CapTableVisibility.OwnOnly;

    default:
      throw new Error(`@elements/investor-reports: capTableVisibility is "full" or "ownOnly", not "${value}".`);
  }
}

/**
 * Sets the options and hooks. Call it in the app's setup/packages.ts, which
 * the web server, the job worker and tests all run.
 *
 * @server
 */
export function configure(opts?: InvestorReportsOptions, fns?: InvestorReportsHooks): void {
  options = {
    path: opts?.path ?? DEFAULTS.path,
    investorPath: opts?.investorPath ?? DEFAULTS.investorPath,
    company: opts?.company ?? DEFAULTS.company,
    capTableVisibility: visibilityOf(opts?.capTableVisibility),
  };

  hooks = { ...fns };
}

/** @server */
export function investorReportsOptions(): InvestorReportsSettings {
  return options;
}

/** @server */
export function investorReportsHooks(): InvestorReportsHooks {
  return hooks;
}

/**
 * Returns the value of a hook that may be async. A hook the app passes can
 * query the database, and the build then makes it async. The build awaits
 * this call, so the functions that call hooks are written like the rest of
 * the package, without `await`.
 *
 * @redirect to=settleAsync
 */
export function settle<T>(value: T | Promise<T>): T {
  return value as T;
}

export async function settleAsync<T>(value: T | Promise<T>): Promise<T> {
  return await value;
}

/**
 * Throws unless the app's `authorize` hook returns true for the action.
 * The hook's answer is waited for, so a hook that reads the user's roles
 * from the database refuses before anything is loaded. A hook that
 * returns false or nothing is refused with ForbiddenError, and an error
 * the hook throws, such as AuthError for a person who is not signed in,
 * is passed on unchanged.
 *
 * @server
 */
export function authorize(action: InvestorReportsAction): void {
  if (!hooks.authorize) {
    throw new ForbiddenError(
      "@elements/investor-reports: pass an authorize function to investorReports.configure() to allow access.",
    );
  }

  if (settle(hooks.authorize(action)) !== true) {
    throw new ForbiddenError("You do not have access to this.");
  }
}

/**
 * Whether the current session may take an action: true only when the
 * app's `authorize` hook returns true for it. A page asks it to learn
 * whether the reader is the founder, after it has already checked that
 * the reader may read.
 *
 * @server
 */
export function allows(action: InvestorReportsAction): boolean {
  try {
    authorize(action);
  } catch {
    return false;
  }

  return true;
}

/**
 * The headline numbers of a quarter, from the app's `numbers` hook.
 *
 * @server
 */
export function numbersOf(quarter: Quarter): ReportNumbers {
  if (!hooks.numbers) {
    throw new Error("@elements/investor-reports: pass a numbers function to investorReports.configure().");
  }

  return settle(hooks.numbers(quarter));
}

/**
 * The financial statements of a quarter, from the app's `statements` hook.
 *
 * @server
 */
export function statementsOf(quarter: Quarter): FinancialStatements {
  if (!hooks.statements) {
    throw new Error("@elements/investor-reports: pass a statements function to investorReports.configure().");
  }

  return settle(hooks.statements(quarter));
}

/**
 * The id of the signed-in user from the app's `currentUserId` hook, or
 * null when the app passed none or nobody is signed in.
 *
 * @server
 */
export function currentUserId(): string | null {
  if (!hooks.currentUserId) {
    return null;
  }

  return settle(hooks.currentUserId()) ?? null;
}

/**
 * The users a holder can be linked to, from the app's `users` hook, or
 * none when the app passed no hook.
 *
 * @server
 */
export function holderUsers(): HolderUser[] {
  if (!hooks.users) {
    return [];
  }

  return settle(hooks.users());
}
