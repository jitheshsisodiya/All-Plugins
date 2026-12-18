"use strict";
// Bulk edits to existing vouchers: preview, one trial voucher, then the rest in small batches.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const T = require("./tally.js");
const { CONFIG, TallyError, esc, drPaise, drcr, childText, findAll, fromTallyDate } = T;

const MAX = 1000, BATCH = 25, MINUTES = 60;
const squash = (s) => String(s || "").replace(/\s+/g, " ").trim();
const SUBS = ["BILLALLOCATIONS.LIST", "BANKALLOCATIONS.LIST", "CATEGORYALLOCATIONS.LIST"];
const KEEP = new Set(["NAME", "BILLTYPE", "AMOUNT", "BANKERSDATE", "INSTRUMENTNUMBER", "INSTRUMENTDATE", "TRANSACTIONTYPE", "CATEGORY"]);

const leaves = (n) => (n.kids.length ? n.kids.flatMap(leaves) : KEEP.has(n.tag) && n.text.trim() ? [`${n.tag}=${n.tag === "AMOUNT" ? drPaise(n.text) : squash(n.text)}`] : []);
const attrText = (n) => Object.entries(n.attrs).filter(([k]) => k !== "TYPE").map(([k, v]) => ` ${k}="${esc(v)}"`).join("");
const toXml = (n) => {
  if (!n.kids.length) return n.raw.trim() || n.blank ? `<${n.tag}${attrText(n)}>${n.raw.trim()}</${n.tag}>` : "";
  const inner = n.kids.map(toXml).join("");
  return inner ? `<${n.tag}${attrText(n)}>${inner}</${n.tag}>` : "";
};

// ---- Tally's complete copy of chosen vouchers ----
const FULL = ["*", "AllLedgerEntries.*", "AllLedgerEntries.BillAllocations.*", "AllLedgerEntries.BankAllocations.*", "AllLedgerEntries.CategoryAllocations.*", "AllLedgerEntries.CategoryAllocations.CostCentreAllocations.*",
  "LedgerEntries.*", "LedgerEntries.CategoryAllocations.*", "LedgerEntries.CategoryAllocations.CostCentreAllocations.*", "AllInventoryEntries.*", "AllInventoryEntries.BatchAllocations.*", "AllInventoryEntries.AccountingAllocations.*",
  "AllInventoryEntries.AccountingAllocations.CategoryAllocations.*", "AllInventoryEntries.AccountingAllocations.CategoryAllocations.CostCentreAllocations.*"];
// Fields Tally works out when asked, which its own export leaves out; they must not be sent back.
const WORKED_OUT = new Set(["BILLCREATIONDATE", "BATCHRATE", "SECONDARYSTATUS", "BANKRECONSTATUS"]);
function prune(n, date) {
  n.kids = n.kids.filter((k) => !WORKED_OUT.has(k.tag) && !(k.tag === "BILLDATE" && k.text.trim() === date) && !(k.tag === "GSTOVRDNSTOREDNATURE" && /System Inferred/.test(k.text)));
  n.kids.forEach((k) => prune(k, date));
  return n;
}
// refs: [{ id, type, date }]. Asked for by type, a month and 40 vouchers at a time, so size of company does not matter.
async function loadFull(company, refs) {
  const map = new Map(), byType = new Map();
  for (const r of refs) { const t = r.anyType ? "" : r.type; if (!byType.has(t)) byType.set(t, new Map()); byType.get(t).set(`${r.id}|${r.date}`, r); }
  for (const [type, set] of byType) {
    const list = [...set.values()].sort((a, b) => a.date.localeCompare(b.date));
    while (list.length) {
      const start = Date.parse(list[0].date); let n = 1;
      while (n < list.length && n < 40 && Date.parse(list[n].date) - start < 31 * 864e5) n++;
      const part = list.splice(0, n), ids = new Set(part.map((r) => r.id));
      for (const v of await T.vouchersOf(company, FULL, { from: part[0].date, to: part[part.length - 1].date, type, ids: [...ids] })) {
        const id = childText(v, "MASTERID"); if (ids.has(id)) map.set(id, prune(v, childText(v, "DATE")));
      }
    }
  }
  return map;
}
const refsOf = (items) => items.flatMap((i) => [i.before, i.after].map((s) => ({ id: i.id, type: s.type, date: s.date, anyType: !!i.change.cancel })));
const readAll = (full) => new Map([...full].map(([id, v]) => [id, read(v)]));
const LISTS = new Set(["LEDGERENTRIES.LIST", "ALLLEDGERENTRIES.LIST", "ALLINVENTORYENTRIES.LIST"]);
// Item invoices arrive with their ledger lines twice; the real ones are LEDGERENTRIES.
const lineTag = (v) => (v.kids.some((k) => k.tag === "LEDGERENTRIES.LIST" && childText(k, "LEDGERNAME")) ? "LEDGERENTRIES.LIST" : "ALLLEDGERENTRIES.LIST");
const lists = (v) => { const t = lineTag(v); return v.kids.filter((k) => k.tag === t || k.tag === "ALLINVENTORYENTRIES.LIST"); };
const blocksXml = (v) => lists(v).map(toXml).join("");
// Every filled field below a node, leaving out Tally's internal ids and empty defaults.
const INTERNAL = /^(OLDAUDITENTRYIDS|BILLID|BATCHID|COSTTRACKID|TEMP\w*|DENOMINATIONCOUNT\w*)$/;
function fields(n, at = "", out = []) {
  for (const k of n.kids) {
    if (INTERNAL.test(k.tag.replace(".LIST", ""))) continue;
    const p = at + k.tag.replace(".LIST", "");
    if (k.kids.length) { fields(k, p + " > ", out); continue; }
    const t = squash(k.text);
    if (!t || /^(No|0|0\.00|Not Applicable)$/i.test(t)) continue;
    const paise = /AMOUNT$/.test(k.tag) ? drPaise(t) : null;
    out.push(`${p} = ${paise === null ? t : paise}`);
  }
  return out;
}
const listFields = (v) => lists(v).flatMap((k) => fields({ kids: [k] })).sort();
const listFieldsOfXml = (xml) => listFields(T.parseXml(xml));
const HEAD_MOVES = /^(ALTERID|UPDATEDDATETIME|VOUCHERRETAINKEY|VOUCHERKEY|ERRKEY|REUSEHOLEID|VCHSTATUS\w*|\w*CRC|VCHENTRYMODE|PRIORDATE|PFTDLVERSIONINFO\.LIST)$/;
const headFields = (v) => fields({ kids: v.kids.filter((k) => !LISTS.has(k.tag) && !HEAD_MOVES.test(k.tag)) }).sort();
function minus(a, b) { const m = new Map(); for (const x of b) m.set(x, (m.get(x) || 0) + 1); return a.filter((x) => { const n = m.get(x) || 0; if (n) m.set(x, n - 1); return !n; }); }

