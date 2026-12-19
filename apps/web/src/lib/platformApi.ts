// Calls to the platform server (apps/api). Unlike data/api.ts, which is the prototype's in-memory
// mock, these are real network requests, so every answer is checked before the screen uses it.

export class PlatformError extends Error {
  constructor(message: string, readonly kind: "unreachable" | "http" | "unexpected" | "timeout", readonly status?: number) {
    super(message);
  }
}

/**
 * The server address a person typed, made safe to call: http only for this computer (localhost),
 * https for anything else; no user name, query or fragment. Returns null if it is not acceptable.
 */
export function normaliseServerAddress(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  let url: URL;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(text) ? text : `http://${text}`);
  } catch {
    return null;
  }
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]";
  if (url.username || url.password || url.search || url.hash) return null;
  if (url.protocol === "http:" && !local) return null;
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  return `${url.protocol}//${url.host}${url.pathname.replace(/\/+$/, "")}`;
}

type Fetch = typeof fetch;

function detailOf(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const d = (body as { detail?: unknown }).detail;
  if (typeof d === "string") return d.slice(0, 300);
  if (Array.isArray(d) && d[0] && typeof d[0] === "object" && typeof (d[0] as { msg?: unknown }).msg === "string") return String((d[0] as { msg: string }).msg).slice(0, 300);
  return null;
}

export async function request(base: string, path: string, init: RequestInit & { timeoutMs?: number } = {}, fetcher: Fetch = fetch): Promise<unknown> {
  const { timeoutMs = 15000, ...rest } = init;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetcher(`${base}${path}`, { ...rest, mode: "cors", credentials: "omit", cache: "no-store", signal: controller.signal });
  } catch {
    if (controller.signal.aborted) throw new PlatformError("The platform server took too long to answer.", "timeout");
    throw new PlatformError("The platform server could not be reached from this browser.", "unreachable");
  } finally {
    clearTimeout(timer);
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) throw new PlatformError(detailOf(body) ?? `The platform server answered with an error (HTTP ${res.status}).`, "http", res.status);
  if (body === null) throw new PlatformError("The platform server's answer could not be read.", "unexpected", res.status);
  return body;
}

// ---- Answer checks ---------------------------------------------------------------------------

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown) => (typeof v === "string" ? v : null);
const int = (v: unknown) => (typeof v === "number" && Number.isInteger(v) ? v : null);
function bad(what: string): never {
  throw new PlatformError(`The platform server's answer about ${what} was not in the expected form.`, "unexpected");
}

export interface ZohoStatus {
  configured: boolean;
  missing: string[];
  dataCentre: string;
  connected: boolean;
  connection: { dataCentre: string; scope: string; connectedBy: string; connectedAt: string } | null;
}

export function parseStatus(v: unknown): ZohoStatus {
  if (!isObj(v) || typeof v.configured !== "boolean" || typeof v.connected !== "boolean" || !Array.isArray(v.missing)) bad("the Zoho Books connection");
  const c = v.connection;
  let connection: ZohoStatus["connection"] = null;
  if (v.connected) {
    if (!isObj(c)) bad("the Zoho Books connection");
    connection = { dataCentre: str(c.data_centre) ?? "", scope: str(c.scope) ?? "", connectedBy: str(c.connected_by) ?? "", connectedAt: str(c.connected_at) ?? "" };
  }
  return { configured: v.configured, connected: v.connected, missing: v.missing.filter((m): m is string => typeof m === "string"), dataCentre: str(v.data_centre) ?? "", connection };
}

export interface ZohoOrganisation { id: string; name: string; isDefault: boolean; currency: string | null }

export function parseOrganisations(v: unknown): ZohoOrganisation[] {
  if (!isObj(v) || !Array.isArray(v.organizations)) bad("organisations");
  return v.organizations.map((o) => {
    if (!isObj(o) || !str(o.organization_id) || !/^[0-9]{1,30}$/.test(o.organization_id as string)) bad("organisations");
    return { id: o.organization_id as string, name: str(o.name) ?? "(no name)", isDefault: o.is_default_org === true, currency: str(o.currency_code) };
  });
}

