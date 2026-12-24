import { NotFoundError, Sql, ValidationError, db, sql } from "@elements/app";
import { capTableOf } from "./cap-table";
import { investorReportsOptions, numbersOf, reportPublished, statementsOf } from "./configure";
import {
  CapTable,
  Day,
  Holder,
  HolderKind,
  Holding,
  HoldingRow,
  HoldingsPage,
  NewHolder,
  NewShareClass,
  Quarter,
  Report,
  ReportPublishedData,
  ReportSnapshot,
  ReportStatus,
  ReportsPage,
  SNAPSHOT_VERSION,
  SavedHolding,
  ShareClass,
  ShareClassKind,
  UPDATE_TEXT_MAX,
  isQuarter,
  quarterName,
  quarterOf,
} from "./models";
import { statementProblems } from "./statements";

/*
 * The package's tables, read and written. These functions take plain
 * arguments and never ask who the current user is: the pages and the rpc
 * functions call authorize() before they call one.
 */

const REPORT: Sql = sql`
  id,
  createdAt,
  updatedAt,
  year,
  quarter,
  status,
  publishedAt,
  updateText,
  snapshot
`;

const SHARE_CLASS: Sql = sql`
  id,
  createdAt,
  updatedAt,
  name,
  kind,
  position
`;

const HOLDER: Sql = sql`
  id,
  createdAt,
  updatedAt,
  name,
  kind,
  userId
`;

// The day is read as text, so it is "2026-03-01" in every time zone.
const HOLDING: Sql = sql`
  id,
  createdAt,
  updatedAt,
  holderId,
  shareClassId,
  shares,
  issuedOn::text as issuedOn,
  pricePerShareMicros
`;

/** How many rows one page of a list holds. */
export const PAGE_SIZE = 25;

const UUID =/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Today as a UTC day.
 *
 * @server
 */
export function today(): Day {
  return new Date().toISOString().slice(0, 10);
}

/* The page to read of a list: the page asked for, and no later than the last page that has rows. */
function pageWithin(page: number, total: number, pageSize: number): number {
  const asked = Number.isInteger(page) && page > 0 ? page : 1;
  const last = Math.max(1, Math.ceil(total / pageSize));

  return Math.min(asked, last);
}

/**
 * One page of the reports, the newest quarter first. With a status, only
 * the reports in that state: ReportStatus.Published reads the reports an
 * investor reads. page is counted from 1, and a page after the last one
 * reads the last one. A quarter has one report, so no two rows share a
 * place in the order.
 *
 * @server
 */
export function pageReports(
  page: number = 1,
  status: ReportStatus | null = null,
  pageSize: number = PAGE_SIZE,
): ReportsPage {
  const counted = db.query<{ total: number }>`
    select count(*)::int as total
    from investorReports.reports
    where (${status}::text is null
      or status = ${status})
  `.firstOrThrow();

  const read = pageWithin(page, counted.total, pageSize);

  const reports = db.query<Report>`
    select ${REPORT}
    from investorReports.reports
    where (${status}::text is null
      or status = ${status})
    order by
      year desc,
      quarter desc
    limit ${pageSize}
    offset ${(read - 1) * pageSize}
  `.all();

  return { reports, total: counted.total, page: read, pageSize };
}

/**
 * The draft of the newest quarter that has one, or undefined when no
 * report is a draft.
 *
 * @server
 */
export function newestDraft(): Report | undefined {
  return db.query<Report>`
    select ${REPORT}
    from investorReports.reports
    where status = ${ReportStatus.Draft}
    order by
      year desc,
      quarter desc
    limit 1
  `.first();
}

/**
 * The report with an id, or undefined. Text that is not an id finds nothing.
 *
 * @server
 */
export function findReport(id: string): Report | undefined {
  if (!UUID.test(id)) {
    return undefined;
  }

  return db.query<Report>`
    select ${REPORT}
    from investorReports.reports
    where id = ${id}
  `.first();
}

/**
 * The report of a quarter, or undefined.
 *
 * @server
 */
export function findReportOfQuarter(quarter: Quarter): Report | undefined {
  return db.query<Report>`
    select ${REPORT}
    from investorReports.reports
    where year = ${quarter.year}
      and quarter = ${quarter.quarter}
  `.first();
}

/* The report with an id. Throws NotFoundError when there is none. */
function requireReport(id: string): Report {
  const report = findReport(id);

  if (!report) {
    throw new NotFoundError("There is no report with that id.");
  }

  return report;
}

