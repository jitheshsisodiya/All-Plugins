import { formatCompact, formatMoney, formatNumber } from "@firmos/ui";
import { usePrefs } from "./prefs";

/** Money and number formatters that follow the user's lakh/crore or international preference. */
export function useFormat() {
  const { numberStyle: style } = usePrefs();
  return {
    style,
    money: (n: number, decimals = 0) => formatMoney(n, { style, decimals }),
    compact: (n: number) => formatCompact(n, style),
    number: (n: number) => formatNumber(n, style),
  };
}
