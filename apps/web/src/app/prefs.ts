// User preferences and UI state shared across the shell. A tiny external store, no extra library.
import { useSyncExternalStore } from "react";
import type { NumberStyle } from "@firmos/ui";
import type { Role } from "../data/types";

export interface Prefs {
  role: Role;
  numberStyle: NumberStyle;
  density: "comfortable" | "compact";
  fy: string;
  sidebarCollapsed: boolean;
  assistantOpen: boolean;
  commandOpen: boolean;
  /** Prototype controls: show loading and error states on demand. */
  slowNetwork: boolean;
  failRequests: boolean;
  /** Address of the platform server (apps/api). Empty until someone sets it; a hosted build sets it at build time. */
  serverUrl: string;
}

const KEY = "firmos.prefs.v1";
const defaults: Prefs = { role: "partner", numberStyle: "indian", density: "comfortable", fy: "2026-27", sidebarCollapsed: false, assistantOpen: false, commandOpen: false, slowNetwork: false, failRequests: false, serverUrl: import.meta.env.VITE_FIRMOS_API_URL ?? "" };
const persisted: (keyof Prefs)[] = ["role", "numberStyle", "density", "fy", "sidebarCollapsed", "serverUrl"];

let state: Prefs = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return { ...defaults, ...Object.fromEntries(persisted.filter((k) => k in saved).map((k) => [k, saved[k]])) };
  } catch {
    return defaults; // storage can be unavailable in sandboxed frames
  }
})();
const listeners = new Set<() => void>();

export function setPrefs(change: Partial<Prefs>) {
  state = { ...state, ...change };
  try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(persisted.map((k) => [k, state[k]])))); } catch { /* not fatal */ }
  listeners.forEach((l) => l());
}
export const getPrefs = () => state;
export function usePrefs(): Prefs {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => state);
}

export const roleLabels: Record<Role, string> = { partner: "Partner", manager: "Manager", article: "Article Assistant", admin: "Super Administrator" };
export const roleUser: Record<Role, string> = { partner: "Ananya Mehta", manager: "Sneha Kapoor", article: "Karthik Reddy", admin: "IT Administrator" };

/** What each role may see. Mirrors the permission matrix in docs/02-product-blueprint.md § 2.4. */
export const can = {
  seeFees: (r: Role) => r === "partner" || r === "manager",
  seeFirmDashboard: (r: Role) => r === "partner",
  approve: (r: Role) => r === "partner",
  signOff: (r: Role) => r === "partner",
  admin: (r: Role) => r === "admin",
  clientData: (r: Role) => r !== "admin", // super admin has no default access to client data
  /** Zoho Books: anyone can connect a Zoho login; partners and managers link organisations to clients and invite clients. */
  zohoLink: (r: Role) => r === "partner" || r === "manager",
  zohoDisconnect: (r: Role) => r === "partner" || r === "admin",
};
