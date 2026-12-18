import { useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Briefcase, Plus, Search } from "lucide-react";
import { Avatar, Button, Card, cn, DataTable, EmptyState, formatDate, Input, Progress, relativeDue, Select, type ColumnDef } from "@firmos/ui";
import { useClients, useEngagements } from "../data/api";
import { TODAY } from "../data/sample";
import type { Engagement, EngagementStage } from "../data/types";
import { Page, PageHeader } from "../app/PageHeader";
import { openCreate } from "../app/create";
import { StageBadge, stages } from "../app/status";
import { can, roleUser, usePrefs } from "../app/prefs";
import { useFormat } from "../app/useFormat";

export function EngagementsPage() {
  const { role, density } = usePrefs();
  const navigate = useNavigate();
  const engagements = useEngagements();
  const clients = useClients();
  const { money } = useFormat();
  const [q, setQ] = useState("");
  const [stage, setStage] = useState<EngagementStage | "all">("all");
  const [dept, setDept] = useState("all");
  const [mine, setMine] = useState(false);
  const me = roleUser[role];
  const fees = can.seeFees(role);
  const name = (id: string) => clients.data?.find((c) => c.id === id)?.name ?? "";

  const all = engagements.data ?? [];
  const rows = useMemo(() => all
    .filter((e) => (stage === "all" || e.stage === stage) && (dept === "all" || e.department === dept) && (!mine || e.partner === me || e.manager === me || e.team.includes(me)))
    .map((e) => ({ ...e, clientName: name(e.clientId) })), [all, stage, dept, mine, me, clients.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const columns = useMemo<ColumnDef<Engagement & { clientName: string }, any>[]>(() => [
    { id: "name", header: "Engagement", accessorFn: (e) => `${e.name} ${e.clientName}`, cell: ({ row }) => <div className="min-w-[200px]"><p className="font-medium text-slate-900">{row.original.name}</p><p className="text-xs text-slate-500">{row.original.clientName}</p></div> },
    { accessorKey: "department", header: "Department" },
    { accessorKey: "fy", header: "FY" },
    { accessorKey: "stage", header: "Stage", sortingFn: (a, b) => stages.indexOf(a.original.stage) - stages.indexOf(b.original.stage), cell: ({ row }) => <StageBadge stage={row.original.stage} /> },
    { id: "team", header: "Team", enableSorting: false, cell: ({ row }) => <span className="flex items-center gap-1.5"><Avatar name={row.original.manager} /><span className="text-xs text-slate-500">{row.original.manager.split(" ")[0]} +{row.original.team.length}</span></span> },
    { id: "budget", header: "Hours used", accessorFn: (e) => e.actualHours / e.budgetHours, cell: ({ row }) => { const e = row.original; const pct = (e.actualHours / e.budgetHours) * 100; return <div className="w-28"><div className={cn("num mb-1 text-xs", pct > 100 ? "font-medium text-red-700" : "text-slate-600")}>{Math.round(pct)}% · {e.actualHours}/{e.budgetHours} h</div><Progress value={pct} tone={pct > 100 ? "danger" : pct > 85 ? "warning" : "brand"} label="Hours used" /></div>; } },
    ...(fees ? [{ accessorKey: "fee", header: "Fee", meta: { align: "right" }, cell: ({ row }: { row: { original: Engagement } }) => <span title={`Billed ${money(row.original.billed)}`}>{money(row.original.fee)}</span> } as ColumnDef<Engagement & { clientName: string }, any>] : []),
    { accessorKey: "due", header: "Due", cell: ({ row }) => { const e = row.original; const late = e.stage !== "Archived" && e.due < TODAY; return <span className={late ? "font-medium text-red-700" : ""}>{formatDate(e.due)}<span className="block text-xs font-normal text-slate-500">{e.stage === "Archived" ? "Closed" : relativeDue(e.due, TODAY)}</span></span>; } },
  ], [fees, money]);

  const counts = stages.map((s) => ({ s, n: all.filter((e) => e.stage === s).length }));
  return (
    <>
      <PageHeader title="Engagements" meta={<span>Every engagement across departments, with stage, budget and deadline</span>}
        actions={fees ? <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => openCreate("engagement")}>New engagement</Button> : undefined} />
      <Page className="space-y-4">
        <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter by stage">
          {[{ s: "all" as const, n: all.length }, ...counts].map(({ s, n }) => (
            <button key={s} type="button" aria-pressed={stage === s} onClick={() => setStage(s)}
              className={cn("flex shrink-0 flex-col rounded-lg border px-3 py-2 text-left transition-colors", stage === s ? "border-brand-300 bg-brand-50" : "border-slate-200 bg-white hover:border-slate-300")}>
              <span className="text-xs text-slate-500">{s === "all" ? "All stages" : s}</span>
              <span className="num text-lg font-semibold text-slate-900">{engagements.isLoading || engagements.isError ? "–" : n}</span>
            </button>
          ))}
        </div>
        <Card>
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
            <Input icon={<Search />} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search engagement or client…" aria-label="Search engagements" className="w-full sm:w-72" />
            <Select aria-label="Department" value={dept} onChange={(e) => setDept(e.target.value)} className="w-44">
              <option value="all">All departments</option>
              {["Audit", "GST", "Direct Tax", "Books", "ROC", "MIS", "Advisory"].map((d) => <option key={d}>{d}</option>)}
            </Select>
            <label className="flex items-center gap-2 text-[13px] text-slate-700"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} className="size-4 accent-brand-700" />Only mine</label>
          </div>
          <DataTable label="Engagements" data={rows} columns={columns} getRowId={(e) => e.id}
            density={density} globalFilter={q} loading={engagements.isLoading} error={engagements.isError ? engagements.error.message : null} onRetry={() => engagements.refetch()}
            onRowClick={(e) => e.department === "Audit" ? navigate({ to: "/engagements/$engagementId", params: { engagementId: e.id } }) : navigate({ to: "/clients/$clientId", params: { clientId: e.clientId }, search: { tab: "engagements" } })}
            empty={all.length === 0 ? <EmptyState icon={<Briefcase className="size-5" />} title="No engagements yet" /> : undefined} />
        </Card>
      </Page>
    </>
  );
}
