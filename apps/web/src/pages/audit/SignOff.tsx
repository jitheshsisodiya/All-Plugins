import { useState } from "react";
import { CheckCircle2, CircleAlert, Lock, PenLine, XCircle } from "lucide-react";
import { Button, Card, CardHeader, cn, ConfirmDialog, Field, Input, Skeleton, toast } from "@firmos/ui";
import { useLeadLines, useReviewNotes, useSignOff, useWorkingPapers } from "../../data/api";
import type { Engagement } from "../../data/types";
import { can, roleUser, usePrefs } from "../../app/prefs";
import { isUdin } from "../../lib/validation";


export interface Gate { label: string; ok: boolean; detail: string; tab?: string }

export function useGates(): { gates: Gate[] | null } {
  const wps = useWorkingPapers();
  const notes = useReviewNotes();
  const lines = useLeadLines();
  if (!wps.data || !notes.data || !lines.data) return { gates: null };
  const notReviewed = wps.data.filter((w) => w.status !== "Reviewed").length;
  const open = notes.data.filter((n) => !n.cleared).length;
  const unmapped = lines.data.filter((l) => !l.mapped).length;
  return { gates: [
    { label: "Every working paper is reviewed", ok: notReviewed === 0, detail: notReviewed ? `${notReviewed} of ${wps.data.length} not reviewed yet` : `${wps.data.length} of ${wps.data.length} reviewed`, tab: "papers" },
    { label: "No open review notes", ok: open === 0, detail: open ? `${open} open` : "All cleared", tab: "notes" },
    { label: "Trial balance fully mapped", ok: unmapped === 0, detail: unmapped ? `${unmapped} ledger group unmapped` : "All balances mapped", tab: "lead" },
    { label: "Engagement quality control review", ok: true, detail: "Not required for this engagement under the firm's policy" },
  ] };
}

export function SignOff({ engagement, onGoTo }: { engagement: Engagement; onGoTo: (tab: string) => void }) {
  const { role } = usePrefs();
  const { gates } = useGates();
  const sign = useSignOff();
  const [udin, setUdin] = useState("");
  const [touched, setTouched] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const signed = engagement.stage === "Archived";
  const udinOk = isUdin(udin);
  const allOk = !!gates?.every((g) => g.ok);
  const isPartner = can.signOff(role);

  if (signed) {
    return (
      <Card className="flex items-start gap-3 p-5">
        <Lock className="mt-0.5 size-5 text-emerald-700" aria-hidden />
        <div>
          <p className="text-sm font-semibold text-slate-900">Signed and locked</p>
          <p className="mt-1 text-[13px] text-slate-600">The audit report was signed by {engagement.partner} and the UDIN recorded. The file is read-only; reopening needs a documented reason and is logged.</p>
        </div>
      </Card>
    );
  }

  return (
    <div className="grid gap-4 @3xl:grid-cols-2">
      <Card>
        <CardHeader title="Before the report can be signed" description="Checked by the platform from the file itself, not ticked by hand" />
        {!gates ? <div className="space-y-3 p-4">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-10 w-full" />)}</div> : (
          <ul className="divide-y divide-slate-100">
            {gates.map((g) => (
              <li key={g.label} className="flex items-start gap-3 px-4 py-3">
                {g.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-label="Passed" /> : <XCircle className="mt-0.5 size-4 shrink-0 text-red-600" aria-label="Not passed" />}
                <div className="min-w-0 flex-1"><p className="text-[13px] font-medium text-slate-900">{g.label}</p><p className="text-xs text-slate-500">{g.detail}</p></div>
                {!g.ok && g.tab && <Button size="sm" variant="link" onClick={() => onGoTo(g.tab!)}>Resolve</Button>}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <CardHeader title="Partner sign-off" description="The platform records the signature; it never issues a report on its own" />
        <div className="space-y-4 p-4">
          {!isPartner && <p className="flex gap-2 rounded-lg bg-slate-50 p-3 text-[13px] text-slate-700"><CircleAlert className="mt-0.5 size-4 shrink-0 text-slate-500" />Only the engagement partner can sign. You can see the gates and help clear them.</p>}
          <Field label="UDIN" required hint="Generate it on the ICAI UDIN portal after reviewing the final report, then record it here. 18 characters."
            error={touched && udin && !udinOk ? "That is not a valid UDIN: 2-digit year, 6-digit membership number, then 10 letters or digits" : null}>
            {(p) => <Input {...p} value={udin} maxLength={18} onChange={(e) => setUdin(e.target.value.toUpperCase())} onBlur={() => setTouched(true)} className="font-mono tracking-wide" placeholder="26123456ABCDE12345" disabled={!isPartner || !allOk} />}
          </Field>
          <Button variant="primary" icon={<PenLine className="size-4" />} disabled={!isPartner || !allOk || !udinOk} onClick={() => setConfirm(true)} className={cn(!allOk && "opacity-60")}>Sign audit report</Button>
          {!allOk && gates && <p className="text-xs text-slate-500">Signing unlocks when every check on the left has passed.</p>}
        </div>
      </Card>

      <ConfirmDialog open={confirm} onOpenChange={setConfirm} title="Sign the audit report?" confirmLabel="Sign and lock the file" typeToConfirm="SIGN"
        body={<>
          <p>You are signing the independent auditor's report for this engagement as {roleUser[role]}, with UDIN <span className="font-mono font-semibold">{udin}</span>.</p>
          <p>The file will be locked. This is recorded in the audit trail with your name and time.</p>
        </>}
        onConfirm={() => sign.mutate({ engagementId: engagement.id, udin: udin.trim(), by: roleUser[role] }, {
          onSuccess: () => toast.success("Report signed and UDIN recorded. The file is now locked."),
          onError: (e) => toast.error(`Not signed. Nothing was changed. Reference ${e.message}`),
        })} />
    </div>
  );
}
