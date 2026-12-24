# @elements/investor-reports

Quarterly reports for a company's investors, and the cap table. A report of a
quarter has three parts: the financial statements of the quarter, the cap
table, and one written update. The founder drafts a report, writes the update
and publishes it. An investor signs in to the app and reads the published
reports. The package imports no other catalog package: the app passes one
function that returns the statements from its books and one that returns the
headline numbers.

## Integration

### Install

```bash Terminal
elements install @elements/investor-reports
```

### Config Keys

```jsoc config.jsoc
investorReports: {
  company: "Acme",
},
```

`company` is the name written at the top of a report. The other key has a
working default and is listed under "Configuration".

### Setup

```ts setup/packages.ts
import { session } from "@elements/app";
import config from "#config";
import * as investorReports from "@elements/investor-reports";
import { reportNumbers, reportStatements } from "#app/shared/reports";

investorReports.configure(config.investorReports, {
  authorize: () => session.isLoggedIn(),
  numbers: reportNumbers,
  statements: reportStatements,
});
```

This `authorize` lets every signed-in user draft and publish. An app whose
investors sign in returns `true` for `InvestorReportsAction.Manage` to the
founder alone. "Hooks" below has `app/shared/reports.ts`.

### Routes

These two pages work by themselves: the founder's reports page and the page
of one report.

```ts index.ts
import reports from "#app/pages/reports/list";
import report from "#app/pages/reports/report";

app.route("/reports", reports);
app.route("/reports/:id", report);
```

```ts app/pages/reports/list/index.ts
import { Request, Response } from "@elements/app";
import load from "@elements/investor-reports/pages/reports";
import html from "./template";

export default function route(req: Request, res: Response) {
  return new html({ data: load(req, res) });
}
```

```ehtml app/pages/reports/list/template.ehtml
import "#app/shared/styles/page.css";
import type { ReportsData } from "@elements/investor-reports/pages/reports";
import { Reports } from "@elements/investor-reports/pages/reports/template";

<html lang="en" (
  data: ReportsData,
)>
  <head>
    <title>{data.title}</title>
  </head>
  <body>
    <Reports
      {data}
      links={{
        report: (id: string) => `/reports/${id}`,
        capTable: null,
      }}
    />
  </body>
</html>
```

The report page is the same two files under `app/pages/reports/report`, with
`load` and `ReportData` from `@elements/investor-reports/pages/report` and
`<Report {data} links={{ back: "/reports" }} />` from its `/template`. The
id of a report is a UUID, and `load` reads it from the `:id` segment. The
other two pages:

- `app.route("/captable", capTable)`: `<CapTable>` from `pages/cap-table`,
  with `links={{ reports: "/reports" }}`. Its address replaces
  `capTable: null` on the reports page.
- `app.route("/investors", investorHome)`: `<InvestorHome>` from
  `pages/investor-home`, with
  ``links={{ report: (id: string) => `/investors/reports/${id}` }}``. The
  app routes the report page a second time at `/investors/reports/:id`, in a
  wrapper that passes `back: "/investors"`. It replaces no `null`.

### Menu

| Path | Label | Icon |
|---|---|---|
| `/reports` | Reports | `share` |

### Hooks

A draft reads its headline numbers from `numbers` and its three statements
from `statements`. An app with no ledger and no metrics package returns
figures of zero, as below. An amount is an integer of cents. A `Quarter` is
`{ year, quarter }`, such as `{ year: 2026, quarter: 3 }`. Each empty list
of a statement holds lines of `{ label, cents }`, and `cashFlow.sections`
holds `{ label, lines, totalCents }`.

