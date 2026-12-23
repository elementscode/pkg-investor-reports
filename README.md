# @elements/investor-reports

Quarterly reports for a company's investors, and the cap table. A report of a
quarter has three parts: the financial statements of the quarter, the cap
table, and one written update. The founder drafts a report, writes the update
and publishes it. An investor signs in to the app and reads the published
reports. The package imports no other catalog package: the app passes one
function that returns the statements from its books and one that returns the
headline numbers.

## Integration

Each block below is a file an app adds, or a part of one. A name that
starts with `#app/` is a file of the app's own.

### Install

```bash Terminal
elements install @elements/investor-reports
```

The package reads a quarter's statements and headline numbers through two
hooks, so the app also needs packages that keep them. The `saas` scaffold
installs `@elements/accounting-ledger` for the statements, and
`@elements/metrics-cash` and `@elements/metrics-saas` for the numbers.

### Config Keys

```jsoc config.jsoc
investorReports: {
  company: "SaaS",
  capTableVisibility: "full",
},
```

`company` is the company's name, written at the top of a report. With
`capTableVisibility` `"full"` a report shows an investor every holder of the
cap table, and with `"ownOnly"` it shows an investor their own holding
alone. Every key works in development with no value: `company` is `""` and
`capTableVisibility` is `"full"` when the key is left out. Set `company` to
the company's name. No key needs another value in production. No key holds
a path or a URL: the app's `index.ts` routes each page, and each wrapper
template passes the page its links.

### Setup

The `configure` call goes in the app's `setup/packages.ts`, which the web
server, the job worker and the tests all run.

```ts setup/packages.ts
import config from "#config";
import * as auth from "@elements/auth";
import * as investorReports from "@elements/investor-reports";
import { SendReportPublishedJob } from "#app/jobs/send-report-published";
import { authorizeInvestorReports } from "#app/shared/guard";
import { reportNumbers } from "#app/shared/investors/numbers";
import { reportStatements } from "#app/shared/investors/statements";
import { investorUsers } from "#app/shared/investors/users";
import { mailIsOn } from "#app/shared/mail";

/* The id of the signed-in user, or null for nobody. Several packages ask. */
function currentUserId(): string | null {
  return auth.currentUser()?.id ?? null;
}

investorReports.configure(config.investorReports, {
  authorize: authorizeInvestorReports,
  numbers: reportNumbers,
  statements: reportStatements,
  currentUserId,
  users: investorUsers,
  onPublished: (data) => {
    if (mailIsOn()) {
      new SendReportPublishedJob(data).schedule();
    }
  },
});
```

`mailIsOn` is the app's function that is false while the app writes its demo
data, so the demo's reports send no email.

### Routes

The package has four pages and no router. The app's `index.ts` chooses the
path of each page. The report page is routed twice, because the founder and
the investor read it in two layouts.

```ts index.ts
import investorReports from "#app/pages/investor-reports/reports";
import investorReport from "#app/pages/investor-reports/report";
import capTable from "#app/pages/investor-reports/cap-table";
import investorsHome from "#app/pages/investors/home";
import investorsReport from "#app/pages/investors/report";

app.route("/investors", investorsHome);
app.route("/investors/reports/:id", investorsReport);

app.route("/b/investors/reports", investorReports);
app.route("/b/investors/reports/:id", investorReport);
app.route("/b/investors/cap-table", capTable);
```

Each route is a wrapper page of the app: a folder with two files. `index.ts`
calls the package's `load(req, res)`, and `template.ehtml` holds `<html>`,
the app's layout and the package's template. The wrapper template passes
the package's template a `links` attribute with the address of each page the
package's page links to, written with the paths of the routes above. The
attribute is required, so a wrapper that leaves a link out is a compile
error. The founder's reports page is below, with the title the app's menu
gives the page. `shellFor`, `Shell`, `SiteLayout`, the favicon and
`style.css` are the app's own files.

