![A quarterly investor report: cash, runway, monthly recurring revenue and paying customers, the founder's highlights, lowlights and asks, and the income statement.](.github/investor-reports.png)

# @elements/investor-reports

Quarterly reports for a company's investors, and the cap table. A report has
the financial statements of the quarter, the cap table and one written
update. The founder drafts and publishes it, and an investor signs in and
reads the published reports. The app passes one function that returns the
statements from its books and one that returns the headline numbers.

Install [Elements](https://elements.dev), then add this package to your app:

```bash Terminal
elements install @elements/investor-reports
```

Or tell your agent to add `@elements/investor-reports` to your app.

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

`company` is the name written at the top of a report. Configuration has the
other key, which has a default.

### Setup

```ts setup/packages.ts
import config from "#config";
import * as auth from "@elements/auth";
import * as investorReports from "@elements/investor-reports";
import { InvestorReportsAction } from "@elements/investor-reports/models";
import { reportNumbers, reportStatements } from "#app/shared/reports";

function authorize(action: InvestorReportsAction): boolean {
  const roles = auth.requireUser().roles;

  switch (action) {
    case InvestorReportsAction.Manage:
      return roles.includes("owner");

    case InvestorReportsAction.Read:
      return roles.includes("owner") || roles.includes("investor");

    default:
      return false;
  }
}

investorReports.configure(config.investorReports, {
  authorize,
  numbers: reportNumbers,
  statements: reportStatements,
});
```

`authorize`, `numbers` and `statements` are required: with no `authorize`
every page refuses, and a draft throws without the other two.
`auth.requireUser` reads the signed-in user with their roles from the app's
users table. Hooks below has `app/shared/reports.ts`.

### Routes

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
import "./style.css";
import type { ReportsData } from "@elements/investor-reports/pages/reports";
import { Reports } from "@elements/investor-reports/pages/reports/template";

<html lang="en" (
  data: ReportsData,
)>
  <head><title>{data.title}</title></head>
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

```css app/pages/reports/list/style.css
@import "#app/shared/styles/page.css";
```

The report page is the same three files with `load`, `ReportData` and
`<Report {data} links={{ back: "/reports" }} />`. Its `load` reads the
`:id` segment, a UUID. Pages has the cap table page and the investor home,
with the `links` of each.

### Menu

| Path | Label | Icon |
|---|---|---|
| `/reports` | Reports | `share` |

### Hooks

An app with no ledger and no metrics package returns figures of zero. An
amount is an integer of cents. A statement's list holds lines of
`{ label, cents }`, and `cashFlow.sections` holds
`{ label, lines, totalCents }`.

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

The saas scaffold fills `statements` from `@elements/accounting-ledger` and
`numbers` from `@elements/metrics-cash` and `@elements/metrics-saas`:
`elements scaffold show saas` describes that app. The optional hooks are
`currentUserId`, `users` and `onPublished`: see Hooks. Publishing emails
nobody unless the app sends from `onPublished`: see Emails.

## Exports

Each is imported from `@elements/investor-reports`.

| Function | Result | Access |
|---|---|---|
| `pageReports(page?, status?, pageSize?)` | `{ reports, total, page, pageSize }`, the newest quarter first, `PAGE_SIZE` (25) to a page. `ReportStatus.Published` keeps the reports an investor reads. | the caller authorizes |
| `newestDraft()` | The draft of the newest quarter that has one, or undefined. | the caller authorizes |
| `findReport(id)`, `findReportOfQuarter(quarter)` | The report, or undefined. | the caller authorizes |
| `draftReport(quarter)` | Starts the report of a quarter as a draft. A quarter that has a report returns that report. | the caller authorizes |
| `saveUpdate(id, text)` | Saves the written update of a draft, at most 20,000 characters. Refuses a published report. | the caller authorizes |
| `publishReport(id, publishedAt?)` | Checks that the statements tie, stores the snapshot, marks the report published and calls `onPublished`, in one database transaction. Throws `ValidationError` with the sentences of `statementProblems` when they do not tie. No function changes a published report or makes it a draft again. | the caller authorizes |
| `reportPublishedData(report)` | The data `onPublished` was given, for an app that sends the email again. Refuses a draft. | the caller authorizes |
| `liveSnapshot(quarter)` | The numbers and statements from the hooks and the cap table as they are now. | the caller authorizes |
| `reportContent(report)` | The snapshot of a published report, or `liveSnapshot` for a draft. | the caller authorizes |
| `statementProblems(statements)` | One sentence for each rule the statements break. Total assets equal liabilities plus equity. Closing cash equals opening cash plus each cash flow section's total. Each total equals the sum of its lines, gross profit is revenue less cost of sales, and net income is gross profit less operating expenses. | reads no data |
| `listShareClasses()`, `listHolders()`, `listHoldings()` | The rows of the cap table's three tables. | the caller authorizes |
| `pageHoldings(page?, pageSize?)` | `{ holdings, total, page, pageSize }`, the oldest issue first, each with `holderName` and `shareClassName`. | the caller authorizes |
| `addShareClass({ name, kind })`, `addHolder({ name, kind, userId? })` | Add a share class with a `ShareClassKind`, or a holder with a `HolderKind`. Refuse a name that is taken. | the caller authorizes |
| `saveHolding({ holderId, shareClassId, shares, issuedOn?, pricePerShareMicros?, id? })` | Adds a holding, or with an `id` changes that holding. `issuedOn` is text such as `"2026-03-01"`. | the caller authorizes |
| `deleteHolding(id)` | Deletes a holding. | the caller authorizes |
| `currentCapTable()` | The classes with the shares issued in each, the holders with their shares in each class, and the total. A percentage is of every share of every class, the option pool included. | the caller authorizes |
| `capTableOf(classes, holders, holdings)` | The cap table of the rows passed to it. | reads no data |
| `ownHoldingsOf(capTable, userId)` | The holdings of the holder linked to a user, one row for each class. | reads no data |
| `withoutUserIds(capTable)` | The cap table with every `userId` null. No page sends a `userId` to a browser. | reads no data |
| `currentReader()`, `rowFor(report, reader)`, `capTableFor(capTable, reader)` | A report as a page shows it to one reader. | the caller authorizes |
| `blocksOf(text)`, `spansOf(text)` | The blocks and spans of an update's Markdown: headings, paragraphs, bullet and numbered lists, bold, italic, code and links. A link is kept only when its address starts with `https://`, `http://` or `mailto:`. | reads no data |
| `microsOf(price)`, `priceOf(micros)` | A typed share price in millionths, and back. `microsOf("0.0001")` is `100`. | reads no data |
| `startReport`, `saveReportUpdate`, `publishDraft`, `createShareClass`, `createHolder`, `saveCapTableHolding`, `removeHolding` | The `@rpc` functions the pages call. Each asks `authorize(Manage)` first. | checks access itself |
| `pageQuery(page, edit?)` | The query that links to one page of a list, such as `?page=2`. | reads no data |
| `quarterOf`, `quarterBefore`, `quarterYearBefore`, `monthsOfQuarter`, `firstDayOfQuarter`, `lastDayOfQuarter`, `quarterName`, `quartersToDraft` | Quarter arithmetic. A `Quarter` is `{ year, quarter }`. | reads no data |

| Template import | Tag | Attributes |
|---|---|---|
| `@elements/investor-reports/templates/headline-numbers` | `<HeadlineNumbers>` | `numbers` |
| `@elements/investor-reports/templates/statement-table` | `<StatementTable>` | `label`, `unit`, `columns`, `rows` |
| `@elements/investor-reports/templates/update-text` | `<UpdateText>` | `text`, written as text, so a typed tag shows as characters |
| `@elements/investor-reports/templates/cap-table-view` | `<CapTableView>` | `capTable` |
| `@elements/investor-reports/templates/own-holdings` | `<OwnHoldings>` | `holdings` |

## Hooks

The package awaits each hook.

| Hook | Type | Meaning |
|---|---|---|
| `authorize` | `(action: InvestorReportsAction) => boolean \| Promise<boolean>` | Only `true` allows the action. The package asks it about a signed-in user. With nobody signed in the package throws an `AuthError` and does not call the hook. |
| `numbers` | `(quarter: Quarter) => ReportNumbers \| Promise<ReportNumbers>` | The headline numbers of a quarter as of its last day, or as of today for the running quarter. |
| `statements` | `(quarter: Quarter) => FinancialStatements \| Promise<FinancialStatements>` | The income statement, the balance sheet as of the quarter's last day, and the cash flow statement. |
| `currentUserId` | `() => string \| null \| Promise<string \| null>` | The id of the signed-in user, such as `auth.currentUser()?.id ?? null` with `@elements/auth`. The package finds the holder whose `userId` is that id and shows that reader their own holding. |
| `users` | `() => HolderUser[] \| Promise<HolderUser[]>` | The users the cap table page offers to link a holder to, each `{ id, name }`. `createHolder` links a holder to one of these users and to no other id. |
| `onPublished` | `(data: ReportPublishedData) => unknown` | Called inside the transaction that publishes a report. A throw leaves the report a draft. |

- `netBurnCents`, `mrrGrowthRate` and `customerChurnRate` are null when the
  app cannot work them out. A card then says the number is not known.
- `runway` is `{ value, detail, tone }`: the text of the Runway card such as
  `"14.2 months"`, the sentence under it, and `"good"`, `"bad"` or
  `"neutral"`. An app with `@elements/metrics-cash` returns
  `metricsCash.runwayTextOf(summary.runway, currency)`.
- `income.comparison` is the same quarter a year earlier, or the quarter
  before, or null.
- `cashFlow.sections` are the sections the app's books can state: operating,
  investing and financing, or cash in and cash out.

## Pages

Each page's `index.ts` exports `load` (default), the data type and the
`links` type. Its `/template` exports the tag, which takes `data` and
`links`.

| Import | Tag | Data | `links` | `load` asks |
|---|---|---|---|---|
| `@elements/investor-reports/pages/reports` | `<Reports>` | `ReportsData` | `report: (id: string) => string`, `capTable: string \| null` (null leaves the button out) | `Manage` |
| `@elements/investor-reports/pages/report` | `<Report>` | `ReportData` | `back: string` | `Read`. A draft is not found without `Manage`. |
| `@elements/investor-reports/pages/cap-table` | `<CapTable>` | `CapTableData` | `reports: string` | `Manage` |
| `@elements/investor-reports/pages/investor-home` | `<InvestorHome>` | `InvestorHomeData` | `report: (id: string) => string` | `Read` |

- An app with the investor home routes the report page a second time, such
  as `/investors/reports/:id`, in a page of the app that shows the package's
  page and passes `back: "/investors"`.
- `Read` allows both an investor and the founder, so an app's route for an
  investor's page checks the investor role before it calls `load`.
- A list holds 25 rows and reads the `page` query. The reports page reads
  `edit=<id>`, the draft to edit.
- A reader who is a holder sees their own holding on the investor home and
  on each report.
- The report page prints as a document, with no link back and no button.

## Configuration

`configure(opts?: InvestorReportsOptions, hooks?: InvestorReportsHooks): void`

| Option | Type | Default | Meaning |
|---|---|---|---|
| `company` | `string` | `""` | The company's name, written at the top of a report. |
| `capTableVisibility` | `"ownOnly"` or `"full"` | `"ownOnly"` | `ownOnly` shows a reader without `Manage` their own holding, and `load` returns `capTable: null`. `full` shows that reader every holder by name. `configure` throws for any other value. |

## Emails

The app sends the email. `onPublished` is given a `ReportPublishedData`:
`{ reportId, company, name, subject, publishedOn }`, with `name` such as
`"Q3 2026"` and `subject` `"<company> Q3 2026 Investor Report"`. The app
writes an `@email` template around `<ReportPublishedBody>` and a job that
sends it. `INVESTORS` stands for the addresses the app reads from its own
users.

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
`email()` called in the hook itself sends before the transaction commits.

## Permissions

| `InvestorReportsAction` | Allows |
|---|---|
| `Manage` | The reports page, the cap table page and every `@rpc` function. Seeing a draft on the report page. Seeing every holder when `capTableVisibility` is `ownOnly`. Seeing today's numbers on the investor home. |
| `Read` | The report page and the investor home. |

A reader with `Read` sees every published report: its numbers, its
statements and its written update. A report is published to all the app's
investors, so an app gives `Read` to the people who may read all of them.
The same reader sees their own holding, and the holders `capTableVisibility`
allows. Both actions need a signed-in user.

## Tables

Schema `investorReports`. Every table also has `id`, `createdAt` and
`updatedAt`.

| Table | Columns | Rules |
|---|---|---|
| `reports` | `year`, `quarter` (1 to 4), `publishedAt`, `status` (a `ReportStatus`), `updateText`, `snapshot jsonb` | `(year, quarter)` is unique. `status` is generated from `publishedAt`. `updateText` is Markdown of at most 20,000 characters (`UPDATE_TEXT_MAX`), or null. `snapshot` is a `ReportSnapshot` (a `version`, the statements, the cap table, the numbers), set for a published report and null for a draft. A published report shows the snapshot, never the live books. |
| `shareClasses` | `name`, `kind` (a `ShareClassKind`), `position` | `name` is unique without regard to case. |
| `holders` | `name`, `kind` (a `HolderKind`), `userId` | `name` is unique without regard to case. `userId` is the app's user who signs in as that holder, a UUID with no foreign key, unique. |
| `holdings` | `holderId`, `shareClassId`, `shares`, `issuedOn`, `pricePerShareMicros` | One issue of shares of one class to one holder. `shares` is a `bigint` above zero. Both ids are foreign keys with `on delete restrict`. The price is in millionths of one unit of the currency. |

## Values

| Column | TypeScript enum | Values |
|---|---|---|
| `reports.status` | `ReportStatus` | `draft`, `published` |
| `shareClasses.kind` | `ShareClassKind` | `common`, `preferred`, `optionPool` |
| `holders.kind` | `HolderKind` | `founder`, `investor`, `employee`, `pool` |

## Tests

`src/test.ts` and `src/rollback.test.ts` hold the package's tests.
