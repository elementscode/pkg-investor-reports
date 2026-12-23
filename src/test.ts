import { Request, Response, db, test, equal } from "@elements/app";
import { configure } from "./configure";
import {
  MetricsInvestorsAction,
  Quarter,
  Report,
  ReportNumbers,
  ReportStatus,
  RunwayState,
  firstDayOfQuarter,
  lastDayOfQuarter,
  monthsOfQuarter,
  quarterBefore,
  quarterName,
  quarterOf,
  quartersToDraft,
} from "./models";
import loadInvestorHome from "./pages/investor-home";
import { InvestorHome as InvestorHomePage } from "./pages/investor-home/template";
import loadReport from "./pages/report";
import { Report as ReportPage } from "./pages/report/template";
import loadReports from "./pages/reports";
import { Reports as ReportsPage } from "./pages/reports/template";
import { publishDraft, saveReportSections, startReport } from "./rpc";
import {
  draftReport,
  findReport,
  listPublishedReports,
  listReports,
  publishReport,
  reportNumbers,
  saveSections,
} from "./services";

/* A page's load function is given a request and a response. */
const RES = {} as Response;
const NO_PARAMS = {} as Request;

function requestFor(id: string): Request {
  return { params: { id } } as unknown as Request;
}

/* Two quarters that have begun whatever day the tests run. */
const Q1: Quarter = { year: 2026, quarter: 1 };
const Q2: Quarter = { year: 2026, quarter: 2 };

/* The numbers of a company that burns: $600,000 of cash at $100,000 a month. */
function burningNumbers(quarter: Quarter): ReportNumbers {
  return {
    asOf: lastDayOfQuarter(quarter),
    currency: "USD",
    cashCents: 60000000,
    netBurnCents: 10000000,
    runway: { state: RunwayState.Burning, months: 6, runsOutOn: "2026-09-30" },
    mrrCents: 4200000,
    mrrGrowthRate: 0.2,
    payingCustomers: 140,
    customerChurnRate: 0.025,
    months: monthsOfQuarter(quarter).map((month, index) => {
      return { month, cashCents: 80000000 - index * 10000000, mrrCents: 3600000 + index * 300000 };
    }),
    income: {
      revenueCents: 11700000,
      costOfSalesCents: 1700000,
      grossProfitCents: 10000000,
      operatingExpensesCents: 38000000,
      netIncomeCents: -28000000,
    },
  };
}

/* The same company once its cash grows. */
function growingNumbers(quarter: Quarter): ReportNumbers {
  return {
    ...burningNumbers(quarter),
    cashCents: 72000000,
    netBurnCents: -4000000,
    runway: { state: RunwayState.NotBurning },
  };
}

/* A hook that refuses one action and allows every other. */
function refusing(refused: MetricsInvestorsAction): (action: MetricsInvestorsAction) => void {
  return (action) => {
    if (action === refused) {
      throw new Error("refused");
    }
  };
}

/* The message of what a function throws, or "" when it returns. */
async function messageOf(run: () => unknown): Promise<string> {
  try {
    await run();
  } catch (error) {
    return (error as Error).message;
  }

  return "";
}

/* The name of what a function throws, or "" when it returns. */
async function errorNameOf(run: () => unknown): Promise<string> {
  try {
    await run();
  } catch (error) {
    return (error as Error).name;
  }

  return "";
}

test("a quarter is three months of a calendar year", () => {
  equal(quarterOf("2026-12-22"), { year: 2026, quarter: 4 });
  equal(quarterOf("2026-01-01"), { year: 2026, quarter: 1 });
  equal(quarterOf("2026-06-30"), { year: 2026, quarter: 2 });
  equal(monthsOfQuarter({ year: 2026, quarter: 3 }), ["2026-07", "2026-08", "2026-09"]);
  equal(firstDayOfQuarter({ year: 2026, quarter: 2 }), "2026-04-01");
  equal(lastDayOfQuarter({ year: 2026, quarter: 1 }), "2026-03-31");
  equal(lastDayOfQuarter({ year: 2026, quarter: 4 }), "2026-12-31");
  equal(quarterBefore({ year: 2026, quarter: 1 }), { year: 2025, quarter: 4 });
  equal(quarterName({ year: 2026, quarter: 4 }), "Q4 2026");
});

