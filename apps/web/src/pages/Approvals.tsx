import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Check, CheckCheck, Lock, ShieldAlert, X } from "lucide-react";
import { Avatar, Badge, Button, Card, cn, ConfirmDialog, EmptyState, ErrorState, Field, formatDate, SkeletonRows, Textarea, toast } from "@firmos/ui";
import { useApprovals, useClients, useDecideApproval } from "../data/api";
import type { Approval } from "../data/types";
import { Page, PageHeader } from "../app/PageHeader";
import { can, usePrefs } from "../app/prefs";
import { useFormat } from "../app/useFormat";

export function ApprovalsPage() {
  const { role } = usePrefs();
  const navigate = useNavigate();
  const approvals = useApprovals();
  const clients = useClients();
  const decide = useDecideApproval();
  const { money } = useFormat();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [comment, setComment] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [confirmRegulated, setConfirmRegulated] = useState(false);
  const canDecide = can.approve(role);

  if (!(role === "partner" || role === "manager")) {
    return <Page><Card><EmptyState icon={<Lock className="size-5" />} title="Approvals are for partners and managers" action={<Button onClick={() => navigate({ to: "/" })}>Go to Home</Button>} /></Card></Page>;
  }
  const list = approvals.data ?? [];
  const selected = list.find((a) => a.id === selectedId) ?? list[0];
  const clientName = (id?: string) => clients.data?.find((c) => c.id === id)?.name;

  const act = (a: Approval, decision: "approved" | "rejected") => {
    if (decision === "rejected" && comment.trim().length < 5) { setErr("Say why, so the requester can act on it"); return; }
    decide.mutate({ id: a.id, decision, comment: comment.trim() }, {
      onSuccess: () => {
        setComment(""); setErr(null); setSelectedId(null);
        toast.success(`${decision === "approved" ? "Approved" : "Rejected"}: ${a.title}`, a.regulated ? undefined : { action: { label: "Undo", onClick: () => decide.mutate({ id: a.id, decision, comment: "", restore: a }) } });
      },
      onError: (e) => toast.error(`Not saved. Nothing was changed. Reference ${e.message}`),
    });
  };

  return (
    <>
      <PageHeader title="Approvals" meta={<span>{approvals.isLoading ? "Loading…" : `${list.length} waiting`}{!canDecide && " · view only: partners decide"}</span>} />
      <Page>
        {approvals.isError ? <Card><ErrorState reference={approvals.error.message} onRetry={() => approvals.refetch()} /></Card>
          : approvals.isLoading ? <Card><SkeletonRows rows={5} cols={3} /></Card>
          : list.length === 0 ? <Card><EmptyState icon={<CheckCheck className="size-5" />} title="Nothing waiting for approval" body="New requests appear here and in your notifications." /></Card>
          : (
            <div className="grid gap-4 @3xl:grid-cols-[380px_minmax(0,1fr)]">
              <Card className="overflow-hidden">
                <ul role="listbox" aria-label="Approval requests" className="divide-y divide-slate-100">
                  {list.map((a) => (
                    <li key={a.id} role="option" aria-selected={a.id === selected?.id} tabIndex={0}
                      onClick={() => { setSelectedId(a.id); setComment(""); setErr(null); }}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelectedId(a.id); } }}
                      className={cn("cursor-pointer px-4 py-3 outline-none hover:bg-slate-50 focus-visible:bg-brand-50/60", a.id === selected?.id && "bg-brand-50/70 hover:bg-brand-50/70")}>
                      <div className="flex items-center gap-2">
                        <Badge tone={a.regulated ? "danger" : "neutral"}>{a.kind}</Badge>
                        <span className="ml-auto text-xs text-slate-400">{formatDate(a.requestedOn, { year: false })}</span>
                      </div>
                      <p className="mt-1.5 text-[13px] font-medium text-slate-900">{a.title}</p>
                      <p className="mt-0.5 text-xs text-slate-500">{a.requestedBy}{a.amount ? ` · ${money(a.amount)}` : ""}</p>
                    </li>
                  ))}
                </ul>
              </Card>
              {selected && (
                <Card className="flex flex-col">
                  <div className="border-b border-slate-100 px-5 py-4">
                    <div className="flex flex-wrap items-center gap-2"><Badge tone={selected.regulated ? "danger" : "neutral"}>{selected.kind}</Badge>{selected.regulated && <Badge tone="danger" dot>Regulated deliverable</Badge>}</div>
                    <h2 className="mt-2 text-base font-semibold text-slate-900">{selected.title}</h2>
                    <p className="mt-1 flex items-center gap-2 text-[13px] text-slate-600"><Avatar name={selected.requestedBy} />Requested by {selected.requestedBy} on {formatDate(selected.requestedOn)}{selected.clientId && <> · <Link to="/clients/$clientId" params={{ clientId: selected.clientId }} className="text-brand-700 hover:underline">{clientName(selected.clientId)}</Link></>}</p>
                  </div>
                  <div className="flex-1 space-y-4 px-5 py-4">
                    <p className="text-[13px] text-slate-700">{selected.note}</p>
                    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                      {selected.amount !== undefined && <div><dt className="text-xs text-slate-500">Amount</dt><dd className="num text-[15px] font-semibold text-slate-900">{money(selected.amount)}</dd></div>}
                      {selected.details.map((d) => <div key={d.label}><dt className="text-xs text-slate-500">{d.label}</dt><dd className="text-[13px] font-medium text-slate-800">{d.value}</dd></div>)}
                    </dl>
                    {selected.regulated && (
                      <p className="flex gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-[13px] text-red-900"><ShieldAlert className="mt-0.5 size-4 shrink-0" />This is a regulated professional deliverable. Approval needs your explicit confirmation and cannot be undone from here.</p>
                    )}
                    {canDecide && <Field label="Comment" hint="Required when rejecting. Saved to the audit trail." error={err}>{(p) => <Textarea {...p} rows={3} value={comment} onChange={(e) => setComment(e.target.value)} />}</Field>}
                  </div>
                  {canDecide ? (
                    <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-3">
                      <Button variant="danger" icon={<X className="size-4" />} onClick={() => act(selected, "rejected")} disabled={decide.isPending}>Reject</Button>
                      <Button variant="primary" icon={<Check className="size-4" />} loading={decide.isPending} onClick={() => (selected.regulated ? setConfirmRegulated(true) : act(selected, "approved"))}>Approve</Button>
                    </div>
                  ) : <p className="border-t border-slate-100 px-5 py-3 text-[13px] text-slate-500">Only partners can approve. You can see what is waiting and follow up.</p>}
                </Card>
              )}
            </div>
          )}
      </Page>
      {selected && <ConfirmDialog open={confirmRegulated} onOpenChange={setConfirmRegulated} title="Approve a regulated deliverable?" confirmLabel="Approve" typeToConfirm="APPROVE"
        body={<p>You confirm you have personally reviewed <strong>{selected.title}</strong> and its attachments. Your name, the time and your comment are recorded.</p>}
        onConfirm={() => act(selected, "approved")} />}
    </>
  );
}
