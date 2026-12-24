import { db, test, equal, throws } from "@elements/app";
import { HolderKind, ReportStatus, ShareClassKind } from "./models";

/*
 * Each column that holds one of a list of values: the column, its check
 * constraint under the name Postgres stores, which is the migration's name
 * in snake_case, and the TypeScript enum that is the list.
 */
const VALUE_COLUMNS = [
  {
    column: "investorReports.reports.status",
    constraint: "reports_status_check",
    values: Object.values(ReportStatus) as string[],
  },
  {
    column: "investorReports.shareClasses.kind",
    constraint: "share_classes_kind_check",
    values: Object.values(ShareClassKind) as string[],
  },
  {
    column: "investorReports.holders.kind",
    constraint: "holders_kind_check",
    values: Object.values(HolderKind) as string[],
  },
];

/*
 * The values each check constraint of the package's tables allows, by the
 * constraint's stored name, in the order the migration lists them. The
 * tables are named in the query, because Elements converts a name written
 * in the SQL and passes a ${} value as it is.
 */
function allowedValues(): Record<string, string[]> {
  const rows = db.query<{ name: string; definition: string }>`
    select
      held.conname as name,
      pg_get_constraintdef(held.oid) as definition
    from pg_constraint as held
    where
      held.contype = 'c'
      and held.conrelid in (
        'investorReports.reports'::regclass,
        'investorReports.shareClasses'::regclass,
        'investorReports.holders'::regclass
      )
  `.all();

  const allowed: Record<string, string[]> = {};

  for (const row of rows) {
    allowed[row.name] = [...row.definition.matchAll(/'((?:[^']|'')*)'::text/g)].map((found) => found[1]);
  }

  return allowed;
}

test("investor reports schema", () => {
  test("each check constraint allows exactly the values of its TypeScript enum", () => {
    const constraints = allowedValues();

    for (const each of VALUE_COLUMNS) {
      const allowed = constraints[each.constraint] ?? [];
      const where = `${each.column} (${each.constraint})`;

      for (const value of each.values) {
        equal(allowed.includes(value), true, `${where} does not allow "${value}", a value of the enum`);
      }

      for (const value of allowed) {
        equal(each.values.includes(value), true, `${where} allows "${value}", which the enum does not have`);
      }

      equal(allowed, each.values, `${where} lists its values in another order than the enum`);
    }
  });

  test("a share class kind outside the list is refused", () => {
    throws(() => db.query`
      insert into investorReports.shareClasses (
        name,
        kind
      ) values (
        'Schema Values Class',
        'warrant'
      )
    `);
  });

  test("a holder kind outside the list is refused", () => {
    throws(() => db.query`
      insert into investorReports.holders (
        name,
        kind
      ) values (
        'Schema Values Holder',
        'advisor'
      )
    `);
  });
});