/**
 * Starts the report of a quarter as a draft with no update written, and
 * returns it. A quarter that already has a report returns that report
 * unchanged. A quarter that has not begun is refused.
 *
 * @server
 */
export function draftReport(quarter: Quarter): Report {
  if (!isQuarter(quarter)) {
    throw new ValidationError("A report is for a year and a quarter from 1 to 4.");
  }

  const current = quarterOf(today());

  if (quarter.year > current.year || (quarter.year === current.year && quarter.quarter > current.quarter)) {
    throw new ValidationError(`${quarterName(quarter)} has not begun.`);
  }

  const added = db.query<Report>`
    insert into investorReports.reports (
      year,
      quarter
    ) values (
      ${quarter.year},
      ${quarter.quarter}
    )
    on conflict (year, quarter) do nothing
    returning ${REPORT}
  `.first();

  if (added) {
    return added;
  }

  const existing = findReportOfQuarter(quarter);

  if (!existing) {
    throw new Error("@elements/investor-reports: the report was neither inserted nor found.");
  }

  return existing;
}

/**
 * Saves the written update of a draft and returns it. The text is stored
 * with no space at either end, and an empty text clears the update. A
 * published report is refused, because it no longer changes. A text of
 * more than UPDATE_TEXT_MAX characters is refused before it is read.
 *
 * @server
 */
export function saveUpdate(id: string, text: string | null): Report {
  const typed = typeof text === "string" ? text : "";

  if (typed.length > UPDATE_TEXT_MAX) {
    throw new ValidationError("An update is at most 20,000 characters.");
  }

  const report = requireReport(id);
  const trimmed = typed.trim();

  // The update is written only while the report is a draft, in the one
  // statement, so a report that is published at the same moment keeps its text.
  const saved = db.query<Report>`
    update investorReports.reports
    set updateText = ${trimmed === "" ? null : trimmed}
    where id = ${id}
      and status = ${ReportStatus.Draft}
    returning ${REPORT}
  `.first();

  if (!saved) {
    throw new ValidationError(`The ${quarterName(report)} report is published and can no longer be changed.`);
  }

  return saved;
}

/**
 * What a report of a quarter holds as the books and the cap table stand
 * now: the headline numbers and the statements from the app's hooks, and
 * the cap table from the package's own tables.
 *
 * @server
 */
export function liveSnapshot(quarter: Quarter): ReportSnapshot {
  return {
    version: SNAPSHOT_VERSION,
    numbers: numbersOf(quarter),
    statements: statementsOf(quarter),
    capTable: currentCapTable(),
  };
}

/**
 * What a report shows: the stored copy for a published report, and the
 * live statements, cap table and numbers for a draft.
 *
 * @server
 */
export function reportContent(report: Report): ReportSnapshot {
  return report.snapshot ?? liveSnapshot({ year: report.year, quarter: report.quarter });
}

/**
 * Publishes a draft: stores the quarter's statements, the cap table and
 * the headline numbers as they are now, marks the report published, and
 * calls the `onPublished` hook, all in one database transaction. A throw
 * from the hook leaves the report a draft. A report that is already
 * published is returned unchanged, and the hook is not called again.
 *
 * A report whose statements do not tie is refused with a ValidationError
 * that says which identity failed, and it stays a draft.
 *
 * publishedAt is the time the report says it was published, which is now
 * unless a caller that loads past reports passes another time.
 *
 * @server
 */
export async function publishReport(id: string, publishedAt: Date = new Date()): Promise<Report> {
  return await db.tx(async () => {
    const report = requireReport(id);

    if (report.status === ReportStatus.Published) {
      return report;
    }

    const snapshot = liveSnapshot({ year: report.year, quarter: report.quarter });
    const problems = statementProblems(snapshot.statements);

    if (problems.length > 0) {
      throw new ValidationError(`The ${quarterName(report)} report was not published. ${problems.join(" ")}`);
    }

    const published = db.query<Report>`
      update investorReports.reports
      set
        publishedAt = ${publishedAt},
        snapshot = ${JSON.stringify(snapshot)}::jsonb
      where id = ${id}
        and status = ${ReportStatus.Draft}
      returning ${REPORT}
    `.first();

    if (!published) {
      return requireReport(id);
    }

    reportPublished(reportPublishedData(published));

    return published;
  });
}