```ts app/shared/reports.ts
import { firstDayOfQuarter, lastDayOfQuarter, quarterName } from "@elements/investor-reports/models";
import type { FinancialStatements, Quarter, ReportNumbers } from "@elements/investor-reports/models";

export function reportNumbers(quarter: Quarter): ReportNumbers {
  return {
    asOf: lastDayOfQuarter(quarter),
    currency: "USD",
    cashCents: 0,
    netBurnCents: null,
    runway: {
      value: "Not known",
      detail: "The app has no cash figures",
      tone: "neutral",
    },
    mrrCents: 0,
    mrrGrowthRate: null,
    payingCustomers: 0,
    customerChurnRate: null,
  };
}

export function reportStatements(quarter: Quarter): FinancialStatements {
  const from = firstDayOfQuarter(quarter);
  const to = lastDayOfQuarter(quarter);

  return {
    currency: "USD",
    income: {
      current: {
        label: quarterName(quarter),
        from,
        to,
        revenue: [],
        totalRevenueCents: 0,
        costOfSales: [],
        totalCostOfSalesCents: 0,
        grossProfitCents: 0,
        operatingExpenses: [],
        totalOperatingExpensesCents: 0,
        netIncomeCents: 0,
      },
      comparison: null,
    },
    balanceSheet: {
      asOf: to,
      assets: [],
      totalAssetsCents: 0,
      liabilities: [],
      totalLiabilitiesCents: 0,
      equity: [],
      totalEquityCents: 0,
    },
    cashFlow: {
      from,
      to,
      openingCashCents: 0,
      sections: [],
      netChangeCents: 0,
      closingCashCents: 0,
    },
  };
}
```

The saas scaffold fills `statements` from `@elements/accounting-ledger` in
`app/shared/investors/statements.ts` of the saas scaffold, and `numbers` from
`@elements/metrics-cash` and `@elements/metrics-saas` in
`app/shared/investors/numbers.ts` of the saas scaffold.

`currentUserId` finds the holder a reader is, for the reader's own holding.
Add it to the hooks of the `configure` call:

```ts setup/packages.ts
  currentUserId: () => (session.isLoggedIn() ? session.userId() : null),
```

Publishing a report emails nobody. `onPublished` is the hook in which the
app sends the email to its investors, and "Emails" has the template, the job
and the hook.

`elements scaffold show saas` describes the saas scaffold, which uses this
package in `setup/packages.ts` and
`app/pages/investor-reports/reports/template.ehtml`.

## Exports

| Function | What it does |
|---|---|
| `pageReports(page?, status?, pageSize?)` | One page of the reports, the newest quarter first: `{ reports, total, page, pageSize }`. With `ReportStatus.Published`, the reports an investor reads. A page holds `PAGE_SIZE` (25) rows unless `pageSize` says otherwise. |
| `newestDraft()` | The draft of the newest quarter that has one, or undefined. |
| `findReport(id)`, `findReportOfQuarter(quarter)` | The report with an id, or of a quarter, or undefined. |
| `draftReport(quarter)` | Starts the report of a quarter as a draft. A quarter that has a report returns that report. |
| `saveUpdate(id, text)` | Saves the written update of a draft. A published report is refused. |
| `publishReport(id, publishedAt?)` | Checks that the statements tie, stores the snapshot, marks the report published and calls `onPublished`, in one database transaction. It sends no email. No function changes a published report or makes it a draft again. |
| `reportPublishedData(report)` | What the email about a published report says. A draft is refused. |
| `liveSnapshot(quarter)` | The numbers and statements from the hooks and the cap table as they are now. |
| `reportContent(report)` | The snapshot of a published report, or `liveSnapshot` for a draft. |
| `statementProblems(statements)` | The sentences for what does not tie. |
| `listShareClasses()`, `listHolders()`, `listHoldings()` | The rows of the cap table's three tables. |
| `pageHoldings(page?, pageSize?)` | One page of the holdings, the oldest issue first, each with `holderName` and `shareClassName`: `{ holdings, total, page, pageSize }`. |
| `addShareClass(input)`, `addHolder(input)` | Add a share class, from `{ name, kind }` with a `ShareClassKind`, or a holder, from `{ name, kind, userId? }` with a `HolderKind`. A name that is taken is refused. |
| `saveHolding(input)` | Adds a holding, or with an `id` changes that holding. `input` is `{ holderId, shareClassId, shares, issuedOn?, pricePerShareMicros?, id? }`, with `issuedOn` as `"2026-03-01"`. |
| `deleteHolding(id)` | Deletes a holding. |
| `currentCapTable()` | The cap table as the holdings stand now: the classes in their order with the shares issued in each, the holders with their shares in each class, and the total. A percentage is the shares as a fraction of every share of every class, the option pool's shares included. |
| `capTableOf(classes, holders, holdings)` | The cap table of the rows passed to it. |
| `ownHoldingsOf(capTable, userId)` | What the holder linked to a user holds, one row for each class. |
| `withoutUserIds(capTable)` | The cap table with every `userId` set to null. No page sends a holder's `userId` to a browser. |
| `currentReader()`, `rowFor(report, reader)`, `capTableFor(capTable, reader)` | A report as a page shows it to one reader. |
| `blocksOf(text)`, `spansOf(text)` | The blocks and spans of an update's Markdown: headings (`#`, `##`, `###`), paragraphs, bullet lists, numbered lists, `**bold**`, `*italic*`, `` `code` `` and links. A link is kept only when its address starts with `https://`, `http://` or `mailto:`. |
| `microsOf(price)`, `priceOf(micros)` | A typed share price in millionths, and back. `microsOf("0.0001")` is `100`. |
| `startReport`, `saveReportUpdate`, `publishDraft`, `createShareClass`, `createHolder`, `saveCapTableHolding`, `removeHolding` | The rpc functions the pages call. Each calls `authorize(Manage)` first. |
| `pageQuery(page, edit?)` | The link to one page of a list, a query such as `?page=2`, exported from `./models`. |
| `quarterOf`, `quarterBefore`, `quarterYearBefore`, `monthsOfQuarter`, `firstDayOfQuarter`, `lastDayOfQuarter`, `quarterName`, `quartersToDraft` | Quarter arithmetic, exported from `./models`. |