const leaf = (tag, text) => ({ tag, attrs: {}, kids: [], text: String(text), raw: esc(text), blank: text === "" });
const group = (tag, kids) => ({ tag, attrs: {}, kids, text: "", raw: "" });
const put = (n, tag, text) => { const i = n.kids.findIndex((k) => k.tag === tag), x = leaf(tag, text); if (i >= 0) n.kids[i] = x; else { const a = n.kids.findIndex((k) => k.tag === "AMOUNT"); n.kids.splice(a < 0 ? n.kids.length : a, 0, x); } };
const ledgerLines = (v) => { const t = lineTag(v); return v.kids.filter((k) => k.tag === t && childText(k, "LEDGERNAME")); };
const bookingLines = (v) => [...ledgerLines(v), ...v.kids.filter((k) => k.tag === "ALLINVENTORYENTRIES.LIST").flatMap((k) => k.kids.filter((x) => x.tag === "ACCOUNTINGALLOCATIONS.LIST" && childText(x, "LEDGERNAME")))];
const newBills = (v) => ledgerLines(v).flatMap((l) => l.kids.filter((b) => b.tag === "BILLALLOCATIONS.LIST" && childText(b, "BILLTYPE") === "New Ref"));
const periodText = (bills) => [...new Set(bills.map((b) => childText(b, "BILLCREDITPERIOD") || "none"))].join(", ");
const costText = (lines) => lines.flatMap((l) => l.kids.filter((c) => c.tag === "CATEGORYALLOCATIONS.LIST").flatMap((c) => c.kids.filter((x) => x.tag === "COSTCENTREALLOCATIONS.LIST" && childText(x, "NAME")).map((x) => `${childText(l, "LEDGERNAME")}: ${childText(c, "CATEGORY")} / ${childText(x, "NAME")} ${drcr(drPaise(childText(x, "AMOUNT")))}`)));
function setCredit(v, days) {
  const bills = newBills(v);
  if (!bills.length) throw new TallyError("it has no New Ref bill, so there is no credit period to set.");
  for (const b of bills) put(b, "BILLCREDITPERIOD", days ? `${days} Days` : "");
}
// Whole line to one centre, or (with from) just move what is on one centre to another.
// The one ledger on the voucher that takes cost centres, when the user has not named it.
function onlyCostLedger(v, takes) {
  const on = [...new Set(bookingLines(v).map((l) => childText(l, "LEDGERNAME")))].filter((n) => takes.has(n));
  if (on.length === 1) return on[0];
  throw new TallyError(on.length ? `several of its ledgers take cost centres (${on.join(", ")}); say which one.` : 'none of its ledgers has "Cost centres are applicable" set to Yes.');
}
function setCost(v, { ledger, from, centre, category }) {
  const lines = bookingLines(v).filter((l) => !ledger || childText(l, "LEDGERNAME") === ledger); let hit = 0;
  for (const l of lines) {
    const cats = l.kids.filter((k) => k.tag === "CATEGORYALLOCATIONS.LIST" && toXml(k));
    if (!from) {
      const positive = childText(l, "ISDEEMEDPOSITIVE"), i = l.kids.findIndex((k) => k.tag === "CATEGORYALLOCATIONS.LIST");
      const at = i < 0 ? l.kids.length : i; l.kids = l.kids.filter((k) => k.tag !== "CATEGORYALLOCATIONS.LIST");
      l.kids.splice(at, 0, group("CATEGORYALLOCATIONS.LIST", [leaf("CATEGORY", category), ...(positive ? [leaf("ISDEEMEDPOSITIVE", positive)] : []), group("COSTCENTREALLOCATIONS.LIST", [leaf("NAME", centre), leaf("AMOUNT", childText(l, "AMOUNT"))])]));
      hit++; continue;
    }
    for (const c of cats) {
      const cc = c.kids.filter((k) => k.tag === "COSTCENTREALLOCATIONS.LIST" && childText(k, "NAME")), old = cc.filter((k) => childText(k, "NAME") === from);
      if (!old.length) continue;
      const same = childText(c, "CATEGORY") === category;
      if (cc.some((k) => childText(k, "NAME") === centre)) throw new TallyError(`its ${childText(l, "LEDGERNAME")} line already has ${centre} as well as ${from}.`);
      if (!same && (cc.length > old.length || cats.some((x) => x !== c && childText(x, "CATEGORY") === category))) throw new TallyError(`its ${childText(l, "LEDGERNAME")} line is split over several centres or categories; change it in Tally.`);
      for (const k of old) put(k, "NAME", centre);
      if (!same) put(c, "CATEGORY", category);
      hit += old.length;
    }
  }
  if (!hit) throw new TallyError(from ? `nothing on it is allocated to ${from}.` : `it has no ${ledger} line.`);
}
function read(v) {
  const yes = (t) => /^yes$/i.test(childText(v, t));
  const lines = v.kids.filter((k) => k.tag === "ALLLEDGERENTRIES.LIST" && childText(k, "LEDGERNAME")).map(readLine);
  return { id: childText(v, "MASTERID"), alter: childText(v, "ALTERID"), date: fromTallyDate(childText(v, "DATE")), effective: fromTallyDate(childText(v, "EFFECTIVEDATE")),
    type: childText(v, "VOUCHERTYPENAME") || v.attrs.VCHTYPE || "", number: childText(v, "VOUCHERNUMBER"), party: childText(v, "PARTYLEDGERNAME"), gstin: childText(v, "PARTYGSTIN"),
    reference: childText(v, "REFERENCE"), reference_date: fromTallyDate(childText(v, "REFERENCEDATE")), narration: childText(v, "NARRATION"), cancelled: yes("ISCANCELLED"), optional: yes("ISOPTIONAL"), invoice: yes("ISINVOICE"),
    stock: findAll(v, "STOCKITEMNAME").some((n) => n.text.trim()), lines };
}
// Just enough of every voucher to list, filter and choose. Fast even for a whole year.
const LIGHT = ["Date", "VoucherTypeName", "VoucherNumber", "PartyLedgerName", "Reference", "ReferenceDate", "Narration", "MasterID", "AlterID", "IsCancelled", "IsOptional", "IsInvoice", "AllLedgerEntries.LedgerName", "AllLedgerEntries.Amount",
  "AllLedgerEntries.BillAllocations.Name", "AllLedgerEntries.BillAllocations.BillType", "AllLedgerEntries.BillAllocations.BillCreditPeriod", "AllLedgerEntries.BillAllocations.Amount",
  "AllLedgerEntries.CategoryAllocations.Category", "AllLedgerEntries.CategoryAllocations.CostCentreAllocations.Name", "AllLedgerEntries.CategoryAllocations.CostCentreAllocations.Amount"];