/**
 * What the email about a published report says: the data the
 * `onPublished` hook is given and `<ReportPublishedBody>` draws. It has
 * the report's id and no address: the app builds the address an investor
 * reads the report at. An app calls it to send the email of a report
 * again. A draft is refused, because no investor can read it.
 *
 * @server
 */
export function reportPublishedData(report: Report): ReportPublishedData {
  if (report.publishedAt === null) {
    throw new ValidationError(`The ${quarterName(report)} report is not published.`);
  }

  const options = investorReportsOptions();
  const name = quarterName(report);
  const title = `${name} Investor Report`;

  return {
    reportId: report.id,
    company: options.company,
    name,
    subject: options.company === "" ? title : `${options.company} ${title}`,
    publishedOn: report.publishedAt.toISOString().slice(0, 10),
  };
}

/**
 * The share classes, in the order of the cap table.
 *
 * @server
 */
export function listShareClasses(): ShareClass[] {
  return db.query<ShareClass>`
    select ${SHARE_CLASS}
    from investorReports.shareClasses
    order by
      position,
      name
  `.all();
}

/**
 * The holders, by name.
 *
 * @server
 */
export function listHolders(): Holder[] {
  return db.query<Holder>`
    select ${HOLDER}
    from investorReports.holders
    order by name
  `.all();
}

/**
 * Every holding, the oldest issue first. A holding with no day comes last.
 *
 * @server
 */
export function listHoldings(): Holding[] {
  return db.query<Holding>`
    select ${HOLDING}
    from investorReports.holdings
    order by
      issuedOn nulls last,
      createdAt,
      id
  `.all();
}

/**
 * One page of the holdings with the names of their holder and share
 * class, the oldest issue first. A holding with no day comes last. page is
 * counted from 1, and a page after the last one reads the last one. The
 * order ends in the holding's id, so no two rows share a place in it.
 *
 * @server
 */
export function pageHoldings(page: number = 1, pageSize: number = PAGE_SIZE): HoldingsPage {
  const counted = db.query<{ total: number }>`
    select count(*)::int as total
    from investorReports.holdings
  `.firstOrThrow();

  const read = pageWithin(page, counted.total, pageSize);

  const holdings = db.query<HoldingRow>`
    select
      holdings.id,
      holdings.createdAt,
      holdings.updatedAt,
      holdings.holderId,
      holdings.shareClassId,
      holdings.shares,
      holdings.issuedOn::text as issuedOn,
      holdings.pricePerShareMicros,
      holders.name as holderName,
      shareClasses.name as shareClassName
    from investorReports.holdings
    join investorReports.holders
      on holders.id = holdings.holderId
    join investorReports.shareClasses
      on shareClasses.id = holdings.shareClassId
    order by
      holdings.issuedOn nulls last,
      holdings.createdAt,
      holdings.id
    limit ${pageSize}
    offset ${(read - 1) * pageSize}
  `.all();

  return { holdings, total: counted.total, page: read, pageSize };
}

/**
 * The cap table as the holdings stand now.
 *
 * @server
 */
export function currentCapTable(): CapTable {
  return capTableOf(listShareClasses(), listHolders(), listHoldings());
}

/* A name with no space at either end. Throws when nothing is left. */
function nameOf(name: string, what: string): string {
  const trimmed = (name ?? "").trim();

  if (trimmed === "") {
    throw new ValidationError(`Give the ${what} a name.`);
  }

  return trimmed;
}

/**
 * Adds a share class after the classes there are, and returns it. A name
 * another class has, in any case, is refused.
 *
 * @server
 */
export function addShareClass(input: NewShareClass): ShareClass {
  const name = nameOf(input.name, "share class");

  if (!Object.values(ShareClassKind).includes(input.kind)) {
    throw new ValidationError("A share class is common, preferred or an option pool.");
  }

  // The insert writes nothing when a class has the name, in the one
  // statement, so two requests cannot both add it.
  const added = db.query<ShareClass>`
    insert into investorReports.shareClasses (
      name,
      kind,
      position
    )
    select
      ${name},
      ${input.kind}::text,
      (
        select coalesce(max(position), 0) + 1
        from investorReports.shareClasses
      )
    where not exists (
      select 1
      from investorReports.shareClasses
      where lower(name) = lower(${name})
    )
    returning ${SHARE_CLASS}
  `.first();

  if (!added) {
    throw new ValidationError(`There is already a share class named ${name}.`);
  }

  return added;
}

/**
 * Adds a holder and returns it. A name another holder has is refused, and
 * so is a user who is already linked to a holder.
 *
 * @server
 */