```ts app/pages/investor-reports/reports/index.ts
import { Request, Response } from "@elements/app";
import load from "@elements/investor-reports/pages/reports";
import { shellFor } from "#app/shared/shell";
import html from "./template";

export default function route(req: Request, res: Response) {
  return new html({
    shell: shellFor(req),

    // The page's title and heading are the name the sidebar gives the page.
    data: { ...load(req, res), title: "Reports" },
  });
}
```

```ehtml app/pages/investor-reports/reports/template.ehtml
import "./style.css";
import favicon from "#app/shared/assets/favicons/favicon.svg";
import type { ReportsData } from "@elements/investor-reports/pages/reports";
import { Reports } from "@elements/investor-reports/pages/reports/template";
import { Shell } from "#app/shared/site";
import { SiteLayout } from "#app/shared/templates/site-layout";

<html lang="en" class="page-investor-reports" (
  shell: Shell = { sidebarOpen: true, userName: "" },
  data: ReportsData,
)>
  <head>
    <title>Reports</title>
    <meta name="description" content="The quarterly reports for investors: draft, write and publish.">
    <link rel="icon" type="image/svg+xml" href={favicon} />
  </head>
  <body>
    <SiteLayout {shell} active="investor-reports">
      <Reports
        {data}
        links={{
          report: (id) => `/b/investors/reports/${id}`,
          capTable: "/b/investors/cap-table",
        }}
      />
    </SiteLayout>
  </body>
</html>
```

The other three wrapper pages differ in the page's name and in the `links`
they pass. The founder's wrapper of the report page and the investor's
wrapper of it pass a different `back`.

```ehtml app/pages/investor-reports/report/template.ehtml
<Report {data} links={{ back: "/b/investors/reports" }} />
```

```ehtml app/pages/investors/report/template.ehtml
<Report {data} links={{ back: "/investors" }} />
```

```ehtml app/pages/investor-reports/cap-table/template.ehtml
<CapTable {data} links={{ reports: "/b/investors/reports" }} />
```

```ehtml app/pages/investors/home/template.ehtml
<InvestorHome {data} links={{ report: (id) => `/investors/reports/${id}` }} />
```

A link to another page of the same list, and the link that opens another
draft on the reports page, is a query such as `?page=2` or `?edit=<id>`. The
browser reads it against the address it is at, so the app passes no link
for it.

The package's `load` for the report page and the investor home allows a
reader with the `Read` action, which the `saas` scaffold gives to finance and to
investors. The investor's two pages are for investors alone, so their routes
ask for the investor role before they call `load`. `requireInvestor` and
`currentViewer` are the app's own functions.

```ts app/pages/investors/report/index.ts
import { Request, Response } from "@elements/app";
import load from "@elements/investor-reports/pages/report";
import { requireInvestor } from "#app/shared/guard";
import { currentViewer } from "#app/shared/viewer";
import html from "./template";

export default function route(req: Request, res: Response) {
  requireInvestor();

  return new html({
    viewer: currentViewer(),
    data: load(req, res),
  });
}
```

### Menu

The founder's reports page and the cap table page have a menu entry each, in
the list of the app's menu file,
`app/shared/templates/site-layout/index.ehtml`. The report page has no
entry, because the reports page links to each report. The investor's pages
are not in the menu of the business application.

```ts app/shared/templates/site-layout/index.ehtml
{
  label: "Investors",
  pages: [
    { page: "investor-reports", label: "Reports", href: "/b/investors/reports", icon: "share" },
    { page: "cap-table", label: "Cap Table", href: "/b/investors/cap-table", icon: "list" },
  ],
},
```

### Hooks

`statements` connects the package to `@elements/accounting-ledger`. It
returns the income statement, the balance sheet and the cash flow statement
of a quarter. `reportStatements` of the `saas` scaffold, in
`app/shared/investors/statements.ts`, calls the ledger's `incomeStatement`,
`balanceSheet` and `cashFlow` functions and returns their figures as the
package's `FinancialStatements` type. "Statements" below has the type.

`numbers` connects the package to `@elements/metrics-cash` and
`@elements/metrics-saas`. It returns the headline numbers of a quarter. The
function below is from `app/shared/investors/numbers.ts` of the `saas` scaffold.
`cashByMonth` is the app's function that the cash metrics also read.

