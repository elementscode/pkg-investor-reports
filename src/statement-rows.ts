import { amount } from "./format";
import { BalanceSheet, CashFlowStatement, IncomePeriod, IncomeStatement, StatementLine } from "./models";

/*
 * The rows of each financial statement as its table prints them. A
 * statement is a list of rows with one caption and one figure for each
 * column, so the three tables share one template and one stylesheet.
 */

/** How a row of a statement is drawn. */
export enum RowKind {
  /** The name of a group of lines, with no figure. */
  Heading = "heading",

  /** One line of a group, indented under its heading. */
  Line = "line",

  /** The sum of a group, under a single rule. */
  Subtotal = "subtotal",

  /** A result of the statement, under a single rule and over a double one. */
  Total = "total",

  /** A figure that is neither a line of a group nor a sum, such as the cash a period opened with. */
  Plain = "plain",
}

/** One figure of a row. id is the number of its column, from 0. */
export interface Figure {
  id: number;
  text: string;
}

/** One row of a statement: a caption and one figure for each column, already written as text. */
export interface StatementRow {
  id: string;
  kind: RowKind;
  label: string;

  /** One figure for each column. "" for a heading, or for a line the column's period does not have. */
  figures: Figure[];
}

function heading(id: string, label: string, columns: number): StatementRow {
  return { id, kind: RowKind.Heading, label, figures: Array.from({ length: columns }, (_, column) => ({ id: column, text: "" })) };
}

function figures(id: string, kind: RowKind, label: string, cents: (number | null)[]): StatementRow {
  return {
    id,
    kind,
    label,
    figures: cents.map((each, column) => ({ id: column, text: each === null ? "" : amount(each) })),
  };
}

/* The cents of the line with a label, or null when the lines have none. */
function centsOf(lines: StatementLine[], label: string): number | null {
  const found = lines.find((line) => line.label === label);

  return found ? found.cents : null;
}

/* The labels of several lists of lines, each once, in the order they are first seen. */
function labelsOf(lists: StatementLine[][]): string[] {
  const labels: string[] = [];

  for (const lines of lists) {
    for (const line of lines) {
      if (!labels.includes(line.label)) {
        labels.push(line.label);
      }
    }
  }

  return labels;
}

/* The rows of one group of lines over several periods: a row for each label, with a blank where a period has none. */
function groupRows(id: string, lists: StatementLine[][]): StatementRow[] {
  return labelsOf(lists).map((label, index) => {
    return figures(`${id}-${index}`, RowKind.Line, label, lists.map((lines) => centsOf(lines, label)));
  });
}

/** The headings of the income statement's figure columns: the quarter, then the period it is compared with. */
export function incomeColumns(income: IncomeStatement): string[] {
  return income.comparison ? [income.current.label, income.comparison.label] : [income.current.label];
}

/** The rows of the income statement: revenue, cost of sales, gross profit, operating expenses and net income. */
export function incomeRows(income: IncomeStatement): StatementRow[] {
  const periods: IncomePeriod[] = income.comparison ? [income.current, income.comparison] : [income.current];
  const columns = periods.length;
  const hasCostOfSales = periods.some((period) => period.costOfSales.length > 0);
  const rows: StatementRow[] = [];

  rows.push(heading("revenue", "Revenue", columns));
  rows.push(...groupRows("revenue", periods.map((period) => period.revenue)));
  rows.push(figures("revenue-total", RowKind.Subtotal, "Total revenue", periods.map((period) => period.totalRevenueCents)));

  if (hasCostOfSales) {
    rows.push(heading("cost", "Cost of sales", columns));
    rows.push(...groupRows("cost", periods.map((period) => period.costOfSales)));
    rows.push(figures("cost-total", RowKind.Subtotal, "Total cost of sales", periods.map((period) => period.totalCostOfSalesCents)));
    rows.push(figures("gross", RowKind.Total, "Gross profit", periods.map((period) => period.grossProfitCents)));
  }

  rows.push(heading("operating", "Operating expenses", columns));
  rows.push(...groupRows("operating", periods.map((period) => period.operatingExpenses)));
  rows.push(figures("operating-total", RowKind.Subtotal, "Total operating expenses", periods.map((period) => period.totalOperatingExpensesCents)));
  rows.push(figures("net", RowKind.Total, "Net income", periods.map((period) => period.netIncomeCents)));

  return rows;
}

/** The rows of the balance sheet: assets, then liabilities and equity, each with its total. */
export function balanceRows(sheet: BalanceSheet): StatementRow[] {
  return [
    heading("assets", "Assets", 1),
    ...groupRows("assets", [sheet.assets]),
    figures("assets-total", RowKind.Total, "Total assets", [sheet.totalAssetsCents]),
    heading("liabilities", "Liabilities", 1),
    ...groupRows("liabilities", [sheet.liabilities]),
    figures("liabilities-total", RowKind.Subtotal, "Total liabilities", [sheet.totalLiabilitiesCents]),
    heading("equity", "Equity", 1),
    ...groupRows("equity", [sheet.equity]),
    figures("equity-total", RowKind.Subtotal, "Total equity", [sheet.totalEquityCents]),
    figures(
      "claims-total",
      RowKind.Total,
      "Total liabilities and equity",
      [sheet.totalLiabilitiesCents + sheet.totalEquityCents],
    ),
  ];
}

/** The rows of the cash flow statement: opening cash, each section with its total, the net change and closing cash. */
export function cashFlowRows(cash: CashFlowStatement): StatementRow[] {
  const rows: StatementRow[] = [
    figures("opening", RowKind.Plain, "Cash at the start of the quarter", [cash.openingCashCents]),
  ];

  cash.sections.forEach((section, index) => {
    rows.push(heading(`section-${index}`, section.label, 1));
    rows.push(...groupRows(`section-${index}`, [section.lines]));
    rows.push(figures(`section-${index}-total`, RowKind.Subtotal, `Net cash from ${lowerFirst(section.label)}`, [section.totalCents]));
  });

  rows.push(figures("change", RowKind.Subtotal, "Net change in cash", [cash.netChangeCents]));
  rows.push(figures("closing", RowKind.Total, "Cash at the end of the quarter", [cash.closingCashCents]));

  return rows;
}

function lowerFirst(text: string): string {
  return text.slice(0, 1).toLowerCase() + text.slice(1);
}
