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
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const str = (v: unknown) => (typeof v === "string" ? v : null);
const int = (v: unknown) => (typeof v === "number" && Number.isInteger(v) ? v : null);
function bad(what: string): never {
  throw new PlatformError(`The platform server's answer about ${what} was not in the expected form.`, "unexpected");
}

export interface ZohoLogin {
  id: string;
  dataCentre: string;
  connectedBy: string;
  connectedAt: string;
  via: "staff" | "invite";
  inviteClient: { id: string; name: string } | null;
  organisations: { id: string; name: string }[];
}
export interface ZohoStatus { configured: boolean; missing: string[]; dataCentre: string; logins: ZohoLogin[]; openInvites: number }

const CONN_ID = /^[0-9a-f]{1,32}$/;
const clientRef = (v: unknown) => (isObj(v) && str(v.id) && str(v.name) ? { id: v.id as string, name: v.name as string } : null);

export function parseStatus(v: unknown): ZohoStatus {
  if (!isObj(v) || typeof v.configured !== "boolean" || !Array.isArray(v.missing) || !Array.isArray(v.connections)) bad("the Zoho Books connection");
  const logins = v.connections.map((c): ZohoLogin => {
    if (!isObj(c) || !str(c.id) || !CONN_ID.test(c.id as string)) bad("the Zoho Books connection");
    const orgs = Array.isArray(c.organisations) ? c.organisations.filter(isObj) : [];
    return {
      id: c.id as string, dataCentre: str(c.data_centre) ?? "", connectedBy: str(c.connected_by) ?? "", connectedAt: str(c.connected_at) ?? "",
      via: c.via === "invite" ? "invite" : "staff", inviteClient: clientRef(c.invite_client),
      organisations: orgs.map((o) => ({ id: str(o.organization_id) ?? "", name: str(o.name) ?? "" })),
    };
  });
  return { configured: v.configured, missing: v.missing.filter((m): m is string => typeof m === "string"), dataCentre: str(v.data_centre) ?? "", logins, openInvites: int(v.open_invites) ?? 0 };
}

export interface ZohoOrgLink { clientId: string; clientName: string; linkedBy: string; linkedAt: string }
export interface ZohoOrganisation { id: string; name: string; currency: string | null; logins: string[]; link: ZohoOrgLink | null; suggestedClient: { id: string; name: string } | null }
export interface ZohoProblem { loginId: string; connectedBy: string; message: string }

const ORG_ID = /^[0-9]{1,30}$/;

export function parseOrganisations(v: unknown): { organisations: ZohoOrganisation[]; problems: ZohoProblem[] } {
  if (!isObj(v) || !Array.isArray(v.organizations)) bad("organisations");
  const organisations = v.organizations.map((o): ZohoOrganisation => {
    if (!isObj(o) || !str(o.organization_id) || !ORG_ID.test(o.organization_id as string)) bad("organisations");
    const l = o.link;
    return {
      id: o.organization_id as string, name: str(o.name) ?? "(no name)", currency: str(o.currency_code),
      logins: strings(o.connections),
      link: isObj(l) && str(l.client_id) ? { clientId: l.client_id as string, clientName: str(l.client_name) ?? "", linkedBy: str(l.linked_by) ?? "", linkedAt: str(l.linked_at) ?? "" } : null,
      suggestedClient: clientRef(o.suggested_client),
    };
  });
  const problems = (Array.isArray(v.problems) ? v.problems : []).filter(isObj).map((p) => ({ loginId: str(p.connection_id) ?? "", connectedBy: str(p.connected_by) ?? "", message: str(p.message) ?? "" }));
  return { organisations, problems };
}

export interface ZohoClientOrg { id: string; name: string; linkedBy: string; linkedAt: string }

export function parseClientOrganisations(v: unknown): ZohoClientOrg[] {
  if (!isObj(v) || !Array.isArray(v.organizations)) bad("the client's organisations");
  return v.organizations.map((o) => {
    if (!isObj(o) || !str(o.organization_id) || !ORG_ID.test(o.organization_id as string)) bad("the client's organisations");
    return { id: o.organization_id as string, name: str(o.organization_name) ?? "", linkedBy: str(o.linked_by) ?? "", linkedAt: str(o.linked_at) ?? "" };
  });
}

export type InviteState = "open" | "used" | "expired" | "cancelled";
export interface ZohoInvite { id: string; clientId: string; clientName: string; createdBy: string; createdAt: string; expiresAt: number; state: InviteState }