```ts app/shared/investors/numbers.ts
import { lastDayOfQuarter, monthsOfQuarter, quarterBefore } from "@elements/investor-reports/models";
import type { Quarter, ReportNumbers } from "@elements/investor-reports/models";
import * as metricsCash from "@elements/metrics-cash";
import * as metricsSaas from "@elements/metrics-saas";
import config from "#config";
import { cashByMonth } from "#app/shared/metrics/cash";

/** The day after a day. */
function dayAfter(day: string): string {
  return metricsCash.addDays(day, 1);
}

/** @server */
export function reportNumbers(quarter: Quarter): ReportNumbers {
  const today = metricsSaas.today();
  const lastDay = lastDayOfQuarter(quarter);
  const asOf = lastDay < today ? lastDay : today;
  const month = asOf.slice(0, 7);

  // Cash, burn and runway. A finished quarter is summed up on the day after
  // its last day, so its last month counts as a complete month.
  const cash = metricsCash.cashSummaryOf(cashByMonth(asOf), [], lastDay < today ? dayAfter(lastDay) : today);

  // Recurring revenue, customers and churn.
  const history = metricsSaas.loadHistory();
  const mrrCents = metricsSaas.mrrOf(history, asOf);
  const mrrBeforeCents = metricsSaas.mrrOf(history, lastDayOfQuarter(quarterBefore(quarter)));
  const quarterMonths = monthsOfQuarter(quarter).filter((each) => each <= month);
  const endedMonths = quarterMonths.filter((each) => metricsSaas.lastDayOf(each) <= asOf);
  const churnMonths = endedMonths.length > 0 ? endedMonths : quarterMonths.slice(0, 1);
  const churnRates = churnMonths.map((each) => metricsSaas.customerChurnRateOf(history, each, asOf));

  return {
    asOf,
    currency: config.billing.currency,
    cashCents: cash.cashCents,
    netBurnCents: cash.averageBurnCents,
    runway: metricsCash.runwayTextOf(cash.runway, config.billing.currency),
    mrrCents,
    mrrGrowthRate: mrrBeforeCents > 0 ? (mrrCents - mrrBeforeCents) / mrrBeforeCents : null,
    payingCustomers: metricsSaas.payingCustomersOf(history, asOf),
    customerChurnRate: churnRates.length > 0 ? churnRates.reduce((sum, rate) => sum + rate, 0) / churnRates.length : null,
  };
}
```

`authorize`, `currentUserId` and `users` connect the package to
`@elements/auth`. `currentUserId` returns the signed-in user's id, which the
package uses to find the holder a reader is. `users` returns the users the
cap table page offers to link a holder to. The package passes `authorize` an
`InvestorReportsAction` and allows the action only when the hook returns
`true`. The three functions below are from the `saas` scaffold. `FINANCE` and
`INVESTOR` are the app's lists of role names, `["employee", "finance"]` and
`["investor"]`.

```ts app/shared/investors/users.ts
import * as auth from "@elements/auth";
import { hasEveryRole } from "@elements/auth/models";
import type { HolderUser } from "@elements/investor-reports/models";
import { INVESTOR } from "#app/shared/access";

/** @server */
export function investorUsers(): HolderUser[] {
  return auth
    .listUsers()
    .filter((user) => hasEveryRole(user.roles, INVESTOR))
    .map((user) => ({ id: user.id, name: user.name || user.email }));
}
```

```ts app/shared/guard.ts
import { ForbiddenError } from "@elements/app";
import * as auth from "@elements/auth";
import { hasEveryRole } from "@elements/auth/models";
import { InvestorReportsAction } from "@elements/investor-reports/models";
import { FINANCE, INVESTOR } from "./access";

const INVESTOR_REPORTS: Record<InvestorReportsAction, string[][]> = {
  [InvestorReportsAction.Manage]: [FINANCE],
  [InvestorReportsAction.Read]: [FINANCE, INVESTOR],
};

/** @server */
export function authorizeInvestorReports(action: InvestorReportsAction): boolean {
  const user = auth.requireUser();
  const allowed = INVESTOR_REPORTS[action].some((roles) => hasEveryRole(user.roles, roles));

  if (!allowed) {
    throw new ForbiddenError();
  }

  return true;
}

/** @server */
export function requireInvestor(): void {
  auth.requireRoles(INVESTOR);
}
```

