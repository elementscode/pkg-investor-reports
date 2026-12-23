import { authorize } from "./configure";
import { MetricsInvestorsAction, Quarter, Report, ReportSections } from "./models";
import { draftReport, publishReport, saveSections } from "./services";

/*
 * What the founder's reports page calls from the browser. Each function
 * asks the app's authorize hook first.
 */

/**
 * Starts the report of a quarter as a draft and returns it.
 *
 * @rpc
 */
export function startReport(quarter: Quarter): Report {
  authorize(MetricsInvestorsAction.Manage);

  return draftReport(quarter);
}

/**
 * Saves the three written sections of a draft and returns it.
 *
 * @rpc
 */
export function saveReportSections(id: string, sections: ReportSections): Report {
  authorize(MetricsInvestorsAction.Manage);

  return saveSections(id, sections);
}

/**
 * Saves the three written sections of a draft, then publishes it with the
 * numbers as they are now, and returns it.
 *
 * @rpc
 */
export async function publishDraft(id: string, sections: ReportSections): Promise<Report> {
  authorize(MetricsInvestorsAction.Manage);

  saveSections(id, sections);

  return await publishReport(id);
}
