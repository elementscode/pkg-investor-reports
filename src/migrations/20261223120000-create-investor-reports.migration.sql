-- create investor reports
--
-- The quarterly reports a company writes for its investors, and the cap
-- table those reports include, in their own schema. A report is the
-- quarter's financial statements, the cap table and one written update.
--
-- Every statement can run twice without error, and names only the
-- investorReports schema.

create schema if not exists investorReports;

-- draft: the founder is writing it, its statements and cap table are read
-- live, and no investor sees it. published: investors read it, and it no
-- longer changes.
do $$
begin
  create type investorReports.reportStatus as enum ('draft', 'published');
exception
  when duplicate_object then null;
end;
$$;

-- common: ordinary shares. preferred: shares sold to investors in a round.
-- optionPool: shares set aside for employee options.
do $$
begin
  create type investorReports.shareClassKind as enum ('common', 'preferred', 'optionPool');
exception
  when duplicate_object then null;
end;
$$;

-- pool is the holder of option pool shares that no person has been granted.
do $$
begin
  create type investorReports.holderKind as enum ('founder', 'investor', 'employee', 'pool');
exception
  when duplicate_object then null;
end;
$$;

create or replace function investorReports.touchUpdatedAt()
returns trigger
language plpgsql
as $$
begin
  new.updatedAt = now();
  return new;
end;
$$;

create table if not exists investorReports.reports (
  id uuid primary key default uuidGenerateV7(),
  createdAt timestamptz not null default now(),
  updatedAt timestamptz not null default now(),

  -- The quarter the report covers: a calendar year and a quarter from 1 to 4.
  year integer not null,
  quarter smallint not null,

  -- When the report was published. Null for a draft.
  publishedAt timestamptz,

  -- A report is published once it has the time it was published. The
  -- status is worked out from that time and is never written.
  status investorReports.reportStatus not null generated always as (
    case
      when publishedAt is null then 'draft'::investorReports.reportStatus
      else 'published'::investorReports.reportStatus
    end
  ) stored,

  -- The update the founder wrote, as Markdown. Null when it is not written.
  updateText text,

  -- The statements, the cap table and the headline numbers as they were
  -- when the report was published. Null for a draft.
  snapshot jsonb,

  constraint reportsQuarterOnce unique (year, quarter),
  constraint reportsYearRange check (year between 1900 and 9999),
  constraint reportsQuarterRange check (quarter between 1 and 4),
  constraint reportsUpdateTextGiven check (updateText <> ''),

  -- A published report has its snapshot. A draft has none.
  constraint reportsPublishedHasSnapshot check ((publishedAt is not null) = (snapshot is not null))
);

comment on column investorReports.reports.snapshot is
  'The report as of publication, in the shape of the ReportSnapshot type: a version number, the financial statements, the cap table and the headline numbers. A published report is a frozen document: it shows this copy and never the live books or the live cap table, so what an investor read does not change when they do. The copy is kept as one JSON document for that reason, and nothing queries inside it.';

create index if not exists reportsStatusPeriod
  on investorReports.reports (status, year desc, quarter desc);

create or replace trigger reportsTouchUpdatedAt
  before update on investorReports.reports
  for each row execute function investorReports.touchUpdatedAt();

-- The classes of stock the company has issued or set aside.
create table if not exists investorReports.shareClasses (
  id uuid primary key default uuidGenerateV7(),
  createdAt timestamptz not null default now(),
  updatedAt timestamptz not null default now(),

  name text not null,
  kind investorReports.shareClassKind not null,

  -- The order of the classes on the cap table, the lowest first.
  position integer not null default 0,

  constraint shareClassesNameGiven check (btrim(name) <> '')
);

create unique index if not exists shareClassesNameOnce
  on investorReports.shareClasses (lower(name));

create index if not exists shareClassesPosition
  on investorReports.shareClasses (position, name);

create or replace trigger shareClassesTouchUpdatedAt
  before update on investorReports.shareClasses
  for each row execute function investorReports.touchUpdatedAt();

-- Everyone who holds shares: a founder, an investor, an employee, or the
-- option pool itself.
create table if not exists investorReports.holders (
  id uuid primary key default uuidGenerateV7(),
  createdAt timestamptz not null default now(),
  updatedAt timestamptz not null default now(),

  name text not null,
  kind investorReports.holderKind not null,

  -- The app's user who signs in as this holder, such as a partner at a
  -- fund. Null for a holder nobody signs in as.
  userId uuid,

  constraint holdersNameGiven check (btrim(name) <> '')
);

comment on column investorReports.holders.userId is
  'The id of the app''s user who signs in as this holder. It points at a row of the app''s users, which are in another package, so it has no foreign key.';

create unique index if not exists holdersNameOnce
  on investorReports.holders (lower(name));

create unique index if not exists holdersUserOnce
  on investorReports.holders (userId)
  where userId is not null;

create or replace trigger holdersTouchUpdatedAt
  before update on investorReports.holders
  for each row execute function investorReports.touchUpdatedAt();

-- One issue of shares of a class to a holder. A holder with two grants of
-- the same class has two rows. Percentages are computed from these rows
-- and are never stored.
create table if not exists investorReports.holdings (
  id uuid primary key default uuidGenerateV7(),
  createdAt timestamptz not null default now(),
  updatedAt timestamptz not null default now(),

  holderId uuid not null references investorReports.holders (id) on delete restrict,
  shareClassId uuid not null references investorReports.shareClasses (id) on delete restrict,

  shares bigint not null,

  -- The day the shares were issued. Null when it is not recorded.
  issuedOn date,

  -- What one share cost, in millionths of one unit of the currency, so a
  -- price is exact to six decimal places: founders' shares are often
  -- issued at $0.0001 a share, which is 100 here and less than a cent.
  -- Null when it is not recorded.
  pricePerShareMicros bigint,

  constraint holdingsSharesPositive check (shares > 0),
  constraint holdingsPriceNotNegative check (pricePerShareMicros >= 0)
);

create index if not exists holdingsHolder
  on investorReports.holdings (holderId);

create index if not exists holdingsShareClass
  on investorReports.holdings (shareClassId);

create or replace trigger holdingsTouchUpdatedAt
  before update on investorReports.holdings
  for each row execute function investorReports.touchUpdatedAt();