`onPublished` connects the package to `@elements/email`. The package sends
no email. It calls the hook inside the database transaction that publishes a
report, with what the email about the report says, and exports the body of
that email as a template. The app wraps the body in an `@email` template of
its own and sends it from a job. A job scheduled in the hook is a row of the
publishing transaction, so the email is sent only for a report that is
published. The data has the report's id and no address. The job builds the
address an investor reads the report at, from `getAppUrl()` of
`@elements/app` and the path of the app's own route, and passes it to the
body as `url`. `Layout` and `layoutData` are the email layout of
`@elements/email`, and `sendOnce` and `emailOf` are the app's own functions:
`sendOnce` calls `email.send` with a key, so a job that runs twice sends one
email.

```ehtml app/emails/report-published/index.ehtml
import "./style.css";
import type { LayoutData } from "@elements/email/models";
import { Layout } from "@elements/email/emails/layout/template";
import type { ReportPublishedData } from "@elements/investor-reports/models";
import { ReportPublishedBody } from "@elements/investor-reports/emails/published/template";

/** @email */
<html lang="en" (
  layout: LayoutData,
  data: ReportPublishedData,
  url: string,
)>
  <head>
    <title>{data.subject}</title>
  </head>
  <body class="email report-published">
    <Layout data={layout}>
      <ReportPublishedBody {data} {url} />
    </Layout>
  </body>
</html>
```

```ts app/jobs/send-report-published.ts
import { Job, getAppUrl } from "@elements/app";
import * as email from "@elements/email";
import type { ReportPublishedData } from "@elements/investor-reports/models";
import ReportPublishedEmail from "#app/emails/report-published";
import { investorUsers } from "#app/shared/investors/users";
import { sendOnce } from "#app/shared/mail";
import { emailOf } from "#app/shared/users";

export class SendReportPublishedJob extends Job<ReportPublishedData> {
  run() {
    const data = this.fields;

    // The investor's report page is routed at /investors/reports/:id in index.ts.
    const url = `${getAppUrl()}/investors/reports/${data.reportId}`;

    for (const investor of investorUsers()) {
      sendOnce({
        to: emailOf(investor.id),
        subject: data.subject,
        body: new ReportPublishedEmail({ layout: email.layoutData(), data, url }),
        userId: investor.id,
        key: `report-published:${data.reportId}:${investor.id}`,
      });
    }
  }
}
```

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

## Enums

| Postgres type | TypeScript `enum` | Values |
|---|---|---|
| `investorReports.reportStatus` | `ReportStatus` | `draft`, `published` |
| `investorReports.shareClassKind` | `ShareClassKind` | `common`, `preferred`, `optionPool` |
| `investorReports.holderKind` | `HolderKind` | `founder`, `investor`, `employee`, `pool` |

## Configuration

"Integration" above has the `configure` call as an app writes it. The
options come from the app's `config.jsoc`:

| Option | Type | Default | What it sets |
|---|---|---|---|
| `company` | `string` | `""` | The company's name, written at the top of a report. |
| `capTableVisibility` | `"full"` or `"ownOnly"` | `"full"` | What a reader who cannot manage sees of the cap table. `full` shows every holder by name. `ownOnly` shows the reader's own holding and no other holder. `configure` throws for any other value. |

## Hooks

The package waits for each hook, so a hook can query the database.

