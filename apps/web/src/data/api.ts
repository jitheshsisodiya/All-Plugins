// Data access for the prototype. Every screen goes through these hooks, so replacing the in-memory
// sample store with the real API (generated OpenAPI client) is a change in this one file.
import { useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { getPrefs } from "../app/prefs";
import * as S from "./sample";
import { importRuleError } from "../lib/tallyImport";
import type { Activity, Approval, Client, Engagement, GstReturn, ReviewNote, TallyImport, Task, WorkingPaper } from "./types";

const clone = <T,>(v: T): T => structuredClone(v);
const db = {
  clients: clone(S.clients), engagements: clone(S.engagements), tasks: clone(S.tasks), workingPapers: clone(S.workingPapers),
  reviewNotes: clone(S.reviewNotes), gstReturns: clone(S.gstReturns), approvals: clone(S.approvals), notifications: clone(S.notifications),
  activity: clone(S.activity), leadLines: clone(S.leadLines), tallyImports: [] as TallyImport[], invoices: clone(S.invoices), documents: clone(S.documents), timesheet: [] as { id: string; hours: number; clientId: string; note: string; date: string }[],
};

let seq = 1000;
const id = (p: string) => `${p}${++seq}`;
const now = () => `${S.TODAY}T${new Date().toTimeString().slice(0, 5)}`;

/** Simulated network: latency, and failures when the prototype control asks for them. */
async function call<T>(fn: () => T): Promise<T> {
  const { slowNetwork, failRequests } = getPrefs();
  await new Promise((r) => setTimeout(r, slowNetwork ? 1800 : 180 + Math.random() * 160));
  if (failRequests) throw new Error(`REQ-${Math.random().toString(36).slice(2, 8).toUpperCase()}`);
  return clone(fn());
}
function log(entry: Omit<Activity, "id" | "at">) {
  db.activity.unshift({ id: id("a"), at: now(), ...entry });
}

/* ---------- queries ---------- */
export const useClients = () => useQuery({ queryKey: ["clients"], queryFn: () => call(() => db.clients) });
export const useClient = (cid: string) => useQuery({ queryKey: ["clients", cid], queryFn: () => call(() => { const c = db.clients.find((x) => x.id === cid); if (!c) throw new Error("NOT-FOUND"); return c; }) });
export const useEngagements = (clientId?: string) => useQuery({ queryKey: ["engagements", clientId ?? "all"], queryFn: () => call(() => db.engagements.filter((e) => !clientId || e.clientId === clientId)) });
export const useEngagement = (eid: string) => useQuery({ queryKey: ["engagement", eid], queryFn: () => call(() => { const e = db.engagements.find((x) => x.id === eid); if (!e) throw new Error("NOT-FOUND"); return e; }) });
export const useTasks = () => useQuery({ queryKey: ["tasks"], queryFn: () => call(() => db.tasks) });
export const useWorkingPapers = () => useQuery({ queryKey: ["wps"], queryFn: () => call(() => db.workingPapers) });
export const useReviewNotes = () => useQuery({ queryKey: ["notes"], queryFn: () => call(() => db.reviewNotes) });
export const useGstReturns = () => useQuery({ queryKey: ["gst"], queryFn: () => call(() => db.gstReturns) });
export const useApprovals = () => useQuery({ queryKey: ["approvals"], queryFn: () => call(() => db.approvals) });
export const useNotifications = () => useQuery({ queryKey: ["notifications"], queryFn: () => call(() => db.notifications) });
export const useActivity = (filter: { clientId?: string; engagementId?: string } = {}) =>
  useQuery({ queryKey: ["activity", filter], queryFn: () => call(() => db.activity.filter((a) => (!filter.clientId || a.clientId === filter.clientId) && (!filter.engagementId || a.engagementId === filter.engagementId))) });
export const useInvoices = (clientId: string) => useQuery({ queryKey: ["invoices", clientId], queryFn: () => call(() => db.invoices.filter((i) => i.clientId === clientId)) });
export const useDocuments = () => useQuery({ queryKey: ["documents"], queryFn: () => call(() => db.documents) });
export const usePeople = () => useQuery({ queryKey: ["people"], queryFn: () => call(() => S.people), staleTime: Infinity });
export const useLeadLines = () => useQuery({ queryKey: ["lead"], queryFn: () => call(() => db.leadLines) });
export const useDashboard = () => useQuery({ queryKey: ["dashboard"], queryFn: () => call(() => ({ months: S.months, revenueByDept: S.revenueByDept, billedVsCollected: S.billedVsCollected, utilisation: S.utilisation, ageing: S.ageing })) });
export const useConnectors = () => useQuery({ queryKey: ["connectors"], queryFn: () => call(() => S.connectors) });
export const useTallyImports = (clientId: string) => useQuery({ queryKey: ["tally", clientId], queryFn: () => call(() => db.tallyImports.filter((t) => t.clientId === clientId)) });
export const useTimesheet = () => useQuery({ queryKey: ["timesheet"], queryFn: () => call(() => db.timesheet) });

/* ---------- mutations ---------- */
function useAct<A, R = void>(fn: (a: A) => R, invalidate: QueryKey[]) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (a: A) => call(() => fn(a)),
    onSuccess: () => invalidate.forEach((k) => qc.invalidateQueries({ queryKey: k })),
  });
}

