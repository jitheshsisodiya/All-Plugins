"use strict";
// importOne and the transport against a stand-in for Tally's XML server on this machine.
// Writes are not idempotent, so how a reply is classified (posted, rejected, unclear) matters most.
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");

let reply = () => "";
const seen = [];
const server = http.createServer((req, res) => {
  let body = "";
  req.on("data", (d) => { body += d; });
  req.on("end", () => { seen.push(body); reply(req, res, body); });
});

let T;
test.before(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  process.env.TALLY_HOST = "127.0.0.1";
  process.env.TALLY_PORT = String(server.address().port);
  process.env.TALLY_TIMEOUT_SECONDS = "1";
  T = require("../app/core/tally.js");
});
test.after(() => server.close());

const answer = (xml) => { reply = (_q, res) => res.end(xml); };
const counts = (o) => `<RESPONSE>${Object.entries(o).map(([k, v]) => `<${k}>${v}</${k}>`).join("")}</RESPONSE>`;

test("posted only when exactly one record was created and nothing else", async () => {
  answer(counts({ CREATED: 1, ALTERED: 0, ERRORS: 0, LASTVCHID: 77 }));
  const r = await T.importOne("Demo Co & Sons", "All Masters", "<VOUCHER/>");
  assert.equal(r.status, "posted");
  assert.equal(r.id, "77");
  assert.match(seen.at(-1), /<SVCURRENTCOMPANY>Demo Co &amp; Sons<\/SVCURRENTCOMPANY>/);
});

test("rejected when Tally created nothing and gave a line error", async () => {
  answer(counts({ CREATED: 0, ERRORS: 1, LINEERROR: "Ledger 'X' does not exist!" }));
  const r = await T.importOne("Demo", "Vouchers", "<VOUCHER/>");
  assert.equal(r.status, "rejected");
  assert.deepEqual(r.messages, ["Ledger 'X' does not exist!"]);
});

test("rejected with a reason when Tally holds it as an exception", async () => {
  answer(counts({ CREATED: 0, EXCEPTIONS: 1 }));
  const r = await T.importOne("Demo", "Vouchers", "<VOUCHER/>");
  assert.equal(r.status, "rejected");
  assert.match(r.messages[0], /import exception/);
});

test("unclear when more than one record changed", async () => {
  answer(counts({ CREATED: 2 }));
  assert.equal((await T.importOne("Demo", "Vouchers", "<VOUCHER/>")).status, "unclear");
});

test("unclear when an alteration created a new voucher instead", async () => {
  answer(counts({ CREATED: 1, ALTERED: 0 }));
  const r = await T.importOne("Demo", "Vouchers", "<VOUCHER/>", "altered");
  assert.equal(r.status, "unclear");
  assert.match(r.messages[0], /CREATED a new voucher/);
});

test("a cancellation Tally counts as altered is still posted", async () => {
  answer(counts({ ALTERED: 1, CANCELLED: 0 }));
  assert.equal((await T.importOne("Demo", "Vouchers", "<VOUCHER/>", "cancelled")).status, "posted");
});

test("a dropped connection after sending a write is marked uncertain", async () => {
  reply = (_q, res) => res.socket.destroy();
  await assert.rejects(T.importOne("Demo", "Vouchers", "<VOUCHER/>"), (e) => e instanceof T.TallyError && e.uncertain === true);
});

test("no answer within the timeout is an error, marked uncertain for a write", async () => {
  reply = () => {}; // never answers
  await assert.rejects(T.importOne("Demo", "Vouchers", "<VOUCHER/>"), (e) => /did not answer/.test(e.message) && e.uncertain === true);
});

test("requests go to Tally one at a time", async () => {
  let open = 0, most = 0;
  reply = (_q, res) => { open++; most = Math.max(most, open); setTimeout(() => { open--; res.end("<ENVELOPE/>"); }, 30); };
  await Promise.all([T.send("<A/>"), T.send("<B/>"), T.send("<C/>")]);
  assert.equal(most, 1);
});

test("UTF-16 replies are decoded", async () => {
  reply = (_q, res) => { res.setHeader("Content-Type", "text/xml; charset=utf-16"); res.end(Buffer.from("\uFEFF<ENVELOPE><NAME>Café ₹</NAME></ENVELOPE>", "utf16le")); };
  assert.equal(T.firstText(T.parseXml(await T.send("<A/>")), "NAME"), "Café ₹");
});

test("Tally refusing an export is reported", async () => {
  answer("<ENVELOPE><HEADER><VERSION>1</VERSION><STATUS>0</STATUS></HEADER><BODY><DATA><DESC>Could not find Report 'Nope'!</DESC></DATA></BODY></ENVELOPE>");
  await assert.rejects(T.exportReport("Nope", { company: "Demo" }), /Could not find Report/);
});

test("nothing is sent to a computer that was not approved", async () => {
  const before = T.CONFIG.host, count = seen.length;
  T.CONFIG.host = "192.168.1.20";
  try {
    await assert.rejects(T.importOne("Demo", "Vouchers", "<VOUCHER/>"), (e) => e instanceof T.TallyError && e.uncertain === false && /Not sent to 192\.168\.1\.20/.test(e.message));
    await assert.rejects(T.exportReport("Trial Balance", {}), /only to Tally on this computer/);
  } finally { T.CONFIG.host = before; }
  assert.equal(seen.length, count, "no request reached any server");
});

test("an approved computer passes the check", async () => {
  const before = { ...T.CONFIG };
  T.CONFIG.host = "tally-server.invalid"; T.CONFIG.approvedRemoteHost = "tally-server.invalid"; T.CONFIG.timeoutMs = 3000;
  try {
    await assert.rejects(T.send("<A/>"), (e) => /Cannot reach Tally at tally-server\.invalid/.test(e.message));
  } finally { Object.assign(T.CONFIG, before); }
});
