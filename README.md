# @elements/investor-reports

Quarterly reports for a company's investors, and the cap table. A report of a
quarter has three parts: the financial statements of the quarter, the cap
table, and one written update. The founder drafts a report, writes the update
and publishes it. An investor signs in to the app and reads the published
reports. The package imports no other catalog package: the app passes one
function that returns the statements from its books and one that returns the
headline numbers.

## Tables

Schema `investorReports`.

| Table | Columns |
|---|---|
| `reports` | `id`, `createdAt`, `updatedAt`, `year`, `quarter` (1 to 4), `publishedAt`, `status` (`reportStatus`, generated), `updateText`, `snapshot jsonb` |
| `shareClasses` | `id`, `createdAt`, `updatedAt`, `name`, `kind` (`shareClassKind`), `position` |
| `holders` | `id`, `createdAt`, `updatedAt`, `name`, `kind` (`holderKind`), `userId` |
| `holdings` | `id`, `createdAt`, `updatedAt`, `holderId`, `shareClassId`, `shares`, `issuedOn`, `pricePerShareMicros` |

- One report a quarter: `(year, quarter)` is unique.
- `status` is generated from `publishedAt`: `published` when the report has
  the time it was published, `draft` when it has none. No code writes it.
- `updateText` is the written update as Markdown. It is null until the
  founder writes it.
- `snapshot` holds a published report as of publication, in the form of
  `ReportSnapshot`: a `version`, the statements, the cap table and the
  headline numbers. A published report shows this copy and never the live
  books or the live cap table. A check keeps `snapshot` set for a published
  report and null for a draft.
- A share class name and a holder name are each unique without regard to case.
- `holders.userId` is the id of the app's user who signs in as that holder.
  It has no foreign key, because the app's users are in another package. One
  user is linked to at most one holder.
- A holding is one issue of shares of one class to one holder. `shares` is a
  `bigint` above zero. `holderId` and `shareClassId` are foreign keys with
  `on delete restrict`.
- `pricePerShareMicros` is the price of one share in millionths of one unit
  of the currency, in a `bigint`, so a price is exact to six decimal places.
  A founder's share issued at $0.0001 is `100`. `microsOf("0.0001")` returns
  `100` and `priceOf(100)` returns `"0.0001"`.
- No percentage is stored. `capTableOf` computes each percentage from the
  holdings when the cap table is read.

| Postgres type | TypeScript `enum` | Values |
|---|---|---|
| `investorReports.reportStatus` | `ReportStatus` | `draft`, `published` |
| `investorReports.shareClassKind` | `ShareClassKind` | `common`, `preferred`, `optionPool` |
| `investorReports.holderKind` | `HolderKind` | `founder`, `investor`, `employee`, `pool` |

## Configure

```ts
// setup/packages.ts
import * as investorReports from "@elements/investor-reports";
import { InvestorReportsAction } from "@elements/investor-reports/models";

investorReports.configure(config.investorReports, {
  authorize: (action) => {
    switch (action) {
      case InvestorReportsAction.Manage:
        return isFinance();

      case InvestorReportsAction.Read:
        return isFinance() || isInvestor();
    }
  },
  numbers: reportNumbers,
  statements: reportStatements,
  currentUserId: () => currentUser()?.id ?? null,
  users: investorUsers,
  onPublished: (report) => queueReportEmail(report),
});
```

Options, from the app's `config.jsoc`:

| Option | Type | Default | What it sets |
|---|---|---|---|
| `path` | `string` | `"/investor-reports"` | Where the app routes the founder's pages. The reports page is at `<path>/reports`, one report at `<path>/reports/<id>` and the cap table at `<path>/cap-table`. |
| `investorPath` | `string` | `"/investors"` | Where the app routes the investor's home. An investor reads one report at `<investorPath>/reports/<id>`. |
| `company` | `string` | `""` | The company's name, written at the top of a report. |
| `capTableVisibility` | `"full"` or `"ownOnly"` | `"full"` | What a reader who cannot manage sees of the cap table. `full` shows every holder by name. `ownOnly` shows the reader's own holding and no other holder. `configure` throws for any other value. |

Hooks. The package waits for each hook, so a hook can query the database.