export function addHolder(input: NewHolder): Holder {
  const name = nameOf(input.name, "holder");
  const userId = input.userId ? input.userId : null;

  if (!Object.values(HolderKind).includes(input.kind)) {
    throw new ValidationError("A holder is a founder, an investor, an employee or the option pool.");
  }

  if (userId !== null && !UUID.test(userId)) {
    throw new ValidationError("userId must be the user's id, a UUID.");
  }

  // The insert writes nothing when a holder has the name or the user, in
  // the one statement, so two requests cannot both add it.
  const added = db.query<Holder>`
    insert into investorReports.holders (
      name,
      kind,
      userId
    ) values (
      ${name},
      ${input.kind},
      ${userId}::uuid
    )
    on conflict do nothing
    returning ${HOLDER}
  `.first();

  if (added) {
    return added;
  }

  const taken = db.query<Holder>`
    select ${HOLDER}
    from investorReports.holders
    where lower(name) = lower(${name})
  `.first();

  if (taken) {
    throw new ValidationError(`There is already a holder named ${name}.`);
  }

  const linked = db.query<Holder>`
    select ${HOLDER}
    from investorReports.holders
    where userId = ${userId}::uuid
  `.firstOrThrow();

  throw new ValidationError(`That user is already linked to ${linked.name}.`);
}

/* The fields of a holding, checked. Throws ValidationError for what is wrong. */
function checkedHolding(input: SavedHolding): { issuedOn: Day | null; pricePerShareMicros: number | null } {
  if (!Number.isSafeInteger(input.shares) || input.shares <= 0) {
    throw new ValidationError("Shares is a whole number above zero.");
  }

  const issuedOn = input.issuedOn ? input.issuedOn : null;

  if (issuedOn !== null && (!DAY.test(issuedOn) || Number.isNaN(Date.parse(`${issuedOn}T00:00:00Z`)))) {
    throw new ValidationError("The issue day is a day such as 2026-03-01.");
  }

  const pricePerShareMicros = input.pricePerShareMicros ?? null;

  if (pricePerShareMicros !== null && (!Number.isSafeInteger(pricePerShareMicros) || pricePerShareMicros < 0)) {
    throw new ValidationError("The price per share is a number with at most six decimal places, such as 0.0001.");
  }

  if (!UUID.test(input.holderId) || !UUID.test(input.shareClassId)) {
    throw new ValidationError("Choose a holder and a share class.");
  }

  return { issuedOn, pricePerShareMicros };
}

/**
 * Adds a holding, or with an id changes that holding, and returns it.
 *
 * @server
 */
export function saveHolding(input: SavedHolding): Holding {
  const { issuedOn, pricePerShareMicros } = checkedHolding(input);

  const known = db.query<{ holders: number; classes: number }>`
    select
      (select count(*)::int from investorReports.holders where id = ${input.holderId}) as holders,
      (select count(*)::int from investorReports.shareClasses where id = ${input.shareClassId}) as classes
  `.firstOrThrow();

  if (known.holders === 0 || known.classes === 0) {
    throw new ValidationError("Choose a holder and a share class.");
  }

  if (input.id) {
    if (!UUID.test(input.id)) {
      throw new NotFoundError("There is no holding with that id.");
    }

    const changed = db.query<Holding>`
      update investorReports.holdings
      set
        holderId = ${input.holderId},
        shareClassId = ${input.shareClassId},
        shares = ${input.shares},
        issuedOn = ${issuedOn}::date,
        pricePerShareMicros = ${pricePerShareMicros}
      where id = ${input.id}
      returning ${HOLDING}
    `.first();

    if (!changed) {
      throw new NotFoundError("There is no holding with that id.");
    }

    return changed;
  }

  return db.query<Holding>`
    insert into investorReports.holdings (
      holderId,
      shareClassId,
      shares,
      issuedOn,
      pricePerShareMicros
    ) values (
      ${input.holderId},
      ${input.shareClassId},
      ${input.shares},
      ${issuedOn}::date,
      ${pricePerShareMicros}
    )
    returning ${HOLDING}
  `.firstOrThrow();
}

/**
 * Deletes a holding. An id no holding has does nothing.
 *
 * @server
 */
export function deleteHolding(id: string): void {
  if (!UUID.test(id)) {
    return;
  }

  db.query`
    delete from investorReports.holdings
    where id = ${id}
  `;
}
