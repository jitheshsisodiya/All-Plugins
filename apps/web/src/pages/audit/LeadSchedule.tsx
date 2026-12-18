import { useState } from "react";
import { Info } from "lucide-react";
import { Badge, Button, Card, cn, ErrorState, formatDrCr, Select, SkeletonRows, toast } from "@firmos/ui";
import { useLeadLines, useMapLeadLine } from "../../data/api";
import { roleUser, usePrefs } from "../../app/prefs";

const schedules = ["Balance Sheet · Note 10 Trade receivables", "Balance Sheet · Note 14 Other current liabilities", "Statement of P&L · Note 24 Other income"];

export function LeadSchedule({ locked }: { locked: boolean }) {
  const lines = useLeadLines();
  const map = useMapLeadLine();
  const { role, numberStyle } = usePrefs();
  const [choice, setChoice] = useState<Record<string, string>>({});

  if (lines.isError) return <Card><ErrorState reference={lines.error.message} onRetry={() => lines.refetch()} /></Card>;
  if (lines.isLoading) return <Card><SkeletonRows rows={8} cols={5} /></Card>;
  return (
    <Card>
      <div className="flex items-start gap-2 border-b border-slate-100 bg-slate-50/60 px-4 py-2.5 text-xs text-slate-600">
        <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        Sample figures for 1 April to 30 November. In production the trial balance comes from a TallyPrime export uploaded on the client's Tally data tab, with a completeness check before it is used here.
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-0 text-[13px]" aria-label="Lead schedule">
          <thead>
            <tr className="text-xs text-slate-500">
              {["Ledger group", "Mapped to", "Current year", "Previous year", "Change", ""].map((h, i) => <th key={i} scope="col" className={cn("border-b border-slate-200 bg-slate-50 px-3 py-2 font-medium", i >= 2 && i <= 4 ? "text-right" : "text-left")}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {lines.data!.map((l) => {
              const change = l.py ? ((Math.abs(l.cy) - Math.abs(l.py)) / Math.abs(l.py)) * 100 : null;
              const flag = change !== null && Math.abs(change) > 20;
              return (
                <tr key={l.id} className={cn(!l.mapped && "bg-amber-50/70")}>
                  <td className="border-b border-slate-100 px-3 py-2.5 font-medium text-slate-900">{l.head}</td>
                  <td className="border-b border-slate-100 px-3 py-2.5 text-slate-600">
                    {l.mapped ? l.schedule : locked ? "Not mapped" : (
                      <div className="flex items-center gap-2">
                        <Select aria-label={`Map ${l.head}`} value={choice[l.id] ?? ""} onChange={(e) => setChoice({ ...choice, [l.id]: e.target.value })} className="h-7 w-64 text-[13px]">
                          <option value="">Choose a schedule…</option>
                          {schedules.map((s) => <option key={s}>{s}</option>)}
                        </Select>
                        <Button size="sm" disabled={!choice[l.id]} loading={map.isPending} onClick={() => map.mutate({ id: l.id, schedule: choice[l.id]!, by: roleUser[role] }, { onSuccess: () => toast.success(`${l.head} mapped`), onError: (e) => toast.error(`Not saved. Reference ${e.message}`) })}>Map</Button>
                      </div>
                    )}
                  </td>
                  <td className="num border-b border-slate-100 px-3 py-2.5 text-right text-slate-900">{formatDrCr(l.cy, numberStyle)}</td>
                  <td className="num border-b border-slate-100 px-3 py-2.5 text-right text-slate-600">{l.py ? formatDrCr(l.py, numberStyle) : "–"}</td>
                  <td className={cn("num border-b border-slate-100 px-3 py-2.5 text-right", flag ? "font-medium text-amber-800" : "text-slate-600")}>{change === null ? "New" : `${change > 0 ? "+" : ""}${change.toFixed(1)}%`}</td>
                  <td className="border-b border-slate-100 px-3 py-2.5">{!l.mapped ? <Badge tone="warning">Unmapped</Badge> : flag ? <Badge tone="warning">Explain</Badge> : null}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="px-4 py-2.5 text-xs text-slate-500">Changes over 20% are flagged for an analytical-review explanation (SA 520). Unmapped balances block sign-off.</p>
    </Card>
  );
}
