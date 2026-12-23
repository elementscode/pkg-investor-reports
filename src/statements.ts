import { amount } from "./format";
import { CashFlowSection, FinancialStatements, IncomePeriod, StatementLine } from "./models";

/*
 * The checks a set of financial statements must pass before a report is
 * published with them. The statements come from the app's books through
 * the `statements` hook, and the package does not trust them to add up:
 * every total is compared with the sum of its lines, and the two
 * identities of accounting are checked.
 */

function sum(lines: StatementLine[]): number {
  return lines.reduce((total, line) => total + line.cents, 0);
}

function sumOfSections(sections: CashFlowSection[]): number {
  return sections.reduce((total, section) => total + section.totalCents, 0);
}

/* A total that is not the sum of its lines, as a sentence, or nothing. */
function totalProblem(name: string, totalCents: number, lines: StatementLine[]): string[] {
  if (totalCents === sum(lines)) {
    return [];
  }

  return [`${name} is ${amount(totalCents)}, and its lines add up to ${amount(sum(lines))}.`];
}

/* What does not add up in the income statement of one period. */
function incomeProblems(period: IncomePeriod): string[] {
  const name = `The income statement of ${period.label}`;
  const problems = [
    ...totalProblem(`${name}: total revenue`, period.totalRevenueCents, period.revenue),
    ...totalProblem(`${name}: total cost of sales`, period.totalCostOfSalesCents, period.costOfSales),
    ...totalProblem(`${name}: total operating expenses`, period.totalOperatingExpensesCents, period.operatingExpenses),
  ];

  if (period.grossProfitCents !== period.totalRevenueCents - period.totalCostOfSalesCents) {
    problems.push(`${name}: gross profit is not revenue less cost of sales.`);
  }

  if (period.netIncomeCents !== period.grossProfitCents - period.totalOperatingExpensesCents) {
    problems.push(`${name}: net income is not gross profit less operating expenses.`);
  }

  return problems;
}

/**
 * Everything that does not tie in a set of statements, one sentence each,
 * or an empty list when they tie. The two identities come first:
 *
 * - assets = liabilities + equity, on the balance sheet
 * - closing cash = opening cash + the total of each section, on the cash
 *   flow statement
 *
 * Then each total is compared with the sum of its lines.
 */
export function statementProblems(statements: FinancialStatements): string[] {
  const problems: string[] = [];
  const sheet = statements.balanceSheet;
  const cash = statements.cashFlow;

  if (sheet.totalAssetsCents !== sheet.totalLiabilitiesCents + sheet.totalEquityCents) {
    problems.push(
      `The balance sheet does not tie: assets are ${amount(sheet.totalAssetsCents)}, and liabilities plus equity are ${amount(sheet.totalLiabilitiesCents + sheet.totalEquityCents)}.`,
    );
  }

  const expectedClosingCents = cash.openingCashCents + sumOfSections(cash.sections);

  if (cash.closingCashCents !== expectedClosingCents) {
    problems.push(
      `The cash flow statement does not tie: closing cash is ${amount(cash.closingCashCents)}, and opening cash plus the cash that came in less the cash that went out is ${amount(expectedClosingCents)}.`,
    );
  }

  problems.push(...totalProblem("The balance sheet: total assets", sheet.totalAssetsCents, sheet.assets));
  problems.push(...totalProblem("The balance sheet: total liabilities", sheet.totalLiabilitiesCents, sheet.liabilities));
  problems.push(...totalProblem("The balance sheet: total equity", sheet.totalEquityCents, sheet.equity));

  for (const section of cash.sections) {
    problems.push(...totalProblem(`The cash flow statement: ${section.label}`, section.totalCents, section.lines));
  }

  if (cash.netChangeCents !== sumOfSections(cash.sections)) {
    problems.push("The cash flow statement: the net change in cash is not the sum of its sections.");
  }

  problems.push(...incomeProblems(statements.income.current));

  if (statements.income.comparison) {
    problems.push(...incomeProblems(statements.income.comparison));
  }

  return problems;
}
