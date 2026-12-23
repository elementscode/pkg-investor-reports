/**
 * This test commits for real, because it proves a rollback: inside a
 * test's own transaction, `db.tx()` joins it and a caught throw rolls
 * nothing back. The one row it commits is the report of the first quarter
 * of 1999, and the test removes it.
 *
 * @test tx=false
 */
import { test, equal, db } from "@elements/app";
import { configure } from "./configure";
import { burningNumbers, tiedStatements } from "./fixtures";
import { Quarter, ReportStatus } from "./models";
import { draftReport, findReport, pageReports, publishReport } from "./services";

const QUARTER: Quarter = { year: 1999, quarter: 1 };

function cleanUp(): void {
  db.query`
    delete from investorReports.reports
    where year = ${QUARTER.year}
  `;

  configure();
}

test("a throw from onPublished leaves the report a draft with no snapshot", async () => {
  cleanUp();

  configure({}, {
    numbers: burningNumbers,
    statements: tiedStatements,
    onPublished: async () => {
      await Promise.resolve();

      throw new Error("the email could not be queued");
    },
  });

  const draft = draftReport(QUARTER);
  let message = "";

  try {
    await publishReport(draft.id);
  } catch (error) {
    message = (error as Error).message;
  }

  equal(message, "the email could not be queued");
  equal(findReport(draft.id)?.status, ReportStatus.Draft);
  equal(findReport(draft.id)?.publishedAt, null);
  equal(findReport(draft.id)?.snapshot, null);
  equal(pageReports(1, ReportStatus.Published).reports.some((report) => report.id === draft.id), false);

  cleanUp();
});
