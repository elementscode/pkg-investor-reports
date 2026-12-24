import { AuthError, ForbiddenError, session } from "@elements/app";
import {
  CapTableVisibility,
  FinancialStatements,
  HolderUser,
  InvestorReportsAction,
  Quarter,
  ReportNumbers,
  ReportPublishedData,
} from "./models";

/**
 * Plain values from the app's config.jsoc, passed as `config.investorReports`.
 */
export interface InvestorReportsOptions {
  /** The company's name, which is written at the top of a report. */
  company?: string;

  /**
   * How much of the cap table a reader who cannot manage sees: "ownOnly"
   * for the reader's own holding and no other holder, or "full" for every
   * holder by name. A value of CapTableVisibility. "ownOnly" when left out.
   */
  capTableVisibility?: string;
}

/** The options with every default filled in, as the package reads them. */
export interface InvestorReportsSettings {
  company: string;
  capTableVisibility: CapTableVisibility;
}

/** Functions the app passes to the investor reports. The package waits for each one. */
export interface InvestorReportsHooks {
  /**
   * Decides whether the current session may take an action. It is given
   * the action and returns true to allow it. Any other result refuses:
   * false, nothing, or a throw. Every page's load and every rpc function
   * asks it first. With no `authorize` passed, they refuse. It is asked
   * only about a signed-in user: with nobody signed in, the package
   * refuses and does not call it.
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
   * that publishes it, with what the email about it says. The app builds
   * the address of the report from `getAppUrl()`, its own route and the
   * data's `reportId`, and gives the data and that address to its own
   * `@email` template, which has the package's `<ReportPublishedBody>`
   * inside, and sends it to its investors. The package waits for it, and a
   * throw undoes the publication.
   */
  onPublished?: (data: ReportPublishedData) => unknown;
}

const DEFAULTS: InvestorReportsSettings = {
  company: "",
  capTableVisibility: CapTableVisibility.OwnOnly,
};

let options: InvestorReportsSettings = DEFAULTS;

let hooks: InvestorReportsHooks = {};

/* The capTableVisibility option as its enum. Throws for a value that is not one. */
function visibilityOf(value: string | undefined): CapTableVisibility {
  switch (value) {
    case undefined:
    case CapTableVisibility.OwnOnly:
      return CapTableVisibility.OwnOnly;

    case CapTableVisibility.Full:
      return CapTableVisibility.Full;

    default:
      throw new Error(
        `@elements/investor-reports: capTableVisibility is "full" or "ownOnly", not "${value}".`,
      );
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
    company: opts?.company ?? DEFAULTS.company,
    capTableVisibility: visibilityOf(opts?.capTableVisibility),
  };

  hooks = { ...fns };
}

/** @server */
export function investorReportsOptions(): InvestorReportsSettings {
  return options;
}

/*
 * The actions the hook is asked about when nobody is signed in. There is
 * none: a report, the numbers and the cap table are for the founder and
 * the investors, so both actions need a user, and the package has no page
 * a person opens without signing in.
 */
const PUBLIC_ACTIONS: readonly InvestorReportsAction[] = [];

/**
 * Throws a ForbiddenError unless the app's `authorize` hook returns true
 * for the action. The package decides: a hook that returns false or
 * nothing refuses, and so does no hook. The hook's answer is waited for,
 * so a hook that reads the user's roles from the database refuses before
 * anything is loaded or written. With nobody signed in it is an AuthError
 * before the hook is called, the error that sends a person to sign in. An
 * error the hook throws is
 * passed on unchanged. The build sends each call to authorizeAsync and
 * awaits it.
 *
 * @server
 * @redirect to=authorizeAsync
 */
export function authorize(action: InvestorReportsAction): void {
  throw new Error("@elements/investor-reports: authorize() is called through authorizeAsync().");
}

/** @server */
export async function authorizeAsync(action: InvestorReportsAction): Promise<void> {
  // The hook never decides for nobody: a hook that allows everything
  // still opens nothing to a person who is not signed in. Nobody is
  // AuthError, which an app turns into its sign-in page. ForbiddenError is
  // for a signed-in user who may not.
  if (!session.isLoggedIn() && !PUBLIC_ACTIONS.includes(action)) {
    throw new AuthError();
  }

  if (!hooks.authorize) {
    throw new ForbiddenError(
      "@elements/investor-reports: pass an authorize function to investorReports.configure() " +
        "to allow access.",
    );
  }

  if ((await hooks.authorize(action)) !== true) {
    throw new ForbiddenError();
  }
}

