import { useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { AlertTriangle, CalendarRange, Lock } from "lucide-react";
import { axis, Button, Card, CardHeader, Chart, ChartCard, EmptyState, ErrorState, KpiCard, Segmented, Select, sequentialBlue, seriesColours, Skeleton } from "@firmos/ui";
import { useClients, useDashboard, useEngagements, useGstReturns, useReviewNotes } from "../data/api";
import { CURRENT_FY, TODAY } from "../data/sample";
import { Page, PageHeader } from "../app/PageHeader";
import { can, setPrefs, usePrefs } from "../app/prefs";
import { useFormat } from "../app/useFormat";

type Period = "ytd" | "q";

function NeedsAttention() {
  const engagements = useEngagements();
  const clients = useClients();
  const gst = useGstReturns();
  const notes = useReviewNotes();
  const { compact } = useFormat();
  const name = (id: string) => clients.data?.find((c) => c.id === id)?.name ?? "";
  if (engagements.isLoading || clients.isLoading || gst.isLoading || notes.isLoading) return <div className="space-y-3 p-4">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-10 w-full" />)}</div>;
  if (engagements.isError || clients.isError) return <ErrorState reference={(engagements.error ?? clients.error)?.message} onRetry={() => { engagements.refetch(); clients.refetch(); }} />;
  const items = [
    ...(engagements.data ?? []).filter((e) => e.actualHours > e.budgetHours).map((e) => ({ id: e.id, tone: "danger", title: `${e.name} over budget`, body: `${name(e.clientId)} · ${e.actualHours} of ${e.budgetHours} hours (${Math.round((e.actualHours / e.budgetHours) * 100)}%)`, to: e.department === "Audit" ? `/engagements/${e.id}` : `/clients/${e.clientId}` })),
    ...(clients.data ?? []).filter((c) => c.oldestDueDays > 90).map((c) => ({ id: c.id, tone: "danger", title: `Fees overdue ${c.oldestDueDays} days`, body: `${c.name} · ${compact(c.outstanding)} outstanding`, to: `/clients/${c.id}` })),
    ...(() => { const n = (gst.data ?? []).filter((r) => r.form === "GSTR-3B" && r.status === "Data awaited").length; return n ? [{ id: "gst", tone: "warning", title: `${n} GSTR-3B returns waiting for client data`, body: "Due 20 December", to: "/gst" }] : []; })(),
    ...(() => { const n = (notes.data ?? []).filter((r) => !r.cleared && r.severity === "high").length; return n ? [{ id: "notes", tone: "warning", title: `${n} high-priority review notes open`, body: "Sharma Textiles statutory audit", to: "/engagements/e-stx-sa?tab=notes" }] : []; })(),
  ];
  if (!items.length) return <EmptyState title="Nothing needs attention" body="Budgets, collections and deadlines are all on track." />;
  return (
    <ul className="divide-y divide-slate-100">
      {items.map((i) => (
        <li key={i.id}>
          <Link to={i.to} className="flex gap-3 px-4 py-2.5 hover:bg-slate-50">
            <AlertTriangle className={i.tone === "danger" ? "mt-0.5 size-4 shrink-0 text-red-600" : "mt-0.5 size-4 shrink-0 text-amber-600"} aria-hidden />
            <span className="min-w-0"><span className="block text-[13px] font-medium text-slate-900">{i.title}</span><span className="block truncate text-xs text-slate-500">{i.body}</span></span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function DashboardPage() {
  const { role, fy } = usePrefs();
  const navigate = useNavigate();
  const dash = useDashboard();
  const engagements = useEngagements();
  const gst = useGstReturns();
  const { compact, money } = useFormat();
  const [period, setPeriod] = useState<Period>("ytd");
  const [dept, setDept] = useState("all");

  const view = useMemo(() => {
    if (!dash.data) return null;
    const d = dash.data;
    const from = period === "ytd" ? 0 : d.months.length - 3;
    const slice = <T,>(a: T[]) => a.slice(from);
    const series = d.revenueByDept.map((s, i) => ({ ...s, colour: seriesColours[i]!, values: slice(s.values) }));
    const shown = dept === "all" ? series : series.filter((s) => s.dept === dept);
    const revenue = shown.reduce((t, s) => t + s.values.reduce((a, b) => a + b, 0), 0);
    const billed = slice(d.billedVsCollected.billed), collected = slice(d.billedVsCollected.collected);
    const lastWeek = d.utilisation.values.map((r) => r[r.length - 1]!);
    return {
      months: slice(d.months), series, shown, revenue, billed, collected,
      collectedTotal: collected.reduce((a, b) => a + b, 0), billedTotal: billed.reduce((a, b) => a + b, 0),
      outstanding: d.ageing.reduce((a, b) => a + b.amount, 0),
      utilisation: Math.round(lastWeek.reduce((a, b) => a + b, 0) / lastWeek.length),
      trend: d.months.map((_, i) => d.revenueByDept.reduce((t, s) => t + s.values[i]!, 0)).slice(from),
    };
  }, [dash.data, period, dept]);

  if (!can.seeFirmDashboard(role)) {
    return <Page><Card><EmptyState icon={<Lock className="size-5" />} title="The firm dashboard is for partners" body="Revenue, collections and utilisation across the firm are visible to partners only. Your own work is on Home." action={<Button onClick={() => navigate({ to: "/" })}>Go to Home</Button>} /></Card></Page>;
  }

  const overBudget = (engagements.data ?? []).filter((e) => e.actualHours > e.budgetHours).length;
  const dueSoon = (gst.data ?? []).filter((r) => r.status !== "Filed" && r.due >= TODAY && r.due <= "2026-12-25").length;
  const header = (
    <PageHeader title="Firm dashboard" meta={<span>FY {fy} · April to November · figures in ₹</span>}
      actions={<>
        <Segmented label="Period" value={period} onChange={setPeriod} options={[{ value: "ytd", label: "Year to date" }, { value: "q", label: "Last 3 months" }]} />
        <Select aria-label="Department" value={dept} onChange={(e) => setDept(e.target.value)} className="w-48">
          <option value="all">All departments</option>
          {dash.data?.revenueByDept.map((s) => <option key={s.dept} value={s.dept}>{s.dept}</option>)}
        </Select>
      </>} />
  );

  if (fy !== CURRENT_FY) {
    return <>{header}<Page><Card><EmptyState icon={<CalendarRange className="size-5" />} title={`No sample data for FY ${fy}`} body="The prototype's sample data covers FY 2026-27. In production this view reads any year from the reporting database." action={<Button onClick={() => setPrefs({ fy: CURRENT_FY })}>Show FY 2026-27</Button>} /></Card></Page></>;
  }
  if (dash.isError) return <>{header}<Page><Card><ErrorState reference={dash.error.message} onRetry={() => dash.refetch()} /></Card></Page></>;

  const loading = dash.isLoading || !view;
  const fmtAxis = (v: number) => compact(v).replace("₹", "");
  return (
    <>
      {header}
      <Page className="space-y-4">
        <div className="grid grid-cols-2 gap-3 @3xl:grid-cols-3 @7xl:grid-cols-6">
          <KpiCard loading={loading} label={dept === "all" ? "Revenue" : `Revenue · ${dept}`} value={view ? compact(view.revenue) : ""} delta={period === "ytd" ? 14.2 : 6.8} deltaLabel="vs last year" trend={view?.trend} />
          <KpiCard loading={loading} label="Collected" value={view ? compact(view.collectedTotal) : ""} footnote={view ? `${Math.round((view.collectedTotal / view.billedTotal) * 100)}% of billed` : undefined} />
          <KpiCard loading={loading} label="Receivables" value={view ? compact(view.outstanding) : ""} delta={-4.1} goodWhen="down" deltaLabel="vs last month" onClick={() => navigate({ to: "/clients" })} />
          <KpiCard loading={loading} label="Utilisation, last week" value={view ? `${view.utilisation}%` : ""} footnote="Target 80–90%" />
          <KpiCard loading={engagements.isLoading} label="Engagements over budget" value={overBudget} footnote="Hours above budget" onClick={() => navigate({ to: "/work" })} />
          <KpiCard loading={gst.isLoading} label="Returns due in 7 days" value={dueSoon} footnote="Not yet filed" onClick={() => navigate({ to: "/gst" })} />
        </div>

        <div className="grid gap-4 @5xl:grid-cols-3">
          <div className="@5xl:col-span-2">
            {loading ? <Card className="h-[340px] p-4"><Skeleton className="h-full w-full" /></Card> : (
              <ChartCard title="Revenue by department" description="Fees recognised each month"
                legend={view.shown.map((s) => ({ label: s.dept, colour: s.colour }))}
                table={{ columns: ["Month", ...view.shown.map((s) => s.dept)], rows: view.months.map((m, i) => [m, ...view.shown.map((s) => money(s.values[i]!))]) }}
                chart={<Chart label="Stacked bars of monthly revenue by department" height={280} option={{
                  grid: { left: 8, right: 8, top: 16, bottom: 8, containLabel: true },
                  tooltip: { trigger: "axis", axisPointer: { type: "shadow" }, valueFormatter: (v: number) => money(v) },
                  xAxis: axis.category(view.months), yAxis: axis.value(fmtAxis),
                  series: view.shown.map((s, i) => ({ name: s.dept, type: "bar", stack: "rev", data: s.values, barMaxWidth: 36, itemStyle: { color: s.colour, borderColor: "#fff", borderWidth: 1, borderRadius: i === view.shown.length - 1 ? [4, 4, 0, 0] : 0 } })),
                }} />} />
            )}
          </div>
          <Card className="flex flex-col">
            <CardHeader title="Needs attention" description="Click through to act" />
            <NeedsAttention />
          </Card>
        </div>

        <div className="grid gap-4 @5xl:grid-cols-2">
          {loading ? <Card className="h-[320px] p-4"><Skeleton className="h-full w-full" /></Card> : (
            <ChartCard title="Billed and collected" description="Invoices raised and receipts, by month"
              legend={[{ label: "Billed", colour: seriesColours[0]! }, { label: "Collected", colour: seriesColours[1]! }]}
              table={{ columns: ["Month", "Billed", "Collected"], rows: view.months.map((m, i) => [m, money(view.billed[i]!), money(view.collected[i]!)]) }}
              chart={<Chart label="Lines of billed and collected amounts by month" height={240} option={{
                grid: { left: 8, right: 16, top: 16, bottom: 8, containLabel: true },
                tooltip: { trigger: "axis", valueFormatter: (v: number) => money(v) },
                xAxis: { ...axis.category(view.months), boundaryGap: false }, yAxis: axis.value(fmtAxis),
                series: [
                  { name: "Billed", type: "line", data: view.billed, symbolSize: 8, lineStyle: { width: 2, color: seriesColours[0] }, itemStyle: { color: seriesColours[0], borderColor: "#fff", borderWidth: 2 } },
                  { name: "Collected", type: "line", data: view.collected, symbolSize: 8, lineStyle: { width: 2, color: seriesColours[1] }, itemStyle: { color: seriesColours[1], borderColor: "#fff", borderWidth: 2 } },
                ],
              }} />} />
          )}
          {loading ? <Card className="h-[320px] p-4"><Skeleton className="h-full w-full" /></Card> : (
            <ChartCard title="Receivables ageing" description={`${compact(view.outstanding)} outstanding across clients`}
              table={{ columns: ["Age", "Amount"], rows: dash.data!.ageing.map((a) => [a.bucket, money(a.amount)]) }}
              chart={<Chart label="Bars of receivables by age bucket" height={240} option={{
                grid: { left: 8, right: 56, top: 8, bottom: 8, containLabel: true },
                tooltip: { trigger: "item", valueFormatter: (v: number) => money(v) },
                xAxis: { ...axis.value(fmtAxis), splitNumber: 3 }, yAxis: { ...axis.category(dash.data!.ageing.map((a) => a.bucket)), inverse: true },
                series: [{ name: "Receivables", type: "bar", data: dash.data!.ageing.map((a) => a.amount), barMaxWidth: 22, itemStyle: { color: seriesColours[0], borderRadius: [0, 4, 4, 0] }, label: { show: true, position: "right", color: "#334155", formatter: (p: { value: number }) => compact(p.value) } }],
              }} />} />
          )}
        </div>

        {loading ? <Card className="h-[320px] p-4"><Skeleton className="h-full w-full" /></Card> : (
          <ChartCard title="Team utilisation" description="Chargeable hours as a share of capacity, last 12 weeks. Above 100% means overtime."
            table={{ columns: ["Team", ...dash.data!.utilisation.weeks], rows: dash.data!.utilisation.teams.map((t, r) => [t, ...dash.data!.utilisation.values[r]!.map((v) => `${v}%`)]) }}
            chart={<Chart label="Heatmap of weekly utilisation by team" height={260} option={{
              grid: { left: 8, right: 8, top: 8, bottom: 48, containLabel: true },
              tooltip: { trigger: "item", formatter: (p: { value: [number, number, number] }) => `${dash.data!.utilisation.teams[p.value[1]]} · ${dash.data!.utilisation.weeks[p.value[0]]}<br/><b>${p.value[2]}%</b> utilised` },
              xAxis: { ...axis.category(dash.data!.utilisation.weeks), splitArea: { show: false } },
              yAxis: { ...axis.category(dash.data!.utilisation.teams), inverse: true },
              visualMap: { min: 60, max: 105, calculable: false, orient: "horizontal", left: "center", bottom: 0, itemWidth: 12, itemHeight: 160, text: ["105%", "60%"], textStyle: { color: "#64748b" }, inRange: { color: sequentialBlue } },
              series: [{ type: "heatmap", data: dash.data!.utilisation.values.flatMap((row, r) => row.map((v, c) => [c, r, v])), itemStyle: { borderColor: "#fff", borderWidth: 2, borderRadius: 3 },
                label: { show: true, fontSize: 11, fontWeight: 600, color: "#fff", formatter: (p: { value: [number, number, number] }) => (p.value[2] >= 100 ? `${p.value[2]}` : "") } }],
            }} />} />
        )}
      </Page>
    </>
  );
}
