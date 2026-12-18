"use strict";
// Pure helpers of core/tally.js: XML, money and dates. No Tally needed.
const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../app/core/tally.js");

test("esc escapes XML specials and drops control characters", () => {
  assert.equal(T.esc(`A & B <"Ltd"> 'x'`), "A &amp; B &lt;&quot;Ltd&quot;&gt; &apos;x&apos;");
  assert.equal(T.esc("a\u0004b\tc\n"), "ab\tc\n");
  assert.equal(T.esc(42), "42");
});

test("parseXml reads Tally output, entities and stray control codes", () => {
  const doc = T.parseXml(`<?xml version="1.0"?><ENVELOPE><LEDGER NAME="Cash &amp; Bank"><PARENT>&#4; Primary</PARENT><AMOUNT>-1,250.50</AMOUNT></LEDGER><ledger name='Sales'/></ENVELOPE>`);
  const ledgers = T.findAll(doc, "LEDGER");
  assert.equal(ledgers.length, 2);
  assert.equal(T.nameOf(ledgers[0]), "Cash & Bank");
  assert.equal(T.childText(ledgers[0], "PARENT"), "Primary");
  assert.equal(T.nameOf(ledgers[1]), "Sales");
  assert.match(T.child(ledgers[0], "PARENT").raw, /&#4;/, "raw keeps the code for sending back");
});

test("parseXml survives an unclosed tag and CDATA", () => {
  const doc = T.parseXml("<A><B>one<C>two</B><D><![CDATA[x < y]]></D></A>");
  assert.equal(T.firstText(doc, "B"), "one");
  assert.equal(T.firstText(doc, "D"), "x < y");
});

test("rawPaise: Tally amounts to whole paise, debit negative", () => {
  const cases = [
    ["", 0], ["0", 0], ["1250.50", 125050], ["-1,250.50", -125050], ["₹ 12,34,567.89", 123456789],
    ["Rs. 100", 10000], ["(-)45.10", -4510], ["500.00 Dr", -50000], ["500.00 Cr", 50000], ["500 Dr.", -50000],
    ["$10 @ ₹83/$ = ₹830.00", 83000], [".5", 50], ["0.005", 1], ["0.004", 0],
  ];
  for (const [text, want] of cases) assert.equal(T.rawPaise(text), want, JSON.stringify(text));
});

test("rawPaise returns null for text that is not an amount", () => {
  for (const text of ["abc", "12abc", "1.2.3", "-", "Dr"]) assert.equal(T.rawPaise(text), null, text);
});

test("drPaise flips to debit-positive; drcr and rupees format", () => {
  assert.equal(T.drPaise("-100.00"), 10000);
  assert.equal(T.drPaise("100.00"), -10000);
  assert.equal(T.drPaise("0"), 0);
  assert.equal(T.drPaise("abc"), null);
  assert.equal(T.drcr(10000), "100.00 Dr");
  assert.equal(T.drcr(-5), "0.05 Cr");
  assert.equal(T.drcr(0), "0.00");
  assert.equal(T.drcr(null), "unreadable");
  assert.equal(T.rupees(123456), 1234.56);
});

test("isoDate accepts real dates only", () => {
  assert.equal(T.isoDate("2026-04-01"), "2026-04-01");
  assert.equal(T.isoDate("2028-02-29"), "2028-02-29");
  for (const bad of ["2026-02-29", "2026-13-01", "2026-4-1", "01-04-2026", ""]) assert.throws(() => T.isoDate(bad), T.TallyError, bad);
});

test("fromTallyDate reads Tally's date forms", () => {
  assert.equal(T.fromTallyDate("20260401"), "2026-04-01");
  assert.equal(T.fromTallyDate("1-Apr-2026"), "2026-04-01");
  assert.equal(T.fromTallyDate("01-Apr-26"), "2026-04-01");
  assert.equal(T.fromTallyDate("5 December 2026"), "2026-12-05");
  assert.equal(T.fromTallyDate("not a date"), "not a date");
  assert.equal(T.compact("2026-04-01"), "20260401");
});

test("period defaults to the start of the Indian financial year", () => {
  assert.deepEqual(T.period({ to_date: "2026-12-18" }), { from: "2026-04-01", to: "2026-12-18" });
  assert.deepEqual(T.period({ to_date: "2027-03-31" }), { from: "2026-04-01", to: "2027-03-31" });
  assert.deepEqual(T.period({ to_date: "2026-04-01" }), { from: "2026-04-01", to: "2026-04-01" });
  assert.throws(() => T.period({ from_date: "2026-05-01", to_date: "2026-04-30" }), T.TallyError);
});

test("only this computer counts as loopback", () => {
  for (const h of ["localhost", "LOCALHOST", "127.0.0.1", "127.1.2.3"]) assert.equal(T.isLoopback(h), true, h);
  for (const h of ["192.168.1.20", "tally-server", "localhost.evil.example", "127.0.0.256", "127.0.0", "0.0.0.0", "128.0.0.1", ""]) assert.equal(T.isLoopback(h), false, h);
});

test("another computer is allowed only when approved by name", () => {
  const before = T.CONFIG.approvedRemoteHost;
  try {
    T.CONFIG.approvedRemoteHost = "";
    assert.equal(T.hostAllowed("tally-server"), false);
    T.CONFIG.approvedRemoteHost = "Tally-Server";
    assert.equal(T.hostAllowed("tally-server"), true);
    assert.equal(T.hostAllowed("other-server"), false);
    assert.equal(T.hostAllowed("localhost"), true);
  } finally { T.CONFIG.approvedRemoteHost = before; }
});
