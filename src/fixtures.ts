import {
  FinancialStatements,
  Quarter,
  ReportNumbers,
  firstDayOfQuarter,
  lastDayOfQuarter,
  quarterName,
} from "./models";

/*
 * Invented numbers and statements for the package's tests. Nothing in a
 * release imports this file.
 */

/** The headline numbers of a company that burns: $600,000 of cash at $100,000 a month. */
export function burningNumbers(quarter: Quarter): ReportNumbers {
  return {
    asOf: lastDayOfQuarter(quarter),
    currency: "USD",
    cashCents: 60000000,
    netBurnCents: 10000000,
    runway: { value: "6 months", detail: "Cash runs out on Sep 30, 2026", tone: "neutral" },
    mrrCents: 4200000,
    mrrGrowthRate: 0.2,
    payingCustomers: 140,
    customerChurnRate: 0.025,
  };
}

/** The same company once its cash grows. */
export function growingNumbers(quarter: Quarter): ReportNumbers {
  return {
    ...burningNumbers(quarter),
    cashCents: 72000000,
    netBurnCents: -4000000,
    runway: { value: "Not burning", detail: "Cash is level, so it does not run out", tone: "good" },
  };
}

/**
 * Statements that tie. Assets of $620,000 are liabilities of $10,000 plus
 * equity of $610,000. Cash opened at $900,000, operations used $300,000,
 * and it closed at $600,000.
 */
export function tiedStatements(quarter: Quarter): FinancialStatements {
  return {
    currency: "USD",
    income: {
      current: {
        label: quarterName(quarter),
        from: firstDayOfQuarter(quarter),
        to: lastDayOfQuarter(quarter),
        revenue: [{ label: "Subscriptions", cents: 11700000 }],
        totalRevenueCents: 11700000,
        costOfSales: [{ label: "Hosting", cents: 1700000 }],
        totalCostOfSalesCents: 1700000,
        grossProfitCents: 10000000,
        operatingExpenses: [
          { label: "Payroll", cents: 30000000 },
          { label: "Software", cents: 8000000 },
        ],
        totalOperatingExpensesCents: 38000000,
        netIncomeCents: -28000000,
      },
      comparison: null,
    },
    balanceSheet: {
      asOf: lastDayOfQuarter(quarter),
      assets: [
        { label: "Cash", cents: 60000000 },
        { label: "Accounts receivable", cents: 2000000 },
      ],
      totalAssetsCents: 62000000,
      liabilities: [{ label: "Credit card", cents: 1000000 }],
      totalLiabilitiesCents: 1000000,
      equity: [
        { label: "Common stock", cents: 2000000 },
        { label: "Preferred stock", cents: 150000000 },
        { label: "Retained earnings", cents: -91000000 },
      ],
      totalEquityCents: 61000000,
    },
    cashFlow: {
      from: firstDayOfQuarter(quarter),
      to: lastDayOfQuarter(quarter),
      openingCashCents: 90000000,
      sections: [
        {
          label: "Operating activities",
          lines: [
            { label: "Net income", cents: -28000000 },
            { label: "Change in accounts receivable", cents: -2000000 },
          ],
          totalCents: -30000000,
        },
        { label: "Investing activities", lines: [], totalCents: 0 },
        { label: "Financing activities", lines: [], totalCents: 0 },
      ],
      netChangeCents: -30000000,
      closingCashCents: 60000000,
    },
  };
}

/** The tied statements with $500 more of assets than of liabilities and equity. */
export function untiedBalanceSheet(quarter: Quarter): FinancialStatements {
  const statements = tiedStatements(quarter);

  statements.balanceSheet.assets[0].cents += 50000;
  statements.balanceSheet.totalAssetsCents += 50000;

  return statements;
}

/** The tied statements with a closing cash $1 above what the sections add up to. */
export function untiedCashFlow(quarter: Quarter): FinancialStatements {
  const statements = tiedStatements(quarter);

  statements.cashFlow.closingCashCents += 100;

  return statements;
}