async function light(company, from, to, scope = {}) {
  const raw = await T.vouchersOf(company, LIGHT, { from, to, ...scope });
  return raw.map((node) => ({ ...read(node), node })).filter((v) => v.id && v.date >= from && v.date <= to);
}
// ---- rebuilding ledger lines ----
const readLine = (node) => ({ node, ledger: childText(node, "LEDGERNAME"), p: drPaise(childText(node, "AMOUNT")), subs: Object.fromEntries(SUBS.map((s) => [s, node.kids.filter((k) => k.tag === s).map(leaves).filter((x) => x.length)])) });
const fromXml = (xml) => readLine(T.parseXml(xml).kids[0]);
const money = (p) => (p > 0 ? "-" : "") + (Math.abs(p) / 100).toFixed(2);
const billXml = (b) => `<BILLALLOCATIONS.LIST><NAME>${esc(b.name)}</NAME><BILLTYPE>${b.type}</BILLTYPE><AMOUNT>${money(b.p)}</AMOUNT></BILLALLOCATIONS.LIST>`;
const lineXml = (l) => `<ALLLEDGERENTRIES.LIST>${l.node.kids.map(toXml).join("")}</ALLLEDGERENTRIES.LIST>`;
const setAmounts = (n, p) => (n.kids.length ? { ...n, kids: n.kids.map((k) => setAmounts(k, p)) } : n.tag === "AMOUNT" ? { ...n, raw: money(p) } : n);
// An existing line with a new ledger, amount or bills. Everything else on the line is kept.
function changedLine(l, { ledger = l.ledger, p = l.p, bills }) {
  let kids = l.node.kids.filter((k) => toXml(k));
  if (p !== l.p) {
    const bank = l.subs["BANKALLOCATIONS.LIST"], cat = l.subs["CATEGORYALLOCATIONS.LIST"];
    if (bank.some((b) => b.some((x) => x.startsWith("BANKERSDATE=")))) throw new TallyError(`the ${l.ledger} line is already bank-reconciled.`);
    if (!bills && l.subs["BILLALLOCATIONS.LIST"].length > 1) throw new TallyError(`the ${l.ledger} line is split over several bills; give the new bill split.`);
    if (bank.length > 1 || cat.length > 1 || cat.some((c) => c.filter((x) => x.startsWith("AMOUNT=")).length > 1)) throw new TallyError(`the ${l.ledger} line is split over several bank or cost centre details; change its amount in Tally.`);
    kids = kids.map((k) => (SUBS.includes(k.tag) ? setAmounts(k, p) : k.tag === "AMOUNT" || k.tag === "VATEXPAMOUNT" ? { ...k, raw: money(p) } : k.tag === "ISDEEMEDPOSITIVE" || k.tag === "ISLASTDEEMEDPOSITIVE" ? { ...k, raw: p > 0 ? "Yes" : "No" } : k));
  }
  let xml = kids.filter((k) => !(bills && k.tag === "BILLALLOCATIONS.LIST")).map((k) => (k.tag === "LEDGERNAME" ? `<LEDGERNAME>${esc(ledger)}</LEDGERNAME>` : toXml(k))).join("");
  return `<ALLLEDGERENTRIES.LIST>${xml}${(bills || []).map(billXml).join("")}</ALLLEDGERENTRIES.LIST>`;
}
const newLine = (s) => `<ALLLEDGERENTRIES.LIST><LEDGERNAME>${esc(s.ledger)}</LEDGERNAME><ISDEEMEDPOSITIVE>${s.p > 0 ? "Yes" : "No"}</ISDEEMEDPOSITIVE><AMOUNT>${money(s.p)}</AMOUNT>${(s.bills || []).map(billXml).join("")}</ALLLEDGERENTRIES.LIST>`;
const lineState = (l) => ({ ledger: l.ledger, p: l.p, subs: JSON.stringify(l.subs) });

// Everything that must stay the same (or become the target), as plain comparable data.
const state = (v) => ({ date: v.date, type: v.type, number: v.number, party: v.party, reference: squash(v.reference), reference_date: v.reference_date || "", narration: squash(v.narration), cancelled: v.cancelled, optional: v.optional,
  lines: v.lines.map(lineState) });
const sorted = (s) => ({ ...s, lines: s.lines.map((l) => JSON.stringify(l)).sort() });
const withoutCost = (s) => ({ ...s, lines: s.lines.map((l) => ({ ...l, subs: JSON.stringify({ ...JSON.parse(l.subs), "CATEGORYALLOCATIONS.LIST": [] }) })) });
function differences(want, got, { ignoreNumber = false, ignoreCost = false } = {}) {
  if (ignoreCost) { want = withoutCost(want); got = withoutCost(got); }
  // Tally empties a cancelled voucher, so only its identity can be compared.
  if (want.cancelled && got.cancelled) return ["date", "type", "number"].filter((k) => want[k] !== got[k]);
  const a = sorted(want), b = sorted(got);
  return Object.keys(a).filter((k) => !(ignoreNumber && k === "number") && JSON.stringify(a[k]) !== JSON.stringify(b[k])).map((k) => (k === "lines" ? "ledger lines or their bill/bank/cost details" : k));
}
// change: { date?, narration?, reference?, type?, number?, party?, lines?: [xml], cancel? }. Returns the expected state.
function expected(v, change) {
  const s = state(v);
  if (change.cancel) return { ...s, cancelled: true };
  for (const k of ["date", "type", "number", "party", "reference_date"]) if (change[k] !== undefined) s[k] = change[k];
  for (const k of ["narration", "reference"]) if (change[k] !== undefined) s[k] = squash(change[k]);
  if (change.lines) s.lines = change.lines.map((x) => lineState(fromXml(x)));
  return s;
}
const renumbers = (change) => change.number === undefined && (change.date !== undefined || change.type !== undefined);
function alterXml(v, change) {
  const [y, m, d] = v.date.split("-"), mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][+m - 1];
  const open = (action) => `<VOUCHER DATE="${d}-${mon}-${y}" TAGNAME="Master ID" TAGVALUE="${esc(v.id)}" ACTION="${action}" VCHTYPE="${esc(v.type)}">`;
  if (change.cancel) return `${open("Cancel")}<NARRATION>${esc(v.narration)}</NARRATION></VOUCHER>`;
  let x = "";
  if (change.date !== undefined) x += `<DATE>${T.compact(change.date)}</DATE>${!v.effective || v.effective === v.date ? `<EFFECTIVEDATE>${T.compact(change.date)}</EFFECTIVEDATE>` : ""}`;
  for (const [k, t] of [["type", "VOUCHERTYPENAME"], ["number", "VOUCHERNUMBER"], ["party", "PARTYLEDGERNAME"], ["narration", "NARRATION"], ["reference", "REFERENCE"]]) if (change[k] !== undefined) x += `<${t}>${esc(change[k])}</${t}>`;
  if (change.reference_date !== undefined) x += `<REFERENCEDATE>${change.reference_date ? T.compact(change.reference_date) : ""}</REFERENCEDATE>`;
  return `${open("Alter")}${x}${(change.lines || []).join("")}${change.blocks || ""}</VOUCHER>`;
}