| Template import | Tag | Attributes |
|---|---|---|
| `@elements/investor-reports/templates/headline-numbers` | `<HeadlineNumbers>` | `numbers` |
| `@elements/investor-reports/templates/statement-table` | `<StatementTable>` | `label`, `unit`, `columns`, `rows` |
| `@elements/investor-reports/templates/update-text` | `<UpdateText>` | `text`. It writes every character of the update as text, so a tag typed into an update is shown as the characters typed. |
| `@elements/investor-reports/templates/cap-table-view` | `<CapTableView>` | `capTable` |
| `@elements/investor-reports/templates/own-holdings` | `<OwnHoldings>` | `holdings` |

## Hooks

The package waits for each hook, so a hook can query the database.

| Hook | Type | What it does |
|---|---|---|
| `authorize` | `(action: InvestorReportsAction) => boolean \| Promise<boolean>` | Returns `true` to allow the action. `false`, no return value or a throw refuses. With no `authorize` passed, every page and rpc function refuses. A hook may throw `AuthError` so a person who is not signed in is sent to sign in. |
| `numbers` | `(quarter: Quarter) => ReportNumbers \| Promise<ReportNumbers>` | Returns the headline numbers of a quarter as of its last day, or as of today for the quarter that is running. With none passed, a page that shows a draft and the investor home throw. |
| `statements` | `(quarter: Quarter) => FinancialStatements \| Promise<FinancialStatements>` | Returns the income statement, the balance sheet and the cash flow statement of a quarter from the app's books. With none passed, a page that shows a draft throws. |
| `currentUserId` | `() => string \| null \| Promise<string \| null>` | Returns the id of the signed-in user. The package finds the holder whose `userId` is that id. |
| `users` | `() => HolderUser[] \| Promise<HolderUser[]>` | Returns the users the cap table page offers to link a holder to, each as `{ id, name }`. With none passed, the page offers no user. |
| `onPublished` | `(data: ReportPublishedData) => unknown` | Called when a report is published, inside the database transaction that publishes it, with what the email about the report says. The package sends no email: the app sends it from this hook, with `email()` of `@elements/app` or with `@elements/email`, as "Emails" shows. A throw leaves the report a draft. |

`ReportNumbers`:

- `netBurnCents`, `mrrGrowthRate` and `customerChurnRate` are null when the
  app cannot work them out, such as a burn before the first complete month.
  A card writes under a null number that the number is not known.
- `runway` is `{ value, detail, tone }`. `value` is the number the Runway
  card shows, such as `"14.2 months"`. `detail` is the sentence under the
  number. `tone` is `"good"`, `"bad"` or `"neutral"`. The report draws the
  three values as they are. An app that installs `@elements/metrics-cash`
  returns `metricsCash.runwayTextOf(summary.runway, currency)`.

`FinancialStatements`:

- `income.current` is the `IncomePeriod` of the quarter. `income.comparison`
  is the same quarter a year earlier, or the quarter before when the books
  do not go back a year, or null.