export const useToggleTask = () => useAct((a: { id: string; done: boolean }) => { const t = db.tasks.find((x) => x.id === a.id); if (t) t.done = a.done; }, [["tasks"]]);
export const useAddTask = () => useAct((a: Omit<Task, "id" | "done">) => { const t = { ...a, id: id("t"), done: false }; db.tasks.unshift(t); log({ who: a.assignee, text: `was assigned "${a.title}"`, clientId: a.clientId }); return t; }, [["tasks"], ["activity"]]);
export const useLogTime = () => useAct((a: { hours: number; clientId: string; note: string }) => { db.timesheet.push({ ...a, id: id("ts"), date: S.TODAY }); }, [["timesheet"]]);

export const useDecideApproval = () => useAct((a: { id: string; decision: "approved" | "rejected"; comment: string; restore?: Approval }) => {
  if (a.restore) { db.approvals.unshift(a.restore); return; }
  const ap = db.approvals.find((x) => x.id === a.id);
  db.approvals = db.approvals.filter((x) => x.id !== a.id);
  if (ap) log({ who: "Ananya Mehta", text: `${a.decision} "${ap.title}"${a.comment ? `: ${a.comment}` : ""}`, clientId: ap.clientId });
}, [["approvals"], ["activity"]]);

export const useClearNote = () => useAct((a: { id: string; response: string; reopen?: boolean }) => {
  const n = db.reviewNotes.find((x) => x.id === a.id);
  if (!n) return;
  n.cleared = !a.reopen; n.response = a.reopen ? undefined : a.response;
  log({ who: n.to, text: `${a.reopen ? "reopened" : "cleared"} review note on ${n.wpRef}`, clientId: "sharma-textiles-pvt-ltd", engagementId: "e-stx-sa" });
}, [["notes"], ["activity"]]);
export const useAddNote = () => useAct((a: Omit<ReviewNote, "id" | "cleared" | "raised">) => { db.reviewNotes.unshift({ ...a, id: id("rn"), raised: S.TODAY, cleared: false }); log({ who: a.by, text: `raised a review note on ${a.wpRef}`, clientId: "sharma-textiles-pvt-ltd", engagementId: "e-stx-sa" }); }, [["notes"], ["activity"]]);
export const useSetWpStatus = () => useAct((a: { id: string; status: WorkingPaper["status"]; by: string }) => {
  const wp = db.workingPapers.find((x) => x.id === a.id);
  if (!wp) return;
  // Quality gate enforced in the data layer, not just the button: nobody reviews their own work.
  if (a.status === "Reviewed" && wp.preparer === a.by) throw new Error("SELF-REVIEW-BLOCKED");
  wp.status = a.status; wp.updated = S.TODAY;
  log({ who: a.by, text: `marked ${wp.ref} as ${a.status.toLowerCase()}`, clientId: "sharma-textiles-pvt-ltd", engagementId: "e-stx-sa" });
}, [["wps"], ["activity"]]);
export const useSignOff = () => useAct((a: { engagementId: string; udin: string; by: string }) => {
  const e = db.engagements.find((x) => x.id === a.engagementId);
  if (!e) return;
  e.stage = "Archived";
  log({ who: a.by, text: `signed the audit report and recorded UDIN ${a.udin}`, clientId: e.clientId, engagementId: e.id });
}, [["engagement"], ["engagements"], ["activity"]]);

