import { describe, expect, it } from "vitest";
import { normaliseServerAddress, parseOrganisations, parseStatus, parseTrialBalance, PlatformError, request, zohoBooks } from "./platformApi";

const tb = () => ({
  organization_id: "60001234567", fetched_at: "2026-12-19T06:00:00+00:00", as_at: "time of reading", status: "balanced",
  sign: "natural-side", parents: "included", debit: 15000, credit: 15000, difference: 0, accounts_read: 3, zero_balance: 1,
  unknown_types: [], unreadable: [], readings: [{ sign: "natural-side", parents: "included", debit: 15000, credit: 15000, difference: 0 }],
  rows: [
    { account_id: "1", account_code: "", account_name: "Cash", account_type: "cash", debit: 15000, credit: 0 },
    { account_id: "2", account_code: "", account_name: "Capital", account_type: "equity", debit: 0, credit: 15000 },
  ],
  amounts_in: "paise",
});

const respond = (status: number, body: unknown) => async () => new Response(body === undefined ? "not json" : JSON.stringify(body), { status });

describe("normaliseServerAddress", () => {
  it("accepts this computer over http and anything over https", () => {
    expect(normaliseServerAddress("localhost:8000")).toBe("http://localhost:8000");
    expect(normaliseServerAddress(" http://127.0.0.1:8000/ ")).toBe("http://127.0.0.1:8000");
    expect(normaliseServerAddress("https://api.firm.example/v1/")).toBe("https://api.firm.example/v1");
  });
  it("refuses plain http to other machines, credentials, queries and other schemes", () => {
    expect(normaliseServerAddress("http://192.168.1.5:8000")).toBeNull();
    expect(normaliseServerAddress("http://api.firm.example")).toBeNull();
    expect(normaliseServerAddress("https://user:pw@api.firm.example")).toBeNull();
    expect(normaliseServerAddress("https://api.firm.example?x=1")).toBeNull();
    expect(normaliseServerAddress("javascript:alert(1)")).toBeNull();
    expect(normaliseServerAddress("ftp://localhost")).toBeNull();
    expect(normaliseServerAddress("")).toBeNull();
  });
});

describe("request", () => {
  it("passes on the server's own message", async () => {
    await expect(request("http://localhost:8000", "/x", {}, respond(409, { detail: "Zoho Books is not connected." }))).rejects.toMatchObject({ message: "Zoho Books is not connected.", kind: "http", status: 409 });
  });
  it("reads validation errors", async () => {
    await expect(request("http://localhost:8000", "/x", {}, respond(422, { detail: [{ msg: "Organisation id must be digits." }] }))).rejects.toThrow("Organisation id must be digits.");
  });
  it("says when the server cannot be reached", async () => {
    const fail = async () => { throw new TypeError("Failed to fetch"); };
    await expect(request("http://localhost:8000", "/x", {}, fail)).rejects.toMatchObject({ kind: "unreachable" });
  });
  it("times out", async () => {
    const hang = (_: unknown, init?: RequestInit) => new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("aborted"))));
    await expect(request("http://localhost:8000", "/x", { timeoutMs: 5 }, hang as typeof fetch)).rejects.toMatchObject({ kind: "timeout" });
  });
  it("never sends cookies", async () => {
    let seen: RequestInit | undefined;
    await request("http://localhost:8000", "/x", {}, async (_, init) => { seen = init; return new Response("{}"); });
    expect(seen?.credentials).toBe("omit");
  });
  it("refuses an unreadable answer", async () => {
    await expect(request("http://localhost:8000", "/x", {}, respond(200, undefined))).rejects.toMatchObject({ kind: "unexpected" });
  });
});

describe("answer checks", () => {
  it("reads status", () => {
    const s = parseStatus({ configured: true, missing: [], data_centre: "in", connected: true, connection: { data_centre: "in", scope: "s", connected_by: "Local developer", connected_at: "2026-12-19T05:00:00+00:00" } });
    expect(s.connection?.connectedBy).toBe("Local developer");
    expect(() => parseStatus({ configured: "yes" })).toThrow(PlatformError);
  });
  it("reads organisations and refuses odd ids", () => {
    expect(parseOrganisations({ organizations: [{ organization_id: "600123", name: "A", is_default_org: true }] })[0]).toMatchObject({ id: "600123", isDefault: true });
    expect(() => parseOrganisations({ organizations: [{ organization_id: "../x" }] })).toThrow(PlatformError);
  });
  it("reads a trial balance", () => {
    const t = parseTrialBalance(tb());
    expect(t.status).toBe("balanced");
    expect(t.rows).toHaveLength(2);
  });
  it("refuses totals that are not the sum of the rows", () => {
    expect(() => parseTrialBalance({ ...tb(), debit: 16000, difference: 1000 })).toThrow(PlatformError);
    expect(() => parseTrialBalance({ ...tb(), difference: 5 })).toThrow(PlatformError);
  });
  it("refuses amounts that are not whole paise or not in paise", () => {
    const t = tb();
    t.rows[0].debit = 150.5;
    expect(() => parseTrialBalance(t)).toThrow(PlatformError);
    expect(() => parseTrialBalance({ ...tb(), amounts_in: "rupees" })).toThrow(PlatformError);
    expect(() => parseTrialBalance({ ...tb(), status: "fine" })).toThrow(PlatformError);
  });
});

describe("zohoBooks", () => {
  it("never puts a bad organisation id into a URL", async () => {
    await expect(zohoBooks.trialBalance("http://localhost:8000", "1/../../x")).rejects.toThrow("not valid");
  });
  it("sends the disconnect confirmation", async () => {
    let sent = "";
    const r = await zohoBooks.disconnect("http://localhost:8000", async (_, init) => { sent = String(init?.body); return new Response(JSON.stringify({ disconnected: true, revoked_at_zoho: true, detail: null })); });
    expect(JSON.parse(sent)).toEqual({ confirm: "disconnect" });
    expect(r).toEqual({ disconnected: true, revokedAtZoho: true, detail: null });
  });
});