export type TbStatus = "balanced" | "ambiguous" | "not-balanced" | "empty";
export interface ZohoTbRow { accountId: string; code: string; name: string; type: string; debit: number; credit: number }
export interface ZohoReading { sign: string; parents: string; debit: number; credit: number; difference: number }
export interface ZohoTrialBalance {
  organisationId: string;
  fetchedAt: string;
  status: TbStatus;
  sign: string | null;
  parents: string | null;
  debit: number;
  credit: number;
  difference: number;
  accountsRead: number;
  zeroBalance: number;
  unknownTypes: string[];
  unreadable: string[];
  readings: ZohoReading[];
  rows: ZohoTbRow[];
}

const STATUSES: TbStatus[] = ["balanced", "ambiguous", "not-balanced", "empty"];
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

export function parseTrialBalance(v: unknown): ZohoTrialBalance {
  if (!isObj(v) || v.amounts_in !== "paise" || !STATUSES.includes(v.status as TbStatus) || !Array.isArray(v.rows)) bad("the trial balance");
  const debit = int(v.debit), credit = int(v.credit), difference = int(v.difference);
  if (debit === null || credit === null || difference === null || debit - credit !== difference) bad("the trial balance");
  const rows = v.rows.map((r) => {
    if (!isObj(r)) bad("the trial balance");
    const d = int(r.debit), c = int(r.credit);
    if (d === null || c === null || d < 0 || c < 0) bad("the trial balance");
    return { accountId: str(r.account_id) ?? "", code: str(r.account_code) ?? "", name: str(r.account_name) ?? "", type: str(r.account_type) ?? "", debit: d, credit: c };
  });
  // The totals must be the sum of the rows, whatever the server says.
  if (rows.reduce((s, r) => s + r.debit, 0) !== debit || rows.reduce((s, r) => s + r.credit, 0) !== credit) bad("the trial balance");
  const readings = (Array.isArray(v.readings) ? v.readings : []).filter(isObj).map((r) => ({
    sign: str(r.sign) ?? "", parents: str(r.parents) ?? "", debit: int(r.debit) ?? 0, credit: int(r.credit) ?? 0, difference: int(r.difference) ?? 0,
  }));
  return {
    organisationId: str(v.organization_id) ?? "", fetchedAt: str(v.fetched_at) ?? "", status: v.status as TbStatus,
    sign: str(v.sign), parents: str(v.parents), debit, credit, difference,
    accountsRead: int(v.accounts_read) ?? rows.length, zeroBalance: int(v.zero_balance) ?? 0,
    unknownTypes: strings(v.unknown_types), unreadable: strings(v.unreadable), readings, rows,
  };
}

// ---- Zoho Books calls ------------------------------------------------------------------------

const ZB = "/integrations/zoho-books";

export const zohoBooks = {
  connectUrl: (base: string) => `${base}${ZB}/connect`,
  health: async (base: string, f?: Fetch) => {
    const body = await request(base, "/health", { timeoutMs: 8000 }, f);
    if (!isObj(body) || body.ok !== true) bad("its health");
    return true;
  },
  status: async (base: string, f?: Fetch) => parseStatus(await request(base, `${ZB}/status`, {}, f)),
  organisations: async (base: string, f?: Fetch) => parseOrganisations(await request(base, `${ZB}/organizations`, { timeoutMs: 30000 }, f)),
  trialBalance: async (base: string, orgId: string, f?: Fetch) => {
    if (!/^[0-9]{1,30}$/.test(orgId)) throw new PlatformError("That organisation id is not valid.", "unexpected");
    return parseTrialBalance(await request(base, `${ZB}/organizations/${orgId}/trial-balance`, { timeoutMs: 60000 }, f));
  },
  disconnect: async (base: string, f?: Fetch) => {
    const body = await request(base, `${ZB}/disconnect`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm: "disconnect" }) }, f);
    if (!isObj(body) || typeof body.disconnected !== "boolean") bad("the disconnection");
    return { disconnected: body.disconnected, revokedAtZoho: body.revoked_at_zoho === true, detail: str(body.detail) };
  },
};