export const useUpdateReturn = () => useAct((a: { id: string; status: GstReturn["status"]; arn?: string }) => {
  const r = db.gstReturns.find((x) => x.id === a.id);
  if (!r) return;
  r.status = a.status; if (a.arn) r.arn = a.arn;
  log({ who: r.assignee, text: a.arn ? `recorded ARN ${a.arn} for ${r.form} ${r.period}` : `moved ${r.form} ${r.period} to ${a.status}`, clientId: r.clientId });
}, [["gst"], ["activity"]]);
export const useSendReminder = () => useAct((a: { clientIds: string[]; what: string }) => {
  a.clientIds.forEach((cid) => log({ who: "Automation", text: `sent a reminder: ${a.what}`, clientId: cid }));
}, [["activity"]]);

export const useAssignPartner = () => useAct((a: { ids: string[]; partner: string }) => { db.clients.forEach((c) => { if (a.ids.includes(c.id)) c.partner = a.partner; }); }, [["clients"]]);
export const useAddEngagement = () => useAct((a: Omit<Engagement, "id" | "actualHours" | "billed" | "stage">) => {
  const e: Engagement = { ...a, id: id("e"), actualHours: 0, billed: 0, stage: "Acceptance" };
  db.engagements.unshift(e);
  log({ who: a.partner, text: `created engagement "${a.name} FY ${a.fy}" (awaiting acceptance checks)`, clientId: a.clientId, engagementId: e.id });
  return e;
}, [["engagements"], ["activity"]]);
export const useAddClient = () => useAct((a: Pick<Client, "name" | "type" | "group" | "partner" | "city"> & { pan: string }) => {
  const c: Client = { ...a, id: a.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") + "-" + (++seq), manager: "Sneha Kapoor", services: [], feesYtd: 0, outstanding: 0, oldestDueDays: 0, health: "good", aiPolicy: "masked",
    registrations: [{ kind: "PAN", value: a.pan.toUpperCase() }], contacts: [], since: S.TODAY };
  db.clients.unshift(c);
  return c;
}, [["clients"]]);
export const useRequestDocuments = () => useAct((a: { clientId: string; items: string[]; dueInDays: number }) => {
  log({ who: "Ananya Mehta", text: `requested ${a.items.length} document(s) through the client portal, due in ${a.dueInDays} days`, clientId: a.clientId });
}, [["activity"]]);
/** An AI draft is only recorded once a person has reviewed it; the trace id links the masked request, model and reviewer. */
export const useAcceptAiDraft = () => useAct((a: { clientId: string; traceId: string; task: string; reviewer: string }) => {
  log({ who: a.reviewer, text: `reviewed and accepted an AI draft: ${a.task} (trace ${a.traceId})`, clientId: a.clientId });
}, [["activity"]]);
export const useMapLeadLine = () => useAct((a: { id: string; schedule: string; by: string }) => {
  const l = db.leadLines.find((x) => x.id === a.id);
  if (!l) return;
  l.schedule = a.schedule; l.mapped = true;
  log({ who: a.by, text: `mapped "${l.head}" to ${a.schedule}`, clientId: "sharma-textiles-pvt-ltd", engagementId: "e-stx-sa" });
}, [["lead"], ["activity"]]);
/** The import rules are checked here, not only in the dialog. */
export const useAddTallyImport = () => useAct((a: Omit<TallyImport, "id" | "importedAt">) => {
  const broken = importRuleError(a, db.tallyImports.filter((t) => t.clientId === a.clientId), S.TODAY);
  if (broken) throw new Error(broken);
  const t: TallyImport = { ...a, id: id("tb"), importedAt: now() };
  db.tallyImports.unshift(t);
  log({ who: a.importedBy, text: `imported a Tally trial balance as at ${a.asAt} (${a.rows.length} rows${a.difference ? ", debits and credits differ" : ""})`, clientId: a.clientId });
  return t;
}, [["tally"], ["activity"]]);
export const useMarkAllRead = () => useAct((_: void) => { db.notifications.forEach((n) => { n.read = true; }); }, [["notifications"]]);
