import { useState } from "react";
import { CheckCircle2, MessageSquare, RotateCcw } from "lucide-react";
import { Badge, Button, Card, Code, Dialog, EmptyState, ErrorState, Field, formatDate, Segmented, SkeletonRows, Textarea, toast } from "@firmos/ui";
import { useClearNote, useReviewNotes } from "../../data/api";
import type { ReviewNote } from "../../data/types";

export function ReviewNotes({ locked }: { locked: boolean }) {
  const notes = useReviewNotes();
  const clear = useClearNote();
  const [view, setView] = useState<"open" | "cleared">("open");
  const [clearing, setClearing] = useState<ReviewNote | null>(null);
  const [response, setResponse] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const list = notes.data?.filter((n) => n.cleared === (view === "cleared")) ?? [];

  const submit = () => {
    if (!clearing) return;
    if (response.trim().length < 10) { setErr("Explain how the note was resolved, with the working paper reference"); return; }
    clear.mutate({ id: clearing.id, response: response.trim() }, {
      onSuccess: () => { toast.success(`Note on ${clearing.wpRef} cleared`); setClearing(null); setResponse(""); setErr(null); },
      onError: (e) => toast.error(`Not saved. Reference ${e.message}`),
    });
  };
  const reopen = (n: ReviewNote) => clear.mutate({ id: n.id, response: "", reopen: true }, { onSuccess: () => toast.success(`Note on ${n.wpRef} reopened`), onError: (e) => toast.error(`Not saved. Reference ${e.message}`) });

  return (
    <Card>
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 p-3">
        <Segmented label="Notes" value={view} onChange={setView} options={[
          { value: "open", label: `Open (${notes.data?.filter((n) => !n.cleared).length ?? "–"})` },
          { value: "cleared", label: `Cleared (${notes.data?.filter((n) => n.cleared).length ?? "–"})` },
        ]} />
        <span className="hidden text-xs text-slate-500 sm:block">Raise new notes from a working paper.</span>
      </div>
      {notes.isError ? <ErrorState reference={notes.error.message} onRetry={() => notes.refetch()} />
        : notes.isLoading ? <SkeletonRows rows={3} cols={3} />
        : list.length === 0 ? <EmptyState icon={view === "open" ? <CheckCircle2 className="size-5" /> : <MessageSquare className="size-5" />} title={view === "open" ? "No open review notes" : "No cleared notes yet"} body={view === "open" ? "This gate for sign-off is clear." : undefined} />
        : (
          <ul className="divide-y divide-slate-100">
            {list.map((n) => (
              <li key={n.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2"><Code>{n.wpRef}</Code>{n.severity === "high" && <Badge tone="danger">High</Badge>}<span className="text-xs text-slate-500">{n.by} → {n.to} · {formatDate(n.raised, { year: false })}</span></div>
                  <p className="mt-1.5 text-[13px] text-slate-800">{n.text}</p>
                  {n.response && <p className="mt-1.5 border-l-2 border-emerald-300 pl-2 text-[13px] text-slate-600"><span className="font-medium text-emerald-800">Response: </span>{n.response}</p>}
                </div>
                {!locked && (n.cleared
                  ? <Button size="sm" variant="ghost" icon={<RotateCcw className="size-3.5" />} onClick={() => reopen(n)}>Reopen</Button>
                  : <Button size="sm" icon={<CheckCircle2 className="size-3.5" />} onClick={() => setClearing(n)}>Clear</Button>)}
              </li>
            ))}
          </ul>
        )}
      <Dialog open={!!clearing} onOpenChange={(o) => { if (!o) { setClearing(null); setErr(null); } }} title={`Clear note on ${clearing?.wpRef ?? ""}`} description={clearing?.text}
        footer={<><Button onClick={() => setClearing(null)}>Cancel</Button><Button variant="primary" loading={clear.isPending} onClick={submit}>Clear note</Button></>}>
        <Field label="How was it resolved?" required error={err}>{(p) => <Textarea {...p} autoFocus rows={4} value={response} onChange={(e) => setResponse(e.target.value)} placeholder="e.g. Re-tested 12 items with April sales prices; NRV write-down of ₹3.2 lakh proposed at C2 para 6." />}</Field>
      </Dialog>
    </Card>
  );
}
