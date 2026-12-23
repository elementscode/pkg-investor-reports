import { ForbiddenError } from "@elements/app";
import { MetricsInvestorsAction, Quarter, Report, ReportNumbers } from "./models";

/**
 * Plain values from the app's config.jsoc, passed as `config.metricsInvestors`.
 */
export interface MetricsInvestorsOptions {
  /**
   * The path the app routes the founder's reports page at. One report is
   * at `${path}/${id}`.
   */
  path?: string;

  /**
   * The path the app routes the investor's home page at. An investor reads
   * one report at `${investorPath}/reports/${id}`.
   */
  investorPath?: string;

  /** The company's name, which is written at the top of a report. */
  company?: string;
}

/** Functions the app passes to the investor reports. */
export interface MetricsInvestorsHooks {
  /**
   * Decides whether the current session may take an action. It is given
   * the action and throws to refuse. Every page's load and every rpc
   * function calls it first. With no `authorize` passed, they refuse.
   */
  authorize?: (action: MetricsInvestorsAction) => unknown;

  /**
   * Returns the numbers of a quarter: as of its last day, or as of today
   * for the quarter that is running. The package keeps no numbers of its
   * own except the copy a published report stores.
   */
  numbers?: (quarter: Quarter) => ReportNumbers | Promise<ReportNumbers>;

  /**
   * Called when a report is published, inside the database transaction
   * that publishes it. A throw undoes the publication.
   */
  onPublished?: (report: Report) => unknown;
}

const DEFAULTS: Required<MetricsInvestorsOptions> = {
  path: "/metrics/investors",
  investorPath: "/investors",
  company: "",
};

let options: Required<MetricsInvestorsOptions> = DEFAULTS;

let hooks: MetricsInvestorsHooks = {};

/**
 * Sets the options and hooks. Call it in the app's setup/packages.ts, which
 * the web server, the job worker and tests all run.
 *
 * @server
 */
export function configure(opts?: MetricsInvestorsOptions, fns?: MetricsInvestorsHooks): void {
  options = { ...DEFAULTS, ...opts };
  hooks = { ...fns };
}

/** @server */
export function metricsInvestorsOptions(): Required<MetricsInvestorsOptions> {
  return options;
}

/** @server */
export function metricsInvestorsHooks(): MetricsInvestorsHooks {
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
 * Throws unless the app's `authorize` hook allows the current session to
 * take the action. The hook's answer is waited for, so a hook that reads
 * the user's roles from the database refuses before anything is loaded.
 *
 * @server
 */
export function authorize(action: MetricsInvestorsAction): void {
  if (!hooks.authorize) {
    throw new ForbiddenError(
      "@elements/metrics-investors: pass an authorize function to metricsInvestors.configure() to allow access.",
    );
  }

  settle(hooks.authorize(action));
}

/**
 * Whether the current session may take an action: true when authorize()
 * does not throw. A page asks it to learn whether the reader is the
 * founder, after it has already checked that the reader may read.
 *
 * @server
 */
export function allows(action: MetricsInvestorsAction): boolean {
  try {
    authorize(action);
  } catch {
    return false;
  }

  return true;
}

/**
 * The numbers of a quarter, from the app's `numbers` hook.
 *
 * @server
 */
export function numbersOf(quarter: Quarter): ReportNumbers {
  if (!hooks.numbers) {
    throw new Error("@elements/metrics-investors: pass a numbers function to metricsInvestors.configure().");
  }

  return settle(hooks.numbers(quarter));
}
