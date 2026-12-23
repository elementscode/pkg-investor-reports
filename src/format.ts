/* How the templates write money, counts, rates, months and days. */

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

const compact = new Map<string, Intl.NumberFormat>();

/** An amount of whole units for a chart's axis, such as "$620K". */
export function compactMoney(amount: number, currency: string = "USD"): string {
  const code = currency || "USD";
  let formatter = compact.get(code);

  if (!formatter) {
    formatter = new Intl.NumberFormat("en-US", { style: "currency", currency: code, notation: "compact" });
    compact.set(code, formatter);
  }

  return formatter.format(amount);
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

const MONTH: Intl.DateTimeFormatOptions = { month: "short", year: "2-digit", timeZone: "UTC" };

/** A month such as "2026-12" as "Dec 26". */
export function monthName(month: string): string {
  return new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-US", MONTH);
}

const DAY: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeZone: "UTC" };

/** A day such as "2026-12-14" as "Dec 14, 2026", or "" for none. */
export function dayName(day: string | null): string {
  if (!day) {
    return "";
  }

  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", DAY);
}

/** The paragraphs of a written section: its lines, with the empty ones left out. */
export function paragraphs(text: string | null): string[] {
  return (text ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
}