module.exports = ({ S, READ, norm, pickCompany, findName, needPush, inPaise }) => {
  const jobs = new Map();
  const needEdit = () => { needPush(); if (!CONFIG.allowEdit) throw new TallyError("Editing existing entries is switched off in this connector's settings."); };
  const groupsOf = async (company) => new Map((await T.collection("Ledger", ["Name", "Parent"], { company })).map((n) => [(n.attrs.NAME || childText(n, "NAME")).trim(), childText(n, "PARENT")]));

  function canRebuild(v) {
    if (v.stock || v.invoice) throw new TallyError("it is an item or invoice-mode voucher; change its lines in Tally.");
    if (v.lines.some((l) => l.p === null)) throw new TallyError("one of its amounts could not be read.");
    if (v.lines.reduce((s, l) => s + l.p, 0)) throw new TallyError("its lines do not balance as received from Tally.");
  }
  function swapLedger(v, { from, to, moveBills }) {
    const hit = v.lines.filter((l) => l.ledger === from);
    if (!hit.length) return null;
    canRebuild(v);
    for (const l of hit) {
      if (l.subs["BILLALLOCATIONS.LIST"].length && !moveBills) throw new TallyError(`the ${from} line has bill references that belong to that ledger. Set move_bills to carry them to ${to}.`);
      if (l.subs["BANKALLOCATIONS.LIST"].length) throw new TallyError(`the ${from} line has bank or reconciliation details.`);
    }
    if (v.party === from && v.gstin) throw new TallyError("it carries the party's GSTIN; change the party in Tally.");
    return { lines: v.lines.map((l) => (l.ledger === from ? changedLine(l, { ledger: to }) : lineXml(l))), ...(v.party === from ? { party: to } : {}) };
  }
  // specs: the full new set of lines. Untouched lines keep all their details.
  function setLines(v, specs, party) {
    canRebuild(v);
    const free = [...v.lines], src = specs.map(() => null);
    const take = (test) => { const i = free.findIndex(test); return i < 0 ? null : free.splice(i, 1)[0]; };
    specs.forEach((s, i) => { src[i] = take((l) => l.ledger === s.ledger && l.p === s.p); });
    specs.forEach((s, i) => { src[i] ||= take((l) => l.ledger === s.ledger); });
    for (const l of free) if (l.subs["BANKALLOCATIONS.LIST"].some((b) => b.some((x) => x.startsWith("BANKERSDATE=")))) throw new TallyError(`the ${l.ledger} line is already bank-reconciled.`);
    const lines = specs.map((s, i) => (src[i] ? (src[i].p === s.p && !s.bills ? lineXml(src[i]) : changedLine(src[i], s)) : newLine(s)));
    const has = (n) => specs.some((s) => s.ledger === n);
    if (party && !has(party)) throw new TallyError(`party "${party}" is not one of the new lines.`);
    if (!party && v.party && v.lines.some((l) => l.ledger === v.party) && !has(v.party)) throw new TallyError(`its party ${v.party} is no longer on any line; give the new party.`);
    if (party && party !== v.party && v.gstin) throw new TallyError("it carries the party's GSTIN; change the party in Tally.");
    return { lines, ...(party && party !== v.party ? { party } : {}), added: specs.filter((s, i) => !src[i] && !s.bills) };
  }
  function makeJob(company, picked, from, to, kind) {
    const items = picked.map(({ v, change, full }) => ({ id: v.id, alter: v.alter, before: state(v), after: expected(v, change), change, original_lines: v.lines.map(lineXml), ...(change.blocks ? { original_blocks: blocksXml(full) } : {}) }))
      .sort((a, b) => a.before.date.localeCompare(b.before.date)); // neighbours in date share one small read from Tally
    for (const [k, j] of jobs) if (Date.now() - j.at > 24 * 3600e3) jobs.delete(k);
    const edit_id = crypto.randomBytes(4).toString("hex");
    const dates = items.flatMap((i) => [i.before.date, i.after.date]).sort();
    jobs.set(edit_id, { edit_id, kind, company, items, from: dates[0], to: dates[dates.length - 1], at: Date.now(), next: 0, state: "ready" });
    return edit_id;
  }
  const show = ({ v, change, about }) => {
    const out = { id: v.id, date: v.date, type: v.type, number: v.number, party: v.party, amount: v.lines.reduce((s, l) => s + Math.max(l.p || 0, 0), 0) / 100, changes: {} };
    if (change.cancel) out.changes.cancel = "Voucher will be CANCELLED";
    for (const k of ["date", "type", "number", "party", "narration", "reference", "reference_date"]) if (change[k] !== undefined) out.changes[k] = { before: v[k], after: change[k] };
    Object.assign(out.changes, about || {});
    if (change.lines) {
      const text = (l) => { const b = l.subs["BILLALLOCATIONS.LIST"].map((x) => x.find((y) => y.startsWith("NAME="))?.slice(5)).filter(Boolean); return `${l.ledger}: ${drcr(l.p)}${b.length ? ` [bill ${b.join(", ")}]` : ""}`; };
      out.changes.lines = { before: v.lines.map(text), after: change.lines.map((x) => text(fromXml(x))) };
    }
    return out;
  };
  // What the edit does to each ledger's balance, over all its vouchers.
  const effect = (picked) => {
    const m = new Map(), add = (l, p) => m.set(l, (m.get(l) || 0) + (p || 0));
    for (const { v, change } of picked) if (change.cancel || change.lines) {
      if (!v.optional) { v.lines.forEach((l) => add(l.ledger, -l.p)); (change.lines || []).map(fromXml).forEach((l) => add(l.ledger, l.p)); }
    }
    return Object.fromEntries([...m].filter(([, p]) => p).map(([l, p]) => [l, drcr(p)]));
  };
  const NEXT = "Nothing has been changed. Show the user the company, the count, the before and after, and every warning and skipped voucher. Wait for a clear yes, then call tally_apply_bulk_edit, which changes ONE voucher as a trial.";

  const swapSchema = { type: "object", additionalProperties: false, required: ["from", "to"], description: "Move lines from one ledger to another, same amounts.", properties: { from: S("Ledger now on the voucher."), to: S("Existing ledger to use instead."), move_bills: { type: "boolean", description: "Carry the line's bill references to the new ledger. Ask the user first: the old ledger loses them." } } };
  const DETAIL = { reference_date: S("New reference (supplier invoice) date YYYY-MM-DD."), credit_days: { type: "integer", minimum: 0, maximum: 3650, description: "Credit period in days on the voucher's New Ref bills; 0 removes it. Works on item invoices too." },
    cost: { type: "object", additionalProperties: false, required: ["centre"], description: "Cost allocation. With 'from_centre': move what is allocated there to 'centre', same amounts. Without it: allocate the whole of 'ledger' to 'centre', replacing its present cost allocation. The cost category comes from the centre's master.", properties: { centre: S("Existing cost centre."), from_centre: S("Present cost centre."), ledger: S("Ledger whose lines change. May be left out when only one ledger on the voucher takes cost centres.") } } };
  const EXTRA = { ...DETAIL, voucher_type: S("New voucher type. Not for item invoices."), cancel: { type: "boolean", description: "true cancels the voucher. Cannot be combined with other changes or undone by this connector." } };
  // Edits name their vouchers by id, so only those are read. Types are not known yet, hence a plain search.
  async function chosenLight(company, from, to, edits) {
    const ids = edits.map((e) => e.id), out = [];
    if (ids.some((i) => !/^\d{1,12}$/.test(i))) throw new TallyError(`Not found between ${from} and ${to}: voucher id ${ids.filter((i) => !/^\d{1,12}$/.test(i)).join(", ")}.`);
    const hints = edits.every((e) => e.type && e.on) ? edits : null;
    if (hints) { for (const [id, v] of await loadFull(company, hints.map((e) => ({ id: e.id, type: e.type, date: T.isoDate(e.on, "on") })))) if (ids.includes(id)) out.push({ ...read(v), node: v }); return out; }
    await T.guardSize(company, { from, to });
    return light(company, from, to);
  }
  return [
    {
      name: "tally_list_for_edit", title: "List vouchers with editable details", annotations: READ,
      description: "Vouchers in a period with id, reference, reference date, credit period, cost allocation and narration, to choose what to bulk edit. Changes nothing.",
      schema: { company: S("Company; default is the only open one."), from_date: S("Start date YYYY-MM-DD. Default: start of this financial year."), to_date: S("End date YYYY-MM-DD. Default: today."), voucher_type: S("Exact voucher type."), ledger: S("Touches this exact ledger."), group: S("Touches a ledger under this group or its sub-groups."), text: S("Text in party, number, reference or narration."), limit: { type: "integer", minimum: 1, maximum: 1000, description: "Rows (default 200)." }, offset: { type: "integer", minimum: 0, description: "Rows to skip." } },
      run: async (a) => {
        const company = await pickCompany(a.company), { from, to } = T.period(a);
        const me = (await T.collection("Company", ["Name", "IsCostCentresOn"], { company })).find((n) => T.nameOf(n) === company);
        const scope = { ledger: a.ledger, group: a.group, type: a.voucher_type };
        await T.guardSize(company, { from, to, ...scope });
        const all = (await light(company, from, to, scope)).filter((v) => (!a.voucher_type || norm(v.type) === norm(a.voucher_type)) && (!a.ledger || v.lines.some((l) => norm(l.ledger) === norm(a.ledger))) && (!a.text || [v.party, v.number, v.reference, v.narration].some((x) => norm(x).includes(norm(a.text))))).sort((x, y) => x.date.localeCompare(y.date));
        const at = a.offset || 0, part = all.slice(at, at + (a.limit || 200));
        return { company, from, to, cost_centres_on: /^yes$/i.test(childText(me || { kids: [] }, "ISCOSTCENTRESON")), total_rows: all.length, returned: part.length, ...(at + part.length < all.length ? { next_offset: at + part.length } : {}), rows: part.map((v) => {
          const own = v.lines.filter((l) => l.ledger === v.party), bills = newBills(v.node), periods = [...new Set(bills.map((b) => childText(b, "BILLCREDITPERIOD")))], centres = [...new Set(bookingLines(v.node).flatMap((l) => l.kids.filter((c) => c.tag === "CATEGORYALLOCATIONS.LIST").flatMap((c) => c.kids.map((x) => childText(x, "NAME")).filter(Boolean))))], m = /^(\d+) Days?$/i.exec(periods[0] || "");
          return { id: v.id, date: v.date, type: v.type, number: v.number, party: v.party, amount: (own.length === 1 && own[0].p ? Math.abs(own[0].p) : v.lines.reduce((s, l) => s + Math.max(l.p || 0, 0), 0)) / 100, reference: v.reference, reference_date: v.reference_date, credit_period: bills.length ? periodText(bills) : "", credit_days: periods.length === 1 && m ? Number(m[1]) : null, can_set_credit: bills.length > 0, cost: costText(bookingLines(v.node)).join("; "), cost_centres: centres, ledgers: [...new Set(v.lines.map((l) => l.ledger))], item_invoice: v.invoice, optional: v.optional, narration: v.narration, ...(v.cancelled ? { cancelled: true } : {}) };
        }) };
      },
    },
    {
      name: "tally_prepare_bulk_edit", title: "Prepare bulk edit (preview only)", push: true, edit: true, annotations: READ,
      description: `Step 1 of editing existing vouchers (up to ${MAX}). Returns before and after; NOTHING is written. Two ways: 'filter' plus one 'change' for all matches, or 'edits' with different values per voucher id from tally_list_vouchers. Can change date, narration, reference, reference date, credit period, cost centre/category, voucher type, the ledger on a line, and cancel. With 'edits' it can also set the voucher number and replace the full set of ledger lines (amounts, splits, added or removed lines, party). On item and invoice-mode vouchers, ledgers and amounts cannot be changed but the rest can. Cannot edit GST/TDS detail fields or reconciled bank lines, and cannot delete.`,
      schema: { company: S("Exact company name. Always required."), from_date: S("Start of the period holding the vouchers, YYYY-MM-DD."), to_date: S("End of that period, YYYY-MM-DD."),
        filter: { type: "object", additionalProperties: false, description: "Which vouchers. All given conditions must match.", properties: { voucher_type: S("Exact voucher type."), ledger: S("Touches this exact ledger."), text: S("Text in party, number, reference or narration.") } },
        change: { type: "object", additionalProperties: false, description: "Same change for every match.", properties: { date: S("New date YYYY-MM-DD."), reference: S("New reference."), narration: S("New narration, replacing the old one."), narration_append: S("Text to add at the end of the narration."),
          narration_find: S("Text to find in the narration (exact case)."), narration_replace_with: S("Text to put in its place; may be empty."), replace_ledger: swapSchema, ...EXTRA } },
        edits: { type: "array", minItems: 1, maxItems: MAX, items: { type: "object", additionalProperties: false, required: ["id"], properties: { id: S("Voucher id."), type: S("Its present voucher type; with 'on' this makes large companies quick."), on: S("Its present date YYYY-MM-DD."), date: S("New date."), narration: S("New narration."), reference: S("New reference."), replace_ledger: swapSchema, ...EXTRA, voucher_number: S("New number; for manually numbered types."), party: S("New party ledger, with 'lines'."),
          lines: { type: "array", minItems: 2, description: "The COMPLETE new set of ledger lines, including unchanged ones. Change tax lines too if the base amount changes. Never work out new tax without showing the user.", items: { type: "object", additionalProperties: false, required: ["ledger", "side", "amount"], properties: { ledger: S("Existing ledger."), side: S("debit or credit.", { enum: ["debit", "credit"] }), amount: { type: "number" },
            bills: { type: "array", minItems: 1, description: "New bill split for this line; leave out to keep the present bill.", items: { type: "object", additionalProperties: false, required: ["name", "type", "amount"], properties: { name: S("Bill reference."), type: S("Bill type.", { enum: ["New Ref", "Agst Ref", "Advance"] }), amount: { type: "number" } } } } } } } } } } },
      required: ["company", "from_date", "to_date"],
      run: async (a) => {
        needEdit();
        if (!!a.edits === !!a.change) throw new TallyError("Give either 'change' (with 'filter') or 'edits', not both.");
        if (a.change && !Object.keys(a.filter || {}).length) throw new TallyError("Say which vouchers: give at least one filter (voucher_type, ledger or text).");
        const c = a.change || {};
        if (c.narration_find === "" || (c.narration_replace_with !== undefined) !== (c.narration_find !== undefined)) throw new TallyError("narration_find and narration_replace_with go together, and the text to find cannot be empty.");
        if ([c.narration, c.narration_append, c.narration_find].filter((x) => x !== undefined).length > 1) throw new TallyError("Use only one kind of narration change.");
        const company = await pickCompany(a.company, { mustName: true }), { from, to } = T.period(a), groups = await groupsOf(company), names = [...groups.keys()];
        const types = (await T.collection("VoucherType", ["Name"], { company })).map((n) => (n.attrs.NAME || childText(n, "NAME")).trim());
        const only = !a.edits && a.filter ? { ledger: a.filter.ledger && findName(a.filter.ledger, names, "Ledger"), type: a.filter.voucher_type } : {};
        if (!a.edits) await T.guardSize(company, { from, to, ...only });
        const all = a.edits ? await chosenLight(company, from, to, a.edits) : await light(company, from, to, only), warnings = [], skipped = [], picked = [];
        const swapNames = (r) => ({ from: findName(r.from, names, "Ledger"), to: findName(r.to, names, "Ledger"), moveBills: !!r.move_bills });
        const loose = new Set(), asks = a.edits || [c];
        const costCache = new Map();
        let centres, costLedgers;
        if (asks.some((e) => e.cost)) {
          const me = (await T.collection("Company", ["Name", "IsCostCentresOn"], { company })).find((n) => T.nameOf(n) === company);
          if (!/^yes$/i.test(childText(me || { kids: [] }, "ISCOSTCENTRESON"))) throw new TallyError(`Cost centres are switched off in ${company}. Turn on "Enable Cost Centres" in Tally (F11), create the cost centres, and try again.`);
          centres = new Map((await T.collection("CostCentre", ["Name", "Category"], { company })).map((n) => [T.nameOf(n), childText(n, "CATEGORY") || "Primary Cost Category"]));
          costLedgers = new Set((await T.collection("Ledger", ["Name", "IsCostCentresOn"], { company })).filter((n) => /^yes$/i.test(childText(n, "ISCOSTCENTRESON"))).map(T.nameOf));
        }
        const costOf = (x) => {
          const key = JSON.stringify(x);
          if (!costCache.has(key)) {
            const centre = findName(x.centre, [...centres.keys()], "Cost centre"), r = { centre, category: centres.get(centre), ledger: x.ledger && findName(x.ledger, names, "Ledger"), from: x.from_centre && findName(x.from_centre, [...centres.keys()], "Cost centre") };
            if (r.from === r.centre) throw new TallyError("The old and new cost centre are the same.");
            if (r.ledger && !costLedgers.has(r.ledger)) throw new TallyError(`Ledger "${r.ledger}" does not have "Cost centres are applicable" set to Yes in its master.`);
            costCache.set(key, r);
          }
          return costCache.get(key);
        };
        const specs = (lines) => {
          const out = lines.map((l, i) => {
            const sign = l.side === "debit" ? 1 : -1, p = sign * inPaise(l.amount, `line ${i + 1} amount`);
            const bills = l.bills?.map((b) => ({ name: b.name, type: b.type, p: sign * inPaise(b.amount, `bill ${b.name}`) }));
            if (bills && bills.reduce((s, b) => s + b.p, 0) !== p) throw new TallyError(`the bills on line ${i + 1} do not add up to the line.`);
            return { ledger: findName(l.ledger, names, "Ledger"), p, bills };
          });
          const diff = out.reduce((s, l) => s + l.p, 0);
          if (diff) throw new TallyError(`the new lines do not balance: ${drcr(diff)}.`);
          return out;
        };
        let todo;
        if (a.edits) {
          const ids = a.edits.map((e) => e.id);
          if (new Set(ids).size !== ids.length) throw new TallyError("The same voucher id is listed twice.");
          const missing = ids.filter((i) => !all.some((v) => v.id === i));
          if (missing.length) throw new TallyError(`Not found between ${from} and ${to}: voucher id ${missing.join(", ")}.`);
          todo = a.edits.map((e) => ({ v: all.find((v) => v.id === e.id), e }));
        } else {
          const f = a.filter, led = f.ledger && findName(f.ledger, names, "Ledger");
          todo = all.filter((v) => (!f.voucher_type || norm(v.type) === norm(f.voucher_type)) && (!led || v.lines.some((l) => l.ledger === led)) && (!f.text || [v.party, v.number, v.reference, v.narration].some((x) => norm(x).includes(norm(f.text))))).map((v) => ({ v, e: c }));
          if (todo.length > MAX) throw new TallyError(`${todo.length} vouchers match; the limit is ${MAX} at a time. Use a shorter period or a tighter filter.`);
        }
        let same = 0;
        const fullMap = await loadFull(company, todo.map((x) => ({ id: x.v.id, type: x.v.type, date: x.v.date }))), heavy = readAll(fullMap);
        todo = todo.map(({ v, e }) => ({ v: heavy.get(v.id) || { ...v, gone: true }, e }));
        const swapCache = new Map(), swapped = new Set();
        for (const { v, e } of todo) {
          const label = `${v.date} ${v.type} ${v.number} (id ${v.id})`;
          if (v.cancelled) { skipped.push(`${label}: cancelled.`); continue; }
          if (v.gone) { skipped.push(`${label}: could not be read in full.`); continue; }
          if (e.cancel && Object.keys(e).some((k) => !["id", "type", "on", "cancel"].includes(k))) throw new TallyError("Cancelling cannot be combined with other changes.");
          if (e.cancel) { picked.push({ v, change: { cancel: true } }); continue; }
          const detail = e.credit_days !== undefined || e.cost;
          if (detail && (e.lines || e.replace_ledger)) throw new TallyError("Change credit period or cost centre separately from ledgers and amounts.");
          if (e.lines && e.replace_ledger) throw new TallyError("Use either 'lines' or 'replace_ledger' for a voucher, not both.");
          if (e.party !== undefined && !e.lines) throw new TallyError("A new party needs 'lines' as well, or use replace_ledger.");
          const ch = {};
          if (e.voucher_type !== undefined) {
            const t = findName(e.voucher_type, types, "Voucher type");
            if (t !== v.type) { if (v.stock || v.invoice) { skipped.push(`${label}: it is an item or invoice-mode voucher; change its type in Tally.`); continue; } ch.type = t; }
          }
          if (e.voucher_number !== undefined && e.voucher_number !== v.number) {
            ch.number = e.voucher_number;
            if (all.some((x) => x.id !== v.id && x.type === (ch.type || v.type) && norm(x.number) === norm(e.voucher_number))) warnings.push(`${label}: number ${e.voucher_number} is already used in this period.`);
          }
          if (e.lines) {
            // A wrong amount or ledger stops the whole preview: the instruction itself needs fixing.
            let want; try { want = specs(e.lines); } catch (err) { throw new TallyError(`${label}: ${err.message}`); }
            try {
              const { added, ...r } = setLines(v, want, e.party && findName(e.party, names, "Ledger"));
              added.filter((l) => /sundry (debtors|creditors)/i.test(groups.get(l.ledger) || "")).forEach((l) => loose.add(l.ledger));
              if (r.party || differences({ lines: v.lines.map(lineState) }, { lines: r.lines.map((x) => lineState(fromXml(x))) }).length) Object.assign(ch, r);
            } catch (err) { skipped.push(`${label}: ${err.message}`); continue; }
          }
          if (e.date !== undefined && T.isoDate(e.date, "new date") !== v.date) ch.date = e.date;
          if (e.reference !== undefined && e.reference !== v.reference) ch.reference = e.reference;
          if (e.reference_date !== undefined && T.isoDate(e.reference_date, "reference date") !== v.reference_date) ch.reference_date = e.reference_date;
          let n = e.narration;
          if (e.narration_append !== undefined) n = v.narration ? `${v.narration} ${e.narration_append}` : e.narration_append;
          if (e.narration_find !== undefined) n = v.narration.split(e.narration_find).join(e.narration_replace_with);
          if (n !== undefined && squash(n) !== squash(v.narration)) ch.narration = n;
          if (e.replace_ledger) {
            const key = JSON.stringify(e.replace_ledger);
            if (!swapCache.has(key)) swapCache.set(key, swapNames(e.replace_ledger));
            const sw = swapCache.get(key);
            swapped.add(sw);
            if (sw.from === sw.to) throw new TallyError("The old and new ledger are the same.");
            try { const s = swapLedger(v, sw); if (s) Object.assign(ch, s); else if (a.edits) throw new TallyError(`it has no ${sw.from} line.`); }
            catch (err) { skipped.push(`${label}: ${err.message}`); continue; } // skip the voucher whole, never half-edit it
          }
          let about, full;
          if (detail) {
            const cost = e.cost && costOf(e.cost);
            try {
              full = fullMap.get(v.id);
              if (!full) throw new TallyError("it could not be read in full.");
              if (full.kids.some((k) => /^INVENTORYENTRIES(IN|OUT)\.LIST$/.test(k.tag) && toXml(k))) throw new TallyError("it is a stock journal type of voucher; change it in Tally.");
              const t = structuredClone(full); about = {};
              if (e.credit_days !== undefined) { const old = periodText(newBills(t)); setCredit(t, e.credit_days); about.credit_period = { before: old, after: periodText(newBills(t)) }; }
              if (cost) { const old = costText(bookingLines(t)); setCost(t, cost.ledger || cost.from ? cost : { ...cost, ledger: onlyCostLedger(t, costLedgers) }); about.cost = { before: old, after: costText(bookingLines(t)) }; }
              for (const k of Object.keys(about)) if (JSON.stringify(about[k].before) === JSON.stringify(about[k].after)) delete about[k];
              if (Object.keys(about).length) ch.blocks = blocksXml(t);
            } catch (err) { if (!(err instanceof TallyError)) throw err; skipped.push(`${label}: ${err.message}`); continue; }
          }
          if (Object.keys(ch).length) picked.push({ v, change: ch, about, full }); else same++;
        }
        if (!picked.length) return { company, voucher_count: 0, note: "No voucher needs changing.", already_as_asked: same, skipped };
        for (const sw of swapped) {
          const g1 = groups.get(sw.from), g2 = groups.get(sw.to);
          if (g1 !== g2) warnings.push(`${sw.from} is under ${g1} but ${sw.to} is under ${g2}, so this moves amounts between heads in the accounts.`);
        }
        const effects = effect(picked), isTax = (l) => /duties|tax/i.test(groups.get(l) || "");
        if (picked.some((p) => (p.change.lines || p.change.cancel) && p.v.lines.some((l) => isTax(l.ledger))) || Object.keys(effects).some(isTax)) warnings.push("Vouchers with tax ledgers are affected. Their GST or TDS detail fields are not recalculated; check them in Tally and against any return already filed.");
        if (picked.some((p) => p.about?.credit_period)) warnings.push("Due dates and overdue ageing will change for these bills.");
        if (picked.some((p) => p.change.reference !== undefined)) warnings.push("Only the voucher's Reference changes. Bill names in outstandings stay as they are.");
        if (loose.size) warnings.push(`New lines for ${[...loose].join(", ")} have no bill reference, so a bill-wise ledger will show them On Account.`);
        const cancels = picked.filter((p) => p.change.cancel).length;
        if (cancels) warnings.push(`${cancels} voucher(s) will be CANCELLED. This connector cannot undo a cancellation; the backup file keeps their details.`);
        if (picked.some((p) => p.change.type)) warnings.push("Changing the voucher type gives a number from the new type's series.");
        const t = T.today(), fy = `${+t.slice(5, 7) >= 4 ? t.slice(0, 4) : t.slice(0, 4) - 1}-04-01`;
        const old = picked.filter((p) => p.v.date < fy).length, moved = picked.filter((p) => p.change.date).length;
        if (old) warnings.push(`${old} voucher(s) are dated before ${fy}. Those accounts may already be audited or filed.`);
        if (moved) warnings.push(`Changing dates can make Tally renumber automatically numbered vouchers, and moves ${moved} voucher(s) to another date for returns.`);
        if (picked.some((p) => p.change.date > t)) warnings.push("The new date is in the future.");
        return { edit_id: makeJob(company, picked, from, to, "edit"), NEXT, company, voucher_count: picked.length, already_as_asked: same, skipped, warnings, effect_on_balances: effects, vouchers: picked.map(show), expires_in_minutes: MINUTES };
      },
    },
    {
      name: "tally_apply_bulk_edit", title: "Apply bulk edit to Tally", push: true, edit: true, annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
      description: `Writes a prepared edit to the live books, only after the user's clear yes in chat. The first call changes ONE voucher as a trial and stops: ask the user to open it in Tally and say yes again. Each later call (confirm_trial true) changes up to ${BATCH} more; repeat until 'remaining' is 0. Stops at the first problem. Never prepare the same edit again after a problem until the user has checked Tally.`,
      schema: { edit_id: S("Id from tally_prepare_bulk_edit or tally_prepare_undo."), company: S("Company shown in the preview, as a cross-check."), confirm_trial: { type: "boolean", description: "True only after the user has checked the trial voucher in Tally and said to continue." } }, required: ["edit_id", "company"],
      run: async (a) => {
        needEdit();
        const job = jobs.get(a.edit_id);
        if (!job) throw new TallyError("No such edit. Nothing was changed. Prepare it again.");
        if (norm(a.company) !== norm(job.company)) throw new TallyError(`This edit is for "${job.company}", not "${a.company}". Nothing was changed.`);
        if (job.state === "busy") throw new TallyError("This edit is already running. Nothing extra was sent.");
        if (job.state === "done" || job.state === "stopped") throw new TallyError(`This edit has already ${job.state === "done" ? "finished" : "stopped at a problem"}. Nothing was sent.`);
        if (Date.now() - job.at > MINUTES * 60e3) throw new TallyError("This edit has expired. Nothing was sent now. Prepare it again.");
        const trial = job.next === 0;
        if (!trial && !a.confirm_trial) throw new TallyError("The trial voucher is done. Ask the user to check it in Tally, then call again with confirm_trial true.");
        const back = job.state; job.state = "busy";
        const shifts = job.items.some((x) => renumbers(x.change));
        const batch = job.items.slice(job.next, job.next + (trial ? 1 : BATCH)), results = [];
        const refs = refsOf(batch), lists0 = new Map(), heads0 = new Map();
        let wrote = false, current;
        try {
          await pickCompany(job.company, { mustName: true });
          const fullThen = await loadFull(job.company, refs);
          current = readAll(fullThen);
          for (const [id, v] of fullThen) { lists0.set(id, listFields(v)); heads0.set(id, headFields(v)); }
          for (const it of batch) if (it.original_blocks && minus(listFieldsOfXml(it.original_blocks), lists0.get(it.id) || []).length) throw new TallyError(`Voucher id ${it.id} was changed in Tally after the preview. Prepare the edit again.`);
          // Everything still to do must be exactly as previewed.
          for (const it of batch) {
            const v = current.get(it.id);
            if (!v) throw new TallyError(`Voucher id ${it.id} is no longer there.`);
            const d = differences(it.before, state(v), { ignoreNumber: job.next > 0 && shifts });
            if (d.length || (!shifts && v.alter !== it.alter)) throw new TallyError(`Voucher id ${it.id} was changed in Tally after the preview${d.length ? ` (${d.join(", ")})` : ""}. Prepare the edit again.`);
          }
          if (trial) {
            fs.mkdirSync(CONFIG.backupDir, { recursive: true });
            job.file = path.join(CONFIG.backupDir, `${T.today()} edit ${job.edit_id}.json`);
            fs.writeFileSync(job.file, JSON.stringify({ edit_id: job.edit_id, kind: job.kind, company: job.company, made: new Date().toISOString(), items: job.items.map(({ alter, ...i }) => i) }, null, 1), { flag: "wx" });
          }
        } catch (e) { job.state = back; throw new TallyError(`Nothing was changed in this step. ${e.message}`); }
        let stop = false;
        for (const it of batch) {
          const label = `${it.before.date} ${it.before.type} ${it.before.number}`;
          let r;
          try { r = await T.importOne(job.company, "Vouchers", alterXml(current.get(it.id), it.change), it.change.cancel ? "cancelled" : "altered"); }
          catch (e) { r = { status: e.uncertain ? "unclear" : "rejected", messages: [e.message] }; }
          results.push({ id: it.id, label, status: r.status === "posted" ? "changed" : r.status, ...(r.messages?.length ? { tally_says: r.messages } : {}) });
          if (r.status !== "rejected") wrote = true;
          if (r.status !== "posted") { stop = true; break; }
          job.next++;
        }
        // Read back: the asked change is there, and nothing else moved.
        let verified = false;
        if (wrote) try {
          const fullNow = await loadFull(job.company, refs), now = readAll(fullNow);
          verified = true;
          for (const r of results) {
            const it = batch.find((x) => x.id === r.id), v = now.get(r.id);
            if (r.status === "rejected") continue;
            const bad = v ? differences(it.after, state(v), { ignoreNumber: renumbers(it.change), ignoreCost: !!it.change.blocks }) : ["voucher not found"];
            // Item, GST, bill and cost details, field by field, against Tally's own full export.
            const want = it.change.blocks ? listFieldsOfXml(it.change.blocks) : it.change.lines || it.change.cancel ? null : lists0.get(r.id), f = fullNow.get(r.id);
            if (want && f) { const got = listFields(f), lost = minus(want, got), extra = minus(got, want); if (lost.length || extra.length) { bad.push("voucher details"); r.details_wrong = { expected_but_missing: lost.slice(0, 15), unexpected: extra.slice(0, 15) }; } }
            else if (want) { bad.push("voucher could not be read back"); }
            if (f && heads0.has(r.id) && !it.change.cancel) { const asked = { date: /^(DATE|EFFECTIVEDATE|VCHSTATUSDATE|REFERENCEDATE) /, narration: /^NARRATION /, reference: /^REFERENCE /, reference_date: /^REFERENCEDATE /, type: /^VOUCHERTYPENAME |^VOUCHERNUMBER/, number: /^VOUCHERNUMBER /, party: /^PARTY/ }; const also = [...minus(heads0.get(r.id), headFields(f)), ...minus(headFields(f), heads0.get(r.id))].filter((x) => !Object.entries(asked).some(([k, re]) => it.change[k] !== undefined && re.test(x))); if (also.length) r.also_changed = [...new Set(also.map((x) => x.split(" = ")[0]))].slice(0, 20); }
            r.read_back = bad.length ? `DOES NOT MATCH: ${bad.join(", ")}` : (it.change.cancel ? "cancelled" : "matches, and everything else checked is unchanged");
            if (bad.length) { stop = true; verified = false; }
            if (v && v.number !== it.after.number) r.number_changed = `${it.before.number} -> ${v.number}`;
          }
        } catch (e) { stop = true; results.push({ note: `Could not read the vouchers back: ${e.message}` }); }
        const remaining = job.items.length - job.next;
        job.state = stop ? "stopped" : remaining ? "ready" : "done";
        return { company: job.company, edit_id: job.edit_id, changed_so_far: job.next, remaining, all_read_back_ok: verified, results, backup_file: job.file,
          ...(stop ? { STOPPED: "Stopped at a problem and nothing further will be sent. Tell the user plainly which voucher to open in Tally. tally_prepare_undo can reverse vouchers that did change as asked." }
            : trial && remaining ? { NEXT: `One trial voucher is changed. Ask the user to open ${results[0].label} in Tally, check its GST, TDS, cost and bank details as well, and say yes before the remaining ${remaining}.` }
            : remaining ? { NEXT: "Call again with confirm_trial true to continue." } : { DONE: "All changed. tally_prepare_undo can reverse this edit." }) };
      },
    },
    {
      name: "tally_list_edits", title: "List past bulk edits", annotations: READ,
      description: "Recent bulk edits made from this PC, newest first, with the edit_id to pass to tally_prepare_undo.",
      schema: { company: S("Only this company.") },
      run: async (a) => {
        let files = []; try { files = fs.readdirSync(CONFIG.backupDir).filter((f) => / edit [0-9a-f]{8}\.json$/.test(f)); } catch { /* none yet */ }
        const recent = files.map((f) => ({ f, t: fs.statSync(path.join(CONFIG.backupDir, f)).mtimeMs })).sort((x, y) => y.t - x.t).slice(0, 30), edits = [];
        for (const { f } of recent) try {
          const b = JSON.parse(fs.readFileSync(path.join(CONFIG.backupDir, f), "utf8"));
          if (a.company && norm(a.company) !== norm(b.company)) continue;
          const what = new Set(b.items.flatMap((i) => Object.keys(i.change))), names = { blocks: "credit period or cost centre", lines: "ledgers or amounts", reference_date: "reference date", type: "voucher type" };
          edits.push({ edit_id: b.edit_id, company: b.company, made: b.made, kind: b.kind === "undo" ? "undo" : "edit", vouchers_planned: b.items.length, changed: [...what].map((k) => names[k] || k) });
        } catch { /* unreadable file */ }
        return { edits, folder: CONFIG.backupDir };
      },
    },
    {
      name: "tally_prepare_undo", title: "Prepare undo of a bulk edit (preview only)", push: true, edit: true, annotations: READ,
      description: "Prepares the reverse of an earlier bulk edit from its backup file on this PC; NOTHING is written. Vouchers changed again since are skipped. Show the preview, wait for a yes, then use tally_apply_bulk_edit as usual.",
      schema: { edit_id: S("edit_id of the edit to reverse.") }, required: ["edit_id"],
      run: async (a) => {
        needEdit();
        if (!/^[0-9a-f]{8}$/.test(a.edit_id)) throw new TallyError("That is not a valid edit_id.");
        let file; try { file = fs.readdirSync(CONFIG.backupDir).find((f) => f.endsWith(` edit ${a.edit_id}.json`)); } catch { /* no folder yet */ }
        if (!file) throw new TallyError(`No backup for edit ${a.edit_id} in ${CONFIG.backupDir}.`);
        const b = JSON.parse(fs.readFileSync(path.join(CONFIG.backupDir, file), "utf8")), company = await pickCompany(b.company, { mustName: true });
        const full = await loadFull(company, refsOf(b.items)), now = readAll(full);
        const picked = [], skipped = []; let same = 0;
        for (const it of b.items) {
          const v = now.get(it.id), opt = { ignoreNumber: renumbers(it.change), ignoreCost: !!it.change.blocks }, f = it.change.blocks && full.get(it.id), matches = (xml) => !!f && !minus(listFieldsOfXml(xml), listFields(f)).length && !minus(listFields(f), listFieldsOfXml(xml)).length;
          const name = `${it.before.date} ${it.before.type} ${it.before.number} (id ${it.id})`;
          if (!it.original_lines) { skipped.push(`${name}: edited with an older version of this connector; reverse it in Tally.`); continue; }
          if (v && !differences(it.before, state(v), opt).length && (!it.change.blocks || matches(it.original_blocks))) { same++; continue; }
          if (it.change.cancel) { skipped.push(`${name}: cancelled, which cannot be undone here. Its original lines are in ${file}.`); continue; }
          if (!v || differences(it.after, state(v), opt).length || (it.change.blocks && !matches(it.change.blocks))) { skipped.push(`${it.before.date} ${it.before.type} ${it.before.number} (id ${it.id}): not as the edit left it; fix it in Tally.`); continue; }
          const change = {};
          for (const k of ["date", "narration", "reference", "reference_date", "type", "number", "party"]) if (it.change[k] !== undefined) change[k] = it.before[k];
          if (it.change.blocks) change.blocks = it.original_blocks;
          if (it.change.lines) change.lines = it.original_lines;
          const exp = expected(v, change);
          if (differences(it.before, exp, opt).length) { skipped.push(`${it.before.date} ${it.before.type} ${it.before.number} (id ${it.id}): cannot be reversed exactly; fix it in Tally.`); continue; }
          const t = (xml) => T.parseXml(xml), say = (xml) => [...costText(bookingLines(t(xml))), `credit period ${periodText(newBills(t(xml))) || "none"}`];
          picked.push({ v, change, full: f, ...(change.blocks ? { about: { details: { before: say(it.change.blocks), after: say(change.blocks) } } } : {}) });
        }
        if (!picked.length) return { company, voucher_count: 0, note: "Nothing to reverse.", already_as_before: same, skipped };
        return { edit_id: makeJob(company, picked, null, null, "undo"), NEXT, reverses: a.edit_id, company, voucher_count: picked.length, already_as_before: same, skipped, vouchers: picked.map(show), expires_in_minutes: MINUTES };
      },
    },
  ];
};