function parseInvite(i: unknown): ZohoInvite {
  if (!isObj(i) || !str(i.id) || !/^[0-9a-f]{12}$/.test(i.id as string)) bad("invitations");
  const state = (["open", "used", "expired", "cancelled"] as InviteState[]).includes(i.state as InviteState) ? (i.state as InviteState) : "expired";
  return { id: i.id as string, clientId: str(i.client_id) ?? "", clientName: str(i.client_name) ?? "", createdBy: str(i.created_by) ?? "", createdAt: str(i.created_at) ?? "", expiresAt: typeof i.expires_at === "number" ? i.expires_at : 0, state };
}

export function parseInvites(v: unknown): ZohoInvite[] {
  if (!isObj(v) || !Array.isArray(v.invites)) bad("invitations");
  return v.invites.map(parseInvite);
}

/** A new invitation and its link. The link must be an ordinary web address on the platform server. */
export function parseNewInvite(v: unknown, base: string): { invite: ZohoInvite; url: string } {
  if (!isObj(v) || !str(v.url)) bad("the invitation");
  let url: URL;
  try {
    url = new URL(v.url as string);
  } catch {
    bad("the invitation");
  }
  const server = new URL(base);
  if (url.protocol !== server.protocol || url.host !== server.host || !url.searchParams.get("token")) bad("the invitation");
  return { invite: parseInvite(v.invite), url: url.toString() };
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

const json = (body: unknown): RequestInit => ({ headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const orgPath = (orgId: string) => {
  if (!ORG_ID.test(orgId)) throw new PlatformError("That organisation id is not valid.", "unexpected");
  return `${ZB}/organizations/${orgId}`;
};

export const zohoBooks = {
  connectUrl: (base: string) => `${base}${ZB}/connect`,
  health: async (base: string, f?: Fetch) => {
    const body = await request(base, "/health", { timeoutMs: 8000 }, f);
    if (!isObj(body) || body.ok !== true) bad("its health");
    return true;
  },
  status: async (base: string, f?: Fetch) => parseStatus(await request(base, `${ZB}/status`, {}, f)),
  organisations: async (base: string, f?: Fetch) => parseOrganisations(await request(base, `${ZB}/organizations`, { timeoutMs: 45000 }, f)),
  trialBalance: async (base: string, orgId: string, f?: Fetch) => parseTrialBalance(await request(base, `${orgPath(orgId)}/trial-balance`, { timeoutMs: 60000 }, f)),
  link: async (base: string, orgId: string, client: { id: string; name: string }, f?: Fetch) => {
    await request(base, `${orgPath(orgId)}/link`, { method: "PUT", ...json({ client_id: client.id, client_name: client.name }), timeoutMs: 30000 }, f);
  },
  unlink: async (base: string, orgId: string, f?: Fetch) => {
    await request(base, `${orgPath(orgId)}/link`, { method: "DELETE" }, f);
  },
  clientOrganisations: async (base: string, clientId: string, f?: Fetch) => {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(clientId)) throw new PlatformError("That client id is not valid.", "unexpected");
    return parseClientOrganisations(await request(base, `${ZB}/clients/${clientId}/organizations`, {}, f));
  },
  disconnect: async (base: string, loginId: string, f?: Fetch) => {
    if (!CONN_ID.test(loginId)) throw new PlatformError("That login id is not valid.", "unexpected");
    const body = await request(base, `${ZB}/connections/${loginId}/disconnect`, { method: "POST", ...json({ confirm: "disconnect" }) }, f);
    if (!isObj(body) || typeof body.disconnected !== "boolean") bad("the disconnection");
    return { disconnected: body.disconnected, revokedAtZoho: body.revoked_at_zoho === true, linksRemoved: int(body.links_removed) ?? 0, detail: str(body.detail) };
  },
  invites: async (base: string, f?: Fetch) => parseInvites(await request(base, `${ZB}/invites`, {}, f)),
  createInvite: async (base: string, client: { id: string; name: string }, f?: Fetch) =>
    parseNewInvite(await request(base, `${ZB}/invites`, { method: "POST", ...json({ client_id: client.id, client_name: client.name }) }, f), base),
  cancelInvite: async (base: string, inviteId: string, f?: Fetch) => {
    if (!/^[0-9a-f]{12}$/.test(inviteId)) throw new PlatformError("That invitation id is not valid.", "unexpected");
    await request(base, `${ZB}/invites/${inviteId}/cancel`, { method: "POST" }, f);
  },
};
