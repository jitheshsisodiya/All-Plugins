import { describe, expect, it } from "vitest";
import { normaliseServerAddress, parseClientOrganisations, parseInvites, parseNewInvite, parseOrganisations, parseStatus, parseTrialBalance, PlatformError, request, zohoBooks } from "./platformApi";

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
  it("reads status with several logins", () => {
    const s = parseStatus({ configured: true, missing: [], data_centre: "in", open_invites: 1, connections: [
      { id: "a1b2c3", data_centre: "in", connected_by: "Local developer", connected_at: "2026-12-19T05:00:00+00:00", via: "staff", invite_client: null, organisations: [{ organization_id: "600123", name: "A" }] },
      { id: "d4e5f6", data_centre: "in", connected_by: "B (invitation)", connected_at: "2026-12-19T06:00:00+00:00", via: "invite", invite_client: { id: "c2", name: "B" }, organisations: [] },
    ] });
    expect(s.logins).toHaveLength(2);
    expect(s.logins[1]).toMatchObject({ via: "invite", inviteClient: { id: "c2", name: "B" } });
    expect(s.openInvites).toBe(1);
    expect(() => parseStatus({ configured: "yes" })).toThrow(PlatformError);
    expect(() => parseStatus({ configured: true, missing: [], connections: [{ id: "../x" }] })).toThrow(PlatformError);
  });
  it("reads organisations with links, suggestions and problems, and refuses odd ids", () => {
    const r = parseOrganisations({ organizations: [{ organization_id: "600123", name: "A", connections: ["a1b2c3"], link: { client_id: "c1", client_name: "Kaveri", linked_by: "X", linked_at: "t" }, suggested_client: null }], problems: [{ connection_id: "a1b2c3", connected_by: "X", message: "Connect again" }] });
    expect(r.organisations[0]).toMatchObject({ id: "600123", link: { clientId: "c1", clientName: "Kaveri" }, logins: ["a1b2c3"] });
    expect(r.problems[0].message).toBe("Connect again");
    expect(() => parseOrganisations({ organizations: [{ organization_id: "../x" }] })).toThrow(PlatformError);
    expect(parseClientOrganisations({ organizations: [{ organization_id: "600123", organization_name: "A", linked_by: "X", linked_at: "t" }] })[0].name).toBe("A");
  });
  it("reads invitations and checks a new link points at the server", () => {
    const invite = { id: "0123456789ab", client_id: "c2", client_name: "B", created_by: "X", created_at: "t", expires_at: 1, state: "open" };
    expect(parseInvites({ invites: [invite] })[0].state).toBe("open");
    const ok = parseNewInvite({ invite, url: "http://localhost:8000/integrations/zoho-books/invite?token=abc" }, "http://localhost:8000");
    expect(ok.url).toContain("token=abc");
    expect(() => parseNewInvite({ invite, url: "https://evil.example/invite?token=abc" }, "http://localhost:8000")).toThrow(PlatformError);
    expect(() => parseNewInvite({ invite, url: "javascript:alert(1)" }, "http://localhost:8000")).toThrow(PlatformError);
    expect(() => parseNewInvite({ invite, url: "http://localhost:8000/integrations/zoho-books/invite" }, "http://localhost:8000")).toThrow(PlatformError);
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
  it("sends the disconnect confirmation for one login", async () => {
    let sent = "", url = "";
    const r = await zohoBooks.disconnect("http://localhost:8000", "a1b2c3", async (u, init) => { url = String(u); sent = String(init?.body); return new Response(JSON.stringify({ disconnected: true, revoked_at_zoho: true, links_removed: 1, detail: null })); });
    expect(url).toBe("http://localhost:8000/integrations/zoho-books/connections/a1b2c3/disconnect");
    expect(JSON.parse(sent)).toEqual({ confirm: "disconnect" });
    expect(r).toEqual({ disconnected: true, revokedAtZoho: true, linksRemoved: 1, detail: null });
    await expect(zohoBooks.disconnect("http://localhost:8000", "../x")).rejects.toThrow("not valid");
  });
  it("links with the client's id and name", async () => {
    let init: RequestInit | undefined;
    await zohoBooks.link("http://localhost:8000", "600123", { id: "c1", name: "Kaveri" }, async (_, i) => { init = i; return new Response("{}"); });
    expect(init?.method).toBe("PUT");
    expect(JSON.parse(String(init?.body))).toEqual({ client_id: "c1", client_name: "Kaveri" });
    await expect(zohoBooks.clientOrganisations("http://localhost:8000", "c1/../x")).rejects.toThrow("not valid");
  });
});