| Hook | Type | What it does |
|---|---|---|
| `authorize` | `(action: InvestorReportsAction) => boolean \| Promise<boolean>` | Returns `true` to allow the action. `false`, no return value or a throw refuses. With no `authorize` passed, every page and rpc function refuses. A hook may throw `AuthError` so a person who is not signed in is sent to sign in. |
| `numbers` | `(quarter: Quarter) => ReportNumbers \| Promise<ReportNumbers>` | Returns the headline numbers of a quarter as of its last day, or as of today for the quarter that is running. |
| `statements` | `(quarter: Quarter) => FinancialStatements \| Promise<FinancialStatements>` | Returns the income statement, the balance sheet and the cash flow statement of a quarter from the app's books. |
| `currentUserId` | `() => string \| null \| Promise<string \| null>` | Returns the id of the signed-in user. The package finds the holder whose `userId` is that id. |
| `users` | `() => HolderUser[] \| Promise<HolderUser[]>` | Returns the users the cap table page offers to link a holder to. |
| `onPublished` | `(report: Report) => unknown` | Called when a report is published, inside the database transaction that publishes it. A throw leaves the report a draft. |

| `InvestorReportsAction` | Guards |
|---|---|
| `Manage` | The `load` of the reports page and of the cap table page, `startReport`, `saveReportUpdate`, `publishDraft`, `createShareClass`, `createHolder`, `saveCapTableHolding`, `removeHolding`. Seeing a draft on the report page. Seeing every holder when `capTableVisibility` is `ownOnly`. |
| `Read` | The `load` of the report page and of the investor home. |

## The Financial Statements

The `statements` hook returns `FinancialStatements`:

- `income`: the `IncomePeriod` of the quarter in `current`, and in
  `comparison` the same quarter a year earlier, or the quarter before when
  the books do not go back a year, or null. An `IncomePeriod` has `revenue`,
  `costOfSales` and `operatingExpenses` as lines of a label and cents, a total
  for each, `grossProfitCents` and `netIncomeCents`.
- `balanceSheet`: `assets`, `liabilities` and `equity` as lines, with a total
  for each, as of the last day of the quarter.
- `cashFlow`: `openingCashCents`, `sections`, `netChangeCents` and
  `closingCashCents`. A section has a label, lines and a total. The app
  returns the sections its books can state: operating, investing and
  financing activities, or cash in and cash out.

`statementProblems(statements)` returns one sentence for each rule the
statements break, and an empty list when they break none:

1. Total assets equal total liabilities plus total equity.
2. Closing cash equals opening cash plus the total of each cash flow section.
3. Each total equals the sum of its lines, gross profit equals revenue less
   cost of sales, and net income equals gross profit less operating expenses.

The reports page and the preview of a draft show these sentences.
`publishReport` throws a `ValidationError` with the same sentences when the
list is not empty, and the report stays a draft.

A statement writes an amount with two decimal places and no currency sign,
and an amount below zero in parentheses: `(1,234.56)`.

## The Headline Numbers

`ReportNumbers` is what the `numbers` hook returns: `asOf`, `currency`,
`cashCents`, `netBurnCents`, `runway` (`Burning` with `months`, `runsOutOn`
and `isShort`, or `NotBurning`), `mrrCents`, `mrrGrowthRate`, `payingCustomers`
and `customerChurnRate`. `netBurnCents`, `runway`, `mrrGrowthRate` and
`customerChurnRate` are null when the app cannot work them out, such as a
burn before the first complete month. A card shows a null number as a dash
with the reason under it. No code writes 0 for a number that is not known.

## The Cap Table

The founder adds share classes, holders and holdings on the cap table page.
`currentCapTable()` returns a `CapTable`: the classes in their order with the
shares issued in each, the holders with their shares in each class, and the
total. A percentage is fully diluted: the shares as a fraction of every share
of every class, the option pool's shares included.

A reader who is a holder sees their own holding on the investor home and on
each report. The page's `load` asks `currentUserId` for the reader's user id
and `ownHoldingsOf` finds that holder's shares. With `capTableVisibility` set
to `ownOnly`, the data `load` returns to a reader without `Manage` has
`capTable: null`, so no other holder's name or shares reach the browser. No
page sends a holder's `userId` to a browser.

## The Update

The update is Markdown. `blocksOf(text)` reads headings (`#`, `##`, `###`),
paragraphs, bullet lists, numbered lists, `**bold**`, `*italic*`, `` `code` ``
and links. `<UpdateText>` writes each block with ordinary tags and writes
every character of the update as text. The package builds no HTML from the
update, so a tag or a script typed into an update is shown as the characters
typed. A link is kept only when its address starts with `https://`, `http://`
or `mailto:`.

The editor's "Add headings" button adds `## Highlights`, `## Lowlights` and
`## Asks` to the text. The headings are optional.

## Functions

