// Number and date formatting for an Indian CA firm: Indian digit grouping, lakh/crore, Dr/Cr, brackets.

export type NumberStyle = "indian" | "international";

const grouping = (style: NumberStyle) => (style === "indian" ? "en-IN" : "en-US");

/** ₹12,34,567.00 (Indian) or ₹1,234,567.00 (international). Negative amounts in brackets when `brackets`. */
export function formatMoney(
  amount: number,
  { style = "indian", decimals = 0, brackets = false, symbol = true }: { style?: NumberStyle; decimals?: number; brackets?: boolean; symbol?: boolean } = {},
): string {
  if (!Number.isFinite(amount)) return "–";
  const text = new Intl.NumberFormat(grouping(style), { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(Math.abs(amount));
  const withSymbol = symbol ? `₹${text}` : text;
  if (amount < 0) return brackets ? `(${withSymbol})` : `-${withSymbol}`;
  return withSymbol;
}

/** Short form for KPIs: ₹4.82 Cr / ₹36.5 L / ₹82.4K (Indian) or ₹48.2M / ₹3.65M (international). */
export function formatCompact(amount: number, style: NumberStyle = "indian"): string {
  if (!Number.isFinite(amount)) return "–";
  const sign = amount < 0 ? "-" : "";
  const a = Math.abs(amount);
  const fix = (n: number) => (n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2)).replace(/\.0+$|(\.\d*[1-9])0+$/, "$1");
  if (style === "indian") {
    if (a >= 1e7) return `${sign}₹${fix(a / 1e7)} Cr`;
    if (a >= 1e5) return `${sign}₹${fix(a / 1e5)} L`;
    if (a >= 1e3) return `${sign}₹${fix(a / 1e3)}K`;
    return `${sign}₹${Math.round(a)}`;
  }
  if (a >= 1e9) return `${sign}₹${fix(a / 1e9)}B`;
  if (a >= 1e6) return `${sign}₹${fix(a / 1e6)}M`;
  if (a >= 1e3) return `${sign}₹${fix(a / 1e3)}K`;
  return `${sign}₹${Math.round(a)}`;
}

/** Accounting balance with Dr/Cr suffix: positive = debit. */
export function formatDrCr(amount: number, style: NumberStyle = "indian"): string {
  if (amount === 0) return "0.00";
  return `${formatMoney(Math.abs(amount), { style, decimals: 2, symbol: false })} ${amount > 0 ? "Dr" : "Cr"}`;
}

export function formatPercent(value: number, decimals = 0): string {
  if (!Number.isFinite(value)) return "–";
  return `${value.toFixed(decimals)}%`;
}

export function formatNumber(value: number, style: NumberStyle = "indian"): string {
  return new Intl.NumberFormat(grouping(style)).format(value);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-09-30" → "30 Sep 2026". Date-only strings are read as local dates, never shifted by time zone. */
export function formatDate(iso: string, { year = true }: { year?: boolean } = {}): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}${year ? ` ${m[1]}` : ""}`;
}

/** Whole days from `from` to `to` (both YYYY-MM-DD). Negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  const d = (s: string) => {
    const [y, mo, da] = s.split("-").map(Number);
    return Date.UTC(y, mo - 1, da);
  };
  return Math.round((d(to) - d(from)) / 86_400_000);
}

/** "in 3 days", "today", "2 days overdue". */
export function relativeDue(due: string, today: string): string {
  const n = daysBetween(today, due);
  if (n === 0) return "Due today";
  if (n === 1) return "Due tomorrow";
  if (n > 1) return `Due in ${n} days`;
  return n === -1 ? "1 day overdue" : `${-n} days overdue`;
}

/** Indian financial year label for a date: 2026-12-18 → "2026-27". */
export function financialYear(iso: string): string {
  const [y, m] = iso.split("-").map(Number);
  const start = m >= 4 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}
