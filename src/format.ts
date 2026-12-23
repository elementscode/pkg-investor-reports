/* How the templates write money, statement amounts, counts, rates and days. */

const whole = new Map<string, Intl.NumberFormat>();

/** An amount of whole cents in whole units of its currency, such as "$12,400". */
export function money(cents: number, currency: string = "USD"): string {
  const code = currency || "USD";
  let formatter = whole.get(code);

  if (!formatter) {
    formatter = new Intl.NumberFormat("en-US", { style: "currency", currency: code, maximumFractionDigits: 0 });
    whole.set(code, formatter);
  }

  return formatter.format(cents / 100);
}

const counts = new Intl.NumberFormat("en-US");

/** A count such as "1,204". */
export function count(value: number): string {
  return counts.format(value);
}

/** A fraction as a percentage with one decimal: 0.054 is "5.4%". */
export function percent(rate: number): string {
  return `${(rate * 100).toFixed(1)}%`;
}

/** A fraction as a percentage with its sign: 0.054 is "+5.4%". */
export function signedPercent(rate: number): string {
  return rate > 0 ? `+${percent(rate)}` : percent(rate);
}

const DAY: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeZone: "UTC" };

/** A day such as "2026-12-14" as "Dec 14, 2026", or "" for none. */
export function dayName(day: string | null): string {
  if (!day) {
    return "";
  }

  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", DAY);
}

const amounts = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * An amount of whole cents as a statement writes it: two decimal places,
 * no currency sign, and an amount below zero in parentheses. 123456 is
 * "1,234.56" and -123456 is "(1,234.56)".
 */
export function amount(cents: number): string {
  const text = amounts.format(Math.abs(cents) / 100);

  return cents < 0 ? `(${text})` : text;
}

/** A fraction as a percentage with two decimals, as a cap table writes it: 0.25 is "25.00%". */
export function sharePercent(fraction: number): string {
  return `${(fraction * 100).toFixed(2)}%`;
}
