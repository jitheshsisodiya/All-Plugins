import { useMemo, useState } from "react";
import { FileCheck2, MessageSquarePlus, Paperclip } from "lucide-react";
import { Avatar, Button, Card, Code, DataTable, Drawer, Field, formatDate, Select, Textarea, toast, type ColumnDef } from "@firmos/ui";
import { useAddNote, useReviewNotes, useSetWpStatus, useWorkingPapers } from "../../data/api";
import type { WorkingPaper, WpStatus } from "../../data/types";
import { WpBadge } from "../../app/status";
import { roleUser, usePrefs } from "../../app/prefs";

const next: Partial<Record<WpStatus, { to: WpStatus; label: string }>> = {
  "Not started": { to: "In progress", label: "Start work" },
  "In progress": { to: "Ready for review", label: "Submit for review" },
  "Ready for review": { to: "Reviewed", label: "Sign off as reviewer" },
};

function WpDrawer({ wp, locked, onClose }: { wp: WorkingPaper | null; locked: boolean; onClose: () => void }) {
  const { role } = usePrefs();
  const me = roleUser[role];
  const setStatus = useSetWpStatus();
  const addNote = useAddNote();
  const notes = useReviewNotes();
  const [note, setNote] = useState("");
  const [severity, setSeverity] = useState<"normal" | "high">("normal");
  const [noteErr, setNoteErr] = useState<string | null>(null);
  if (!wp) return null;
  const step = next[wp.status];
  const isSelfReview = step?.to === "Reviewed" && wp.preparer === me;
  const canReview = role === "partner" || role === "manager";
  const wpNotes = notes.data?.filter((n) => n.wpRef === wp.ref) ?? [];

  const advance = () => step && setStatus.mutate({ id: wp.id, status: step.to, by: me }, {
    onSuccess: () => { toast.success(`${wp.ref} is now ${step.to.toLowerCase()}`); onClose(); },
    onError: (e) => toast.error(e.message === "SELF-REVIEW-BLOCKED" ? "You prepared this paper, so you can't review it. Ask the assigned reviewer." : `Not saved. Reference ${e.message}`),
  });
  const raise = () => {
    if (note.trim().length < 10) { setNoteErr("Write the note in a sentence or two"); return; }
    addNote.mutate({ wpRef: wp.ref, text: note.trim(), by: me, to: wp.preparer, severity }, {
      onSuccess: () => { toast.success(`Review note raised on ${wp.ref} for ${wp.preparer}`); setNote(""); setNoteErr(null); },
      onError: (e) => toast.error(`Not saved. Reference ${e.message}`),
    });
  };

  return (
    <Drawer open onOpenChange={(o) => !o && onClose()} title={<span className="flex items-center gap-2"><Code>{wp.ref}</Code>{wp.title}</span>} subtitle={`${wp.area} · last updated ${formatDate(wp.updated)}`}
      footer={locked ? <span className="text-[13px] text-slate-500">The file is signed and locked.</span> : step && (
        <>
          {isSelfReview && <span className="mr-auto self-center text-xs text-amber-800">You prepared this paper; the reviewer must sign it off.</span>}
          <Button variant="primary" icon={<FileCheck2 className="size-4" />} loading={setStatus.isPending} onClick={advance}
            disabled={step.to === "Reviewed" && !canReview}>{step.label}</Button>
        </>
      )}>
      <dl className="grid grid-cols-2 gap-4 text-[13px]">
        <div><dt className="text-slate-500">Status</dt><dd className="mt-1"><WpBadge status={wp.status} /></dd></div>
        <div><dt className="text-slate-500">Evidence</dt><dd className="mt-1 flex items-center gap-1 font-medium text-slate-800"><Paperclip className="size-3.5 text-slate-400" />{wp.evidence} files</dd></div>
        <div><dt className="text-slate-500">Preparer</dt><dd className="mt-1 flex items-center gap-2 font-medium text-slate-800"><Avatar name={wp.preparer} />{wp.preparer}</dd></div>
        <div><dt className="text-slate-500">Reviewer</dt><dd className="mt-1 flex items-center gap-2 font-medium text-slate-800"><Avatar name={wp.reviewer} />{wp.reviewer}</dd></div>
      </dl>
      <div className="mt-5 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-[13px] text-slate-600">
        The working paper itself (Excel, PDF or the in-app template) opens here in production, with its evidence list and version history.
      </div>

      <h3 className="mt-6 text-sm font-semibold text-slate-900">Review notes on {wp.ref}</h3>
      {wpNotes.length === 0 ? <p className="mt-1 text-[13px] text-slate-500">None yet.</p> : (
        <ul className="mt-2 space-y-2">
          {wpNotes.map((n) => <li key={n.id} className="rounded-lg border border-slate-200 p-3 text-[13px]"><p className="text-slate-800">{n.text}</p><p className="mt-1 text-xs text-slate-500">{n.by} → {n.to} · {n.cleared ? "Cleared" : "Open"}</p></li>)}
        </ul>
      )}
      {!locked && (
        <div className="mt-4 space-y-2">
          <Field label="Raise a review note" error={noteErr}>{(p) => <Textarea {...p} rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder={`What should ${wp.preparer.split(" ")[0]} do?`} />}</Field>
          <div className="flex items-center gap-2">
            <Select aria-label="Severity" value={severity} onChange={(e) => setSeverity(e.target.value as "normal" | "high")} className="w-36"><option value="normal">Normal</option><option value="high">High priority</option></Select>
            <Button icon={<MessageSquarePlus className="size-4" />} loading={addNote.isPending} onClick={raise}>Raise note</Button>
          </div>
        </div>
      )}
    </Drawer>
  );
}

export function WorkingPapers({ locked }: { locked: boolean }) {
  const wps = useWorkingPapers();
  const { density } = usePrefs();
  const [openId, setOpenId] = useState<string | null>(null);
  const [status, setStatus] = useState<WpStatus | "all">("all");
  const rows = useMemo(() => wps.data?.filter((w) => status === "all" || w.status === status), [wps.data, status]);
  const columns: ColumnDef<WorkingPaper, any>[] = [
    { accessorKey: "ref", header: "Ref", size: 64, cell: ({ getValue }) => <Code>{getValue<string>()}</Code> },
    { accessorKey: "title", header: "Working paper", cell: ({ row }) => <div><p className="font-medium text-slate-900">{row.original.title}</p><p className="text-xs text-slate-500">{row.original.area}</p></div> },
    { accessorKey: "preparer", header: "Preparer" },
    { accessorKey: "reviewer", header: "Reviewer" },
    { accessorKey: "evidence", header: "Evidence", meta: { align: "right" } },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <WpBadge status={row.original.status} /> },
    { accessorKey: "updated", header: "Updated", cell: ({ getValue }) => formatDate(getValue<string>(), { year: false }) },
  ];
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
        <Select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value as WpStatus | "all")} className="w-48">
          <option value="all">All statuses</option>
          {(["Not started", "In progress", "Ready for review", "Reviewed"] as WpStatus[]).map((s) => <option key={s}>{s}</option>)}
        </Select>
        <span className="text-xs text-slate-500">Click a paper to open it, move it forward or raise a review note.</span>
      </div>
      <DataTable label="Working papers" data={rows} columns={columns} getRowId={(w) => w.id} density={density}
        loading={wps.isLoading} error={wps.isError ? wps.error.message : null} onRetry={() => wps.refetch()} onRowClick={(w) => setOpenId(w.id)} />
      <WpDrawer wp={wps.data?.find((w) => w.id === openId) ?? null} locked={locked} onClose={() => setOpenId(null)} />
    </Card>
  );
}