test("a report can be started for this quarter and the one before, unless it has one", () => {
  equal(quartersToDraft("2026-12-22", []), [
    { year: 2026, quarter: 4 },
    { year: 2026, quarter: 3 },
  ]);

  equal(quartersToDraft("2026-12-22", [{ year: 2026, quarter: 3 }]), [{ year: 2026, quarter: 4 }]);
  equal(quartersToDraft("2026-02-10", [{ year: 2026, quarter: 1 }]), [{ year: 2025, quarter: 4 }]);
});

/* The tests are nested in one block so they run one after another: they
   share the hooks that configure() sets. */
test("metrics-investors", () => {
  test("every page and rpc function refuses when the app passed no authorize hook", async () => {
    configure({}, { numbers: burningNumbers });

    const calls = [
      () => loadReports(NO_PARAMS, RES),
      () => loadReport(requestFor("none"), RES),
      () => loadInvestorHome(NO_PARAMS, RES),
      () => startReport(Q1),
      () => saveReportSections("none", { highlights: null, lowlights: null, asks: null }),
      () => publishDraft("none", { highlights: null, lowlights: null, asks: null }),
    ];

    for (const call of calls) {
      equal((await messageOf(call)).includes("pass an authorize function"), true);
    }

    equal(listReports().length, 0);
  });

  test("a hook that refuses Manage refuses the founder's page and every rpc function, and not a reader", async () => {
    configure({}, { authorize: () => {}, numbers: burningNumbers });

    const report = await publishReport(draftReport(Q1).id);

    configure({}, { authorize: refusing(MetricsInvestorsAction.Manage), numbers: burningNumbers });

    const sections = { highlights: "Text", lowlights: null, asks: null };

    equal(await messageOf(() => loadReports(NO_PARAMS, RES)), "refused");
    equal(await messageOf(() => startReport(Q2)), "refused");
    equal(await messageOf(() => saveReportSections(report.id, sections)), "refused");
    equal(await messageOf(() => publishDraft(report.id, sections)), "refused");

    // Reading is another action, and it is allowed.
    equal(await messageOf(() => loadReport(requestFor(report.id), RES)), "");
    equal(await messageOf(() => loadInvestorHome(NO_PARAMS, RES)), "");
  });

  test("a hook that refuses Read refuses the report and the investor's home, and not the founder's rpc", async () => {
    configure({}, { authorize: refusing(MetricsInvestorsAction.Read), numbers: burningNumbers });

    const report = startReport(Q1);

    equal(await messageOf(() => loadReport(requestFor(report.id), RES)), "refused");
    equal(await messageOf(() => loadInvestorHome(NO_PARAMS, RES)), "refused");
    equal(await messageOf(() => loadReports(NO_PARAMS, RES)), "");
  });

  test("an async authorize hook that refuses is waited for by every page and rpc function", async () => {
    configure({}, { authorize: () => {}, numbers: burningNumbers });

    const report = draftReport(Q1);

    configure({}, {
      authorize: async () => {
        await Promise.resolve();

        throw new Error("refused after a wait");
      },
      numbers: async (quarter) => burningNumbers(quarter),
    });

    const sections = { highlights: "Text", lowlights: null, asks: null };

    const calls = [
      () => loadReports(NO_PARAMS, RES),
      () => loadReport(requestFor(report.id), RES),
      () => loadInvestorHome(NO_PARAMS, RES),
      () => startReport(Q2),
      () => saveReportSections(report.id, sections),
      () => publishDraft(report.id, sections),
    ];

    for (const call of calls) {
      equal(await messageOf(call), "refused after a wait");
    }

    // Nothing was written: no second report, no section, no publication.
    equal(listReports().length, 1);
    equal(findReport(report.id)?.highlights, null);
    equal(findReport(report.id)?.status, ReportStatus.Draft);
  });

  test("an async hook that refuses only Manage hides a draft from the reader", async () => {
    configure({}, { authorize: () => {}, numbers: burningNumbers });

    const draft = draftReport(Q1);

    configure({}, {
      authorize: async (action) => {
        await Promise.resolve();

        if (action === MetricsInvestorsAction.Manage) {
          throw new Error("refused after a wait");
        }
      },
      numbers: async (quarter) => burningNumbers(quarter),
    });

    equal(await errorNameOf(() => loadReport(requestFor(draft.id), RES)), "NotFoundError");
  });

  test("a report starts as a draft with no section, and a quarter has one report", () => {
    configure({}, { authorize: () => {}, numbers: burningNumbers });

    const first = draftReport(Q1);

    equal(first.status, ReportStatus.Draft);
    equal(first.publishedAt, null);
    equal(first.snapshot, null);
    equal([first.highlights, first.lowlights, first.asks], [null, null, null]);

    // The same quarter again is the same report.
    equal(draftReport(Q1).id, first.id);
    equal(listReports().length, 1);
  });

  test("a quarter that is not a quarter, or has not begun, is refused", async () => {
    equal(await errorNameOf(() => draftReport({ year: 2026, quarter: 5 })), "ValidationError");
    equal(await errorNameOf(() => draftReport({ year: 2026, quarter: 0 })), "ValidationError");

    const nextYear = new Date().getUTCFullYear() + 1;

    equal(await errorNameOf(() => draftReport({ year: nextYear, quarter: 1 })), "ValidationError");
    equal(listReports().length, 0);
  });

  test("the table refuses a second report for a quarter", async () => {
    draftReport(Q1);

    const again = await messageOf(() => {
      db.query`
        insert into metricsInvestors.reports (
          year,
          quarter
        ) values (
          2026,
          1
        )
      `;
    });

    equal(again !== "", true);
  });

  test("the table refuses a quarter number outside 1 to 4", async () => {
    const outside = await messageOf(() => {
      db.query`
        insert into metricsInvestors.reports (
          year,
          quarter
        ) values (
          2026,
          5
        )
      `;
    });

    equal(outside !== "", true);
  });

  test("the table refuses a published report with no numbers", async () => {
    const report = draftReport(Q1);

    const bare = await messageOf(() => {
      db.query`
        update metricsInvestors.reports
        set
          status = ${ReportStatus.Published}::metricsInvestors.reportStatus,
          publishedAt = now()
        where id = ${report.id}
      `;
    });

    equal(bare !== "", true);
  });

  test("the written sections are saved trimmed, and an empty one is stored as none", () => {
    const report = draftReport(Q1);

    const saved = saveSections(report.id, {
      highlights: "  Revenue grew 20%.\nTwo hires started.  ",
      lowlights: "   ",
      asks: null,
    });

    equal(saved.highlights, "Revenue grew 20%.\nTwo hires started.");
    equal(saved.lowlights, null);
    equal(saved.asks, null);
    equal(findReport(report.id)?.highlights, "Revenue grew 20%.\nTwo hires started.");
  });

  test("publishing stores the numbers, and the published report never changes", async () => {
    configure({}, { authorize: () => {}, numbers: burningNumbers });

    const draft = draftReport(Q1);

    // A draft reads the numbers live.
    equal(reportNumbers(draft).cashCents, 60000000);

    const publishedAt = new Date("2026-04-14T16:00:00Z");
    const published = await publishReport(draft.id, publishedAt);

    equal(published.status, ReportStatus.Published);
    equal(published.publishedAt?.toISOString(), publishedAt.toISOString());
    equal(published.snapshot, burningNumbers(Q1));

    // The books change afterwards. The report still shows what was published.
    configure({}, { authorize: () => {}, numbers: growingNumbers });

    const stored = findReport(draft.id) as Report;

    equal(reportNumbers(stored), burningNumbers(Q1));
    equal(reportNumbers(stored).runway, { state: RunwayState.Burning, months: 6, runsOutOn: "2026-09-30" });

    // Its sections can no longer be written.
    const refused = await errorNameOf(() => saveSections(draft.id, { highlights: "Late", lowlights: null, asks: null }));

    equal(refused, "ValidationError");
    equal(findReport(draft.id)?.highlights, null);
  });

  test("onPublished is called once with the published report, in the publishing transaction", async () => {
    const seen: Report[] = [];
    let storedStatusInHook = "";

    configure({}, {
      authorize: () => {},
      numbers: burningNumbers,
      onPublished: (report) => {
        seen.push(report);
        storedStatusInHook = findReport(report.id)?.status ?? "";
      },
    });

    const draft = draftReport(Q1);

    await publishReport(draft.id);
    await publishReport(draft.id);

    equal(seen.length, 1);
    equal(seen[0].id, draft.id);
    equal(seen[0].status, ReportStatus.Published);
    equal(storedStatusInHook, ReportStatus.Published);
  });

  test("publishDraft saves the sections and publishes in one call", async () => {
    configure({}, { authorize: () => {}, numbers: burningNumbers });

    const draft = startReport(Q1);
    const published = await publishDraft(draft.id, { highlights: "Revenue grew 20%.", lowlights: null, asks: "Introductions." });

    equal(published.status, ReportStatus.Published);
    equal(published.highlights, "Revenue grew 20%.");
    equal(published.asks, "Introductions.");
  });

  test("a draft is not found for a reader who cannot manage, and a published report is", async () => {
    configure({ path: "/founder", investorPath: "/in" }, { authorize: () => {}, numbers: burningNumbers });

    const draft = draftReport(Q2);
    const published = await publishReport(draftReport(Q1).id);

    // The founder sees both, and the link back leads to the founder's page.
    equal(loadReport(requestFor(draft.id), RES).report.status, ReportStatus.Draft);
    equal(loadReport(requestFor(published.id), RES).backPath, "/founder");

    configure(
      { path: "/founder", investorPath: "/in" },
      { authorize: refusing(MetricsInvestorsAction.Manage), numbers: burningNumbers },
    );

    equal(await errorNameOf(() => loadReport(requestFor(draft.id), RES)), "NotFoundError");
    equal(await errorNameOf(() => loadReport(requestFor("not an id"), RES)), "NotFoundError");

    const data = loadReport(requestFor(published.id), RES);

    equal(data.backPath, "/in");
    equal(data.title, "Q1 2026 Investor Report");
  });

  test("the report page writes the numbers, the income statement and the sections", async () => {
    configure({ company: "Northwind" }, { authorize: () => {}, numbers: burningNumbers });

    const draft = draftReport(Q1);

    saveSections(draft.id, { highlights: "Revenue grew 20%.\nTwo hires started.", lowlights: "Churn rose.", asks: null });
    await publishReport(draft.id, new Date("2026-04-14T16:00:00Z"));

    const page = new ReportPage({ data: loadReport(requestFor(draft.id), RES) }).toHtml();

    equal(page.includes("Q1 2026 Investor Report"), true);
    equal(page.includes("Northwind"), true);
    equal(page.includes("Published Apr 14, 2026"), true);
    equal(page.includes("$600,000"), true);
    equal(page.includes("6 months"), true);
    equal(page.includes("Cash runs out on Sep 30, 2026"), true);
    equal(page.includes("$42,000"), true);
    equal(page.includes("+20.0% over the quarter"), true);
    equal(page.includes("2.5%"), true);
    equal(page.includes("-$280,000"), true);
    equal(page.includes("<p>Revenue grew 20%.</p>"), true);
    equal(page.includes("<p>Two hires started.</p>"), true);
    equal(page.includes("<p>Churn rose.</p>"), true);
    equal(page.includes("Not written yet."), true);
    equal(page.includes("Not burning"), false);
  });

  test("the report of a company whose cash grows says it is not burning", async () => {
    configure({}, { authorize: () => {}, numbers: growingNumbers });

    const draft = draftReport(Q1);
    const page = new ReportPage({ data: loadReport(requestFor(draft.id), RES) }).toHtml();

    equal(page.includes("Not burning"), true);
    equal(page.includes("Cash grew by $40,000 a month"), true);
    equal(page.includes("Cash runs out on"), false);
    equal(page.includes("Draft"), true);
  });

  test("the investor's home lists the published reports and today's numbers, and no draft", async () => {
    configure({ investorPath: "/in" }, { authorize: () => {}, numbers: growingNumbers });

    const published = await publishReport(draftReport(Q1).id, new Date("2026-04-14T16:00:00Z"));
    const draft = draftReport(Q2);
    const data = loadInvestorHome(NO_PARAMS, RES);

    equal(data.reports.map((report) => report.id), [published.id]);
    equal(data.today.cashCents, 72000000);

    const page = new InvestorHomePage({ data }).toHtml();

    equal(page.includes(`/in/reports/${published.id}`), true);
    equal(page.includes(draft.id), false);
    equal(page.includes("Published Apr 14, 2026"), true);
    equal(page.includes("$720,000"), true);
  });

  test("the founder's page lists every report, the newest quarter first, with each draft to write", async () => {
    configure({ path: "/founder" }, { authorize: () => {}, numbers: burningNumbers });

    await publishReport(draftReport(Q1).id);

    const draft = draftReport(Q2);

    saveSections(draft.id, { highlights: "A strong quarter for renewals.", lowlights: null, asks: null });

    const data = loadReports(NO_PARAMS, RES);

    equal(data.reports.map((report) => report.name), ["Q2 2026", "Q1 2026"]);
    equal(data.reports.map((report) => report.status), [ReportStatus.Draft, ReportStatus.Published]);

    const page = new ReportsPage({ data }).toHtml();

    equal(page.includes("Q2 2026 report"), true);
    equal(page.includes("A strong quarter for renewals."), true);
    equal(page.includes(`/founder/${draft.id}`), true);
    equal(page.includes("Publish"), true);
  });
});
