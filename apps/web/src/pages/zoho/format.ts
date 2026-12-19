/** Whole paise to rupees with two decimals, Indian grouping. Blank for zero, as in a printed trial balance. */
export const rupees = (paise: number) => (paise ? (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "");

/** Zoho's account_type ("other_current_asset") as words ("Other current asset"). */
export const accountType = (t: string) => (t ? t.charAt(0).toUpperCase() + t.slice(1).replace(/_/g, " ") : "Unknown");

export function localTime(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}