/**
 * Whether the current session may take an action: true only when the
 * app's `authorize` hook returns true for it. A page asks it to learn
 * whether the reader is the founder, after it has already checked that
 * the reader may read. The build sends each call to allowsAsync and
 * awaits it.
 *
 * @server
 * @redirect to=allowsAsync
 */
export function allows(action: InvestorReportsAction): boolean {
  throw new Error("@elements/investor-reports: allows() is called through allowsAsync().");
}

/** @server */
export async function allowsAsync(action: InvestorReportsAction): Promise<boolean> {
  if (!session.isLoggedIn() && !PUBLIC_ACTIONS.includes(action)) {
    return false;
  }

  if (!hooks.authorize) {
    return false;
  }

  try {
    return (await hooks.authorize(action)) === true;
  } catch {
    return false;
  }
}

/**
 * The headline numbers of a quarter, from the app's `numbers` hook. The
 * build sends each call to numbersOfAsync and awaits it.
 *
 * @server
 * @redirect to=numbersOfAsync
 */
export function numbersOf(quarter: Quarter): ReportNumbers {
  throw new Error("@elements/investor-reports: numbersOf() is called through numbersOfAsync().");
}

/** @server */
export async function numbersOfAsync(quarter: Quarter): Promise<ReportNumbers> {
  if (!hooks.numbers) {
    throw new Error(
      "@elements/investor-reports: pass a numbers function to investorReports.configure().",
    );
  }

  return await hooks.numbers(quarter);
}

/**
 * The financial statements of a quarter, from the app's `statements`
 * hook. The build sends each call to statementsOfAsync and awaits it.
 *
 * @server
 * @redirect to=statementsOfAsync
 */
export function statementsOf(quarter: Quarter): FinancialStatements {
  throw new Error(
    "@elements/investor-reports: statementsOf() is called through statementsOfAsync().",
  );
}

/** @server */
export async function statementsOfAsync(quarter: Quarter): Promise<FinancialStatements> {
  if (!hooks.statements) {
    throw new Error(
      "@elements/investor-reports: pass a statements function to investorReports.configure().",
    );
  }

  return await hooks.statements(quarter);
}

/**
 * The id of the signed-in user from the app's `currentUserId` hook, or
 * null when the app passed none or nobody is signed in. The build sends
 * each call to currentUserIdAsync and awaits it.
 *
 * @server
 * @redirect to=currentUserIdAsync
 */
export function currentUserId(): string | null {
  throw new Error(
    "@elements/investor-reports: currentUserId() is called through currentUserIdAsync().",
  );
}

/** @server */
export async function currentUserIdAsync(): Promise<string | null> {
  if (!hooks.currentUserId) {
    return null;
  }

  return (await hooks.currentUserId()) ?? null;
}

/**
 * The users a holder can be linked to, from the app's `users` hook, or
 * none when the app passed no hook. The build sends each call to
 * holderUsersAsync and awaits it.
 *
 * @server
 * @redirect to=holderUsersAsync
 */
export function holderUsers(): HolderUser[] {
  throw new Error("@elements/investor-reports: holderUsers() is called through holderUsersAsync().");
}

/** @server */
export async function holderUsersAsync(): Promise<HolderUser[]> {
  if (!hooks.users) {
    return [];
  }

  return await hooks.users();
}

/**
 * Calls the app's `onPublished` hook with what the email about a published
 * report says, and waits for it. With no hook passed it does nothing. The
 * build sends each call to reportPublishedAsync and awaits it.
 *
 * @server
 * @redirect to=reportPublishedAsync
 */
export function reportPublished(data: ReportPublishedData): void {
  throw new Error(
    "@elements/investor-reports: reportPublished() is called through reportPublishedAsync().",
  );
}

/** @server */
export async function reportPublishedAsync(data: ReportPublishedData): Promise<void> {
  if (!hooks.onPublished) {
    return;
  }

  await hooks.onPublished(data);
}
