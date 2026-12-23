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
import { Quarter, ReportStatus, RunwayState } from "./models";
import { draftReport, findReport, listPublishedReports, publishReport } from "./services";

const QUARTER: Quarter = { year: 1999, quarter: 1 };

function cleanUp(): void {
  db.query`
    delete from metricsInvestors.reports
    where year = ${QUARTER.year}
  `;

  configure();
}

test("a throw from onPublished leaves the report a draft with no numbers", async () => {
  cleanUp();

  configure({}, {
    numbers: () => {
      return {
        asOf: "1999-03-31",
        currency: "USD",
        cashCents: 60000000,
        netBurnCents: 10000000,
        runway: { state: RunwayState.Burning, months: 6, runsOutOn: "1999-09-30" },
        mrrCents: 4200000,
        mrrGrowthRate: null,
        payingCustomers: 140,
        customerChurnRate: null,
        months: [],
        income: {
          revenueCents: 0,
          costOfSalesCents: 0,
          grossProfitCents: 0,
          operatingExpensesCents: 0,
          netIncomeCents: 0,
        },
      };
    },
    onPublished: () => {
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
  equal(listPublishedReports().some((report) => report.id === draft.id), false);

  cleanUp();
});