| Function | What it does |
|---|---|
| `listReports()` | Every report, the newest quarter first. |
| `listPublishedReports()` | The published reports, the newest quarter first. |
| `findReport(id)` | The report with an id, or undefined. |
| `findReportOfQuarter(quarter)` | The report of a quarter, or undefined. |
| `draftReport(quarter)` | Starts the report of a quarter as a draft. A quarter that has a report returns that report. |
| `saveUpdate(id, text)` | Saves the written update of a draft. A published report is refused. |
| `publishReport(id, publishedAt?)` | Checks that the statements tie, stores the snapshot, marks the report published and calls `onPublished`, in one database transaction. |
| `liveSnapshot(quarter)` | The numbers and statements from the hooks and the cap table as they are now. |
| `reportContent(report)` | The snapshot of a published report, or `liveSnapshot` for a draft. |
| `statementProblems(statements)` | The sentences for what does not tie. |
| `listShareClasses()`, `listHolders()`, `listHoldings()` | The rows of the cap table's three tables. |
| `addShareClass(input)`, `addHolder(input)` | Add a share class or a holder. A name that is taken is refused. |
| `saveHolding(input)` | Adds a holding, or with an `id` changes that holding. |
| `deleteHolding(id)` | Deletes a holding. |
| `currentCapTable()` | The cap table as the holdings stand now. |
| `capTableOf(classes, holders, holdings)` | The cap table of the rows passed to it. |
| `ownHoldingsOf(capTable, userId)` | What the holder linked to a user holds, one row for each class. |
| `withoutUserIds(capTable)` | The cap table with every `userId` set to null. |
| `currentReader()`, `rowFor(report, reader)`, `capTableFor(capTable, reader)` | A report as a page shows it to one reader. |
| `blocksOf(text)`, `spansOf(text)` | The blocks and spans of an update's Markdown. |
| `microsOf(price)`, `priceOf(micros)` | A typed share price in millionths, and back. |
| `startReport`, `saveReportUpdate`, `publishDraft`, `createShareClass`, `createHolder`, `saveCapTableHolding`, `removeHolding` | The rpc functions the pages call. Each calls `authorize(Manage)` first. |
| `quarterOf`, `quarterBefore`, `quarterYearBefore`, `monthsOfQuarter`, `firstDayOfQuarter`, `lastDayOfQuarter`, `quarterName`, `quartersToDraft` | Quarter arithmetic, exported from `./models`. |

## Templates

| Import | Tag | Attributes |
|---|---|---|
| `@elements/investor-reports/templates/headline-numbers` | `<HeadlineNumbers>` | `numbers` |
| `@elements/investor-reports/templates/statement-table` | `<StatementTable>` | `label`, `unit`, `columns`, `rows` |
| `@elements/investor-reports/templates/update-text` | `<UpdateText>` | `text` |
| `@elements/investor-reports/templates/cap-table-view` | `<CapTableView>` | `capTable` |
| `@elements/investor-reports/templates/own-holdings` | `<OwnHoldings>` | `holdings` |

## Pages

| Folder | Tag | Data type | Route in an app | `load` checks |
|---|---|---|---|---|
| `pages/reports` | `<Reports>` | `ReportsData` | `<path>/reports` | `Manage`. The `edit` query names the draft to edit. |
| `pages/report` | `<Report>` | `ReportData` | `<path>/reports/:id` and `<investorPath>/reports/:id` | `Read`. A draft is not found without `Manage`. |
| `pages/cap-table` | `<CapTable>` | `CapTableData` | `<path>/cap-table` | `Manage` |
| `pages/investor-home` | `<InvestorHome>` | `InvestorHomeData` | `<investorPath>` | `Read` |

The reports page reads the books for one draft: the draft being edited. The
list shows the stored numbers of each published report.

The report page prints as a document. Its stylesheet leaves the link back
and the print button off the paper and keeps each statement on one page
where the statement fits on one. The app's page hides its own layout when
printing.

```ts
// app/pages/investors/report/index.ts
import { Request, Response } from "@elements/app";
import load from "@elements/investor-reports/pages/report";
import html from "./template";

export default function route(req: Request, res: Response) {
  return new html({
    data: load(req, res),
  });
}
```

```ehtml
// app/pages/investors/report/template.ehtml
import "./style.css";
import type { ReportData } from "@elements/investor-reports/pages/report";
import { Report } from "@elements/investor-reports/pages/report/template";

<html lang="en" (
  data: ReportData,
)>
  <head>
    <title>{data.title}</title>
  </head>
  <body>
    <Report {data} />
  </body>
</html>
```