| Hook | Type | What it does |
|---|---|---|
| `authorize` | `(action: InvestorReportsAction) => boolean \| Promise<boolean>` | Returns `true` to allow the action. `false`, no return value or a throw refuses. With no `authorize` passed, every page and rpc function refuses. A hook may throw `AuthError` so a person who is not signed in is sent to sign in. |
| `numbers` | `(quarter: Quarter) => ReportNumbers \| Promise<ReportNumbers>` | Returns the headline numbers of a quarter as of its last day, or as of today for the quarter that is running. |
| `statements` | `(quarter: Quarter) => FinancialStatements \| Promise<FinancialStatements>` | Returns the income statement, the balance sheet and the cash flow statement of a quarter from the app's books. |
| `currentUserId` | `() => string \| null \| Promise<string \| null>` | Returns the id of the signed-in user. The package finds the holder whose `userId` is that id. |
| `users` | `() => HolderUser[] \| Promise<HolderUser[]>` | Returns the users the cap table page offers to link a holder to. |
| `onPublished` | `(data: ReportPublishedData) => unknown` | Called when a report is published, inside the database transaction that publishes it, with what the email about the report says. The app sends the email (see "Emails"). A throw leaves the report a draft. |

## Permissions

| `InvestorReportsAction` | Guards |
|---|---|
| `Manage` | The `load` of the reports page and of the cap table page, `startReport`, `saveReportUpdate`, `publishDraft`, `createShareClass`, `createHolder`, `saveCapTableHolding`, `removeHolding`. Seeing a draft on the report page. Seeing every holder when `capTableVisibility` is `ownOnly`. |
| `Read` | The `load` of the report page and of the investor home. |

## Statements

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

## Numbers

`ReportNumbers` is what the `numbers` hook returns: `asOf`, `currency`,
`cashCents`, `netBurnCents`, `runway`, `mrrCents`, `mrrGrowthRate`,
`payingCustomers` and `customerChurnRate`. `netBurnCents`, `mrrGrowthRate` and
`customerChurnRate` are null when the app cannot work them out, such as a
burn before the first complete month. A card writes under a null number that
the number is not known. No code writes 0 for a number that is not known.

`runway` is a `ReportRunway`: `{ value, detail, tone }`. `value` is the
number the Runway card shows, such as `"14.2 months"` or `"Not burning"`.
`detail` is the sentence under the number, such as
`"Cash runs out on Feb 22, 2028"`. `tone` is `"good"`, `"bad"` or
`"neutral"`. The app passes the three values and the report draws them as
they are, so the report and the app's own runway page say the same words. An
app that installs `@elements/metrics-cash` returns
`metricsCash.runwayTextOf(summary.runway, currency)`, which also has the
words for a runway that is not known.

## Emails

The package sends no email. It exports the body of the email about a
published report, and the app sends it.

- `@elements/investor-reports/emails/published/template` exports
  `<ReportPublishedBody>`, which takes `data: ReportPublishedData` and
  `url: string`. It has no `<html>`: a heading, one sentence on what the
  report holds, and the link to the report. `url` is the full address an
  investor reads the report at. The app builds it from `getAppUrl()`, the
  path of its own route and `data.reportId`.
- `ReportPublishedData` is `{ reportId, company, name, subject,
  publishedOn }`. `name` is the quarter, `"Q3 2026"`. `subject` is
  `"<company> Q3 2026 Investor Report"`.
- `onPublished(data)` is called with that data when a report is published.
- `reportPublishedData(report)` returns the same data for a published
  report, for an app that sends the email again.

The app writes the `@email` template and chooses who receives it. "Hooks" in
"Integration" has the template and the job of the `saas` scaffold.

`onPublished` runs inside the transaction that publishes the report. A job
scheduled in it is a row of that transaction, so the email is sent only when
the report is published. `email()` called in the hook itself sends before
the transaction commits.

## Cap Table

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

## Updates

The update is Markdown. `blocksOf(text)` reads headings (`#`, `##`, `###`),
paragraphs, bullet lists, numbered lists, `**bold**`, `*italic*`, `` `code` ``
and links. `<UpdateText>` writes each block with ordinary tags and writes
every character of the update as text. The package builds no HTML from the
update, so a tag or a script typed into an update is shown as the characters
typed. A link is kept only when its address starts with `https://`, `http://`
or `mailto:`.

The editor's "Add headings" button adds `## Highlights`, `## Lowlights` and
`## Asks` to the text. The headings are optional.

## Exports