- `balanceSheet` is as of the last day of the quarter.
- `cashFlow.sections` are the sections the app's books can state: operating,
  investing and financing activities, or cash in and cash out.
- `statementProblems(statements)` returns one sentence for each rule the
  statements break. Total assets equal total liabilities plus total equity.
  Closing cash equals opening cash plus the total of each cash flow section.
  Each total equals the sum of its lines, gross profit equals revenue less
  cost of sales, and net income equals gross profit less operating expenses.
- The reports page and the preview of a draft show the sentences, and
  `publishReport` throws a `ValidationError` with them, so the report stays
  a draft.

## Pages

Each page's template takes `data` and `links`, and both types are exported
from the page's `index.ts`.

| Folder | Tag | Data type | `load` checks |
|---|---|---|---|
| `pages/reports` | `<Reports>` | `ReportsData` | `Manage`. The `edit` query names the draft to edit, and `page` the page of the list. |
| `pages/report` | `<Report>` | `ReportData` | `Read`. A draft is not found without `Manage`. The route has an `:id` segment. |
| `pages/cap-table` | `<CapTable>` | `CapTableData` | `Manage`. The `page` query names the page of the holdings. |
| `pages/investor-home` | `<InvestorHome>` | `InvestorHomeData` | `Read`. The `page` query names the page of the published reports. |

| `links` type | Member | What the app gives |
|---|---|---|
| `ReportsLinks` | `report: (id: string) => string` | The address of the page of the report with the id. The page opens it after a publish. |
| `ReportsLinks` | `capTable: string \| null` | The address of the cap table page. With `null` the page has no "Cap table" button. |
| `ReportLinks` | `back: string` | The address of the list the reader came from: the reports page for the founder, the investor's home for an investor. |
| `CapTableLinks` | `reports: string` | The address of the founder's reports page. |
| `InvestorHomeLinks` | `report: (id: string) => string` | The address of the investor's page of the report with the id. |

- Each list reads one page of 25 rows, and the links to the other pages are
  a query such as `?page=2`. The link that opens another draft on the
  reports page is `?edit=<id>`.
- The heading of each page is the `title` its `load` returns. An app that
  names a page differently sets `data.title` in its route.
- The reports page reads the books for one draft: the draft being edited.
  The list shows the stored numbers of each published report.
- A reader who is a holder sees their own holding on the investor home and
  on each report. With `capTableVisibility` `ownOnly`, the data `load`
  returns to a reader without `Manage` has `capTable: null`.
- `Read` allows both an investor and the founder, so an app's route for an
  investor's page checks the investor role before it calls `load`.
- The report page prints as a document: its stylesheet leaves the link back
  and the print button off the paper.
- The editor's "Add headings" button adds `## Highlights`, `## Lowlights`
  and `## Asks` to the update.
- A statement writes an amount with two decimal places and no currency
  sign, and an amount below zero in parentheses: `(1,234.56)`.

## Configuration

`configure(opts?: InvestorReportsOptions, hooks?: InvestorReportsHooks): void`

| Option | Type | Default | What it sets |
|---|---|---|---|
| `company` | `string` | `""` | The company's name, written at the top of a report. |
| `capTableVisibility` | `"full"` or `"ownOnly"` | `"full"` | What a reader who cannot manage sees of the cap table. `full` shows every holder by name. `ownOnly` shows the reader's own holding and no other holder. `configure` throws for any other value. |

## Emails

The package sends no email. It exports `<ReportPublishedBody>`, the body of
the email about a published report, and calls `onPublished` with a
`ReportPublishedData`: `{ reportId, company, name, subject, publishedOn }`.
`name` is the quarter, `"Q3 2026"`, and `subject` is
`"<company> Q3 2026 Investor Report"`. Sending needs no email package. The
app writes an `@email` template that holds the body, and a job that makes
the link from `getAppUrl()`, its own route and `data.reportId` and calls
`email()` of `@elements/app` for each investor's address. `INVESTORS` stands
for the addresses the app reads from its own users.

```ehtml app/emails/report-published/index.ehtml
import type { ReportPublishedData } from "@elements/investor-reports/models";
import { ReportPublishedBody } from "@elements/investor-reports/emails/published/template";

/** @email */
<html lang="en" (
  data: ReportPublishedData,
  url: string,
)>
  <body>
    <ReportPublishedBody {data} {url} />
  </body>
</html>
```