| Function | What it does |
|---|---|
| `pageReports(page?, status?, pageSize?)` | One page of the reports, the newest quarter first: `{ reports, total, page, pageSize }`. With `ReportStatus.Published`, the reports an investor reads. A page holds `PAGE_SIZE` (25) rows unless `pageSize` says otherwise. |
| `newestDraft()` | The draft of the newest quarter that has one, or undefined. |
| `reportPublishedData(report)` | What the email about a published report says. A draft is refused. |
| `findReport(id)` | The report with an id, or undefined. |
| `findReportOfQuarter(quarter)` | The report of a quarter, or undefined. |
| `draftReport(quarter)` | Starts the report of a quarter as a draft. A quarter that has a report returns that report. |
| `saveUpdate(id, text)` | Saves the written update of a draft. A published report is refused. |
| `publishReport(id, publishedAt?)` | Checks that the statements tie, stores the snapshot, marks the report published and calls `onPublished`, in one database transaction. |
| `liveSnapshot(quarter)` | The numbers and statements from the hooks and the cap table as they are now. |
| `reportContent(report)` | The snapshot of a published report, or `liveSnapshot` for a draft. |
| `statementProblems(statements)` | The sentences for what does not tie. |
| `listShareClasses()`, `listHolders()`, `listHoldings()` | The rows of the cap table's three tables. |
| `pageHoldings(page?, pageSize?)` | One page of the holdings, the oldest issue first, each with `holderName` and `shareClassName`: `{ holdings, total, page, pageSize }`. |
| `pageQuery(page, edit?)` | The link to one page of a list, a query such as `?page=2`, exported from `./models`. |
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

## Pages

| Folder | Tag | Data type | `links` type | `load` checks |
|---|---|---|---|---|
| `pages/reports` | `<Reports>` | `ReportsData` | `ReportsLinks` | `Manage`. The `edit` query names the draft to edit, and `page` the page of the list. |
| `pages/report` | `<Report>` | `ReportData` | `ReportLinks` | `Read`. A draft is not found without `Manage`. The route has an `:id` segment. |
| `pages/cap-table` | `<CapTable>` | `CapTableData` | `CapTableLinks` | `Manage`. The `page` query names the page of the holdings. |
| `pages/investor-home` | `<InvestorHome>` | `InvestorHomeData` | `InvestorHomeLinks` | `Read`. The `page` query names the page of the published reports. |

Each page's template takes `data` and `links`. The page's `index.ts` exports
the `links` type and the data type:

| Type | Member | What the app gives |
|---|---|---|
| `ReportsLinks` | `report: (id: string) => string` | The address of the page of the report with the id. The page opens it after a publish. |
| `ReportsLinks` | `capTable: string` | The address of the cap table page. |
| `ReportLinks` | `back: string` | The address of the list the reader came from: the reports page for the founder, the investor's home for an investor. |
| `CapTableLinks` | `reports: string` | The address of the founder's reports page. |
| `InvestorHomeLinks` | `report: (id: string) => string` | The address of the investor's page of the report with the id. |

Each list reads one page of 25 rows from the database, and the links to the
other pages are a query with the `page`. The heading of each page is the
`title` its `load` returns. An app that names a page differently in its menu
sets `data.title` in its route before it renders the template.

The reports page reads the books for one draft: the draft being edited. The
list shows the stored numbers of each published report.

The report page prints as a document. Its stylesheet leaves the link back
and the print button off the paper and keeps each statement on one page
where the statement fits on one. The app's page hides its own layout when
printing. "Routes" in "Integration" has the two files of an app page.

## Templates

| Import | Tag | Attributes |
|---|---|---|
| `@elements/investor-reports/templates/headline-numbers` | `<HeadlineNumbers>` | `numbers` |
| `@elements/investor-reports/templates/statement-table` | `<StatementTable>` | `label`, `unit`, `columns`, `rows` |
| `@elements/investor-reports/templates/update-text` | `<UpdateText>` | `text` |
| `@elements/investor-reports/templates/cap-table-view` | `<CapTableView>` | `capTable` |
| `@elements/investor-reports/templates/own-holdings` | `<OwnHoldings>` | `holdings` |
| `@elements/investor-reports/emails/published/template` | `<ReportPublishedBody>` | `data`, `url` |