```ts app/jobs/send-report-published.ts
import { Job, email, getAppUrl } from "@elements/app";
import type { ReportPublishedData } from "@elements/investor-reports/models";
import ReportPublishedEmail from "#app/emails/report-published";

const INVESTORS = ["ada@example.com"];

export class SendReportPublishedJob extends Job<ReportPublishedData> {
  run() {
    const data = this.fields;
    const url = `${getAppUrl()}/investors/reports/${data.reportId}`;

    for (const to of INVESTORS) {
      email({ to, subject: data.subject, body: new ReportPublishedEmail({ data, url }) });
    }
  }
}
```

```ts setup/packages.ts
  onPublished: (data) => {
    new SendReportPublishedJob(data).schedule();
  },
```

The hook schedules a job because the job is a row of the publishing
transaction, so the email is sent only when the report is published.
`email()` called in the hook itself sends before the transaction commits. In
development the `config.jsoc` of a new app sets `email.live` to `false`, so
Elements sends no email and writes each email, with its link, to the log of
the job worker, which `elements logs -service job` prints.

A real app sends it with `@elements/email`, which adds a layout, a record of
each message and a suppression list. The saas scaffold does, in
`app/jobs/send-report-published.ts` of the saas scaffold.
`reportPublishedData(report)` returns the same data for an app that sends the
email again.

## Permissions

| `InvestorReportsAction` | Guards |
|---|---|
| `Manage` | The `load` of the reports page and of the cap table page, `startReport`, `saveReportUpdate`, `publishDraft`, `createShareClass`, `createHolder`, `saveCapTableHolding`, `removeHolding`. Seeing a draft on the report page. Seeing every holder when `capTableVisibility` is `ownOnly`. |
| `Read` | The `load` of the report page and of the investor home. |

## Tables

Schema `investorReports`. Every table also has `id`, `createdAt` and
`updatedAt`.

| Table | Columns |
|---|---|
| `reports` | `year`, `quarter` (1 to 4), `publishedAt`, `status` (`reportStatus`, generated), `updateText`, `snapshot jsonb` |
| `shareClasses` | `name`, `kind` (`shareClassKind`), `position` |
| `holders` | `name`, `kind` (`holderKind`), `userId` |
| `holdings` | `holderId`, `shareClassId`, `shares`, `issuedOn`, `pricePerShareMicros` |

- One report a quarter: `(year, quarter)` is unique.
- `status` is generated from `publishedAt`: `published` when the report has
  the time it was published, `draft` when it has none.
- `updateText` is the written update as Markdown, null until the founder
  writes it.
- `snapshot` holds a published report as of publication, in the form of
  `ReportSnapshot`: a `version`, the statements, the cap table and the
  headline numbers. A published report shows this copy and never the live
  books or the live cap table. A check keeps `snapshot` set for a published
  report and null for a draft.
- A share class name and a holder name are each unique without regard to case.
- `holders.userId` is the id of the app's user who signs in as that holder,
  a UUID with no foreign key. One user is linked to at most one holder.
- A holding is one issue of shares of one class to one holder. `shares` is a
  `bigint` above zero. `holderId` and `shareClassId` are foreign keys with
  `on delete restrict`.
- `pricePerShareMicros` is the price of one share in millionths of one unit
  of the currency, in a `bigint`. No percentage is stored.

## Enums

| Postgres type | TypeScript `enum` | Values |
|---|---|---|
| `investorReports.reportStatus` | `ReportStatus` | `draft`, `published` |
| `investorReports.shareClassKind` | `ShareClassKind` | `common`, `preferred`, `optionPool` |
| `investorReports.holderKind` | `HolderKind` | `founder`, `investor`, `employee`, `pool` |

## Tests

`src/test.ts` checks quarter arithmetic, the statement rules, the cap table
by hand calculation, the update's Markdown, each `authorize` answer for each
page and rpc function, the constraints of each table, publishing and its
snapshot, what an investor sees for each `capTableVisibility`, and that
every link of a page comes from its `links`. `src/rollback.test.ts` checks
that a throw from `onPublished` leaves the report a draft with no snapshot.
