import { useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { CalendarClock, CheckCircle2, Clock, FolderInput, ListPlus, Lock, PlugZap, Palette } from "lucide-react";
import { Badge, Button, Card, CardHeader, cn, EmptyState, ErrorState, formatDate, relativeDue, Segmented, Skeleton, SkeletonRows, toast } from "@firmos/ui";
import { useActivity, useApprovals, useClients, useEngagements, useGstReturns, useTasks, useTimesheet, useToggleTask } from "../data/api";
import { TODAY } from "../data/sample";
import { Page } from "../app/PageHeader";
import { openCreate } from "../app/create";
import { can, roleLabels, roleUser, usePrefs } from "../app/prefs";
import type { Task } from "../data/types";

function Stat({ label, value, loading, onClick }: { label: string; value: string | number; loading?: boolean; onClick?: () => void }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag onClick={onClick} className={cn("min-w-0 flex-1 px-4 py-3 text-left", onClick && "hover:bg-slate-50")}>
      <p className="text-xs font-medium text-slate-500">{label}</p>
      {loading ? <Skeleton className="mt-1.5 h-6 w-12" /> : <p className="num mt-0.5 text-xl font-semibold text-slate-900">{value}</p>}
    </Tag>
  );
}

function MyTasks({ me }: { me: string }) {
  const tasks = useTasks();
  const clients = useClients();
  const toggle = useToggleTask();
  const [view, setView] = useState<"open" | "done">("open");
  const navigate = useNavigate();
  const mine = useMemo(() => (tasks.data ?? []).filter((t) => t.assignee === me && t.done === (view === "done")).sort((a, b) => a.due.localeCompare(b.due)), [tasks.data, me, view]);
  const clientName = (id: string) => clients.data?.find((c) => c.id === id)?.name ?? "";

  const complete = (t: Task, done: boolean) => toggle.mutate({ id: t.id, done }, {
    onSuccess: () => done && toast.success(`Completed: ${t.title}`, { action: { label: "Undo", onClick: () => toggle.mutate({ id: t.id, done: false }) } }),
    onError: (e) => toast.error(`Not saved. Reference ${e.message}`),
  });

  return (
    <Card>
      <CardHeader title="My tasks" description="Assigned to you, earliest due first"
        actions={<><Segmented size="sm" label="Task view" value={view} onChange={setView} options={[{ value: "open", label: "Open" }, { value: "done", label: "Done" }]} /><Button size="sm" icon={<ListPlus className="size-3.5" />} onClick={() => openCreate("task")}>Add</Button></>} />
      {tasks.isError ? <ErrorState reference={tasks.error.message} onRetry={() => tasks.refetch()} />
        : tasks.isLoading ? <SkeletonRows rows={5} cols={3} />
        : mine.length === 0 ? <EmptyState icon={<CheckCircle2 className="size-5" />} title={view === "open" ? "Nothing open" : "Nothing completed yet"} body={view === "open" ? "Tasks assigned to you will appear here." : "Tasks you complete will appear here."} action={view === "open" ? <Button onClick={() => openCreate("task")}>Add a task</Button> : undefined} />
        : (
          <ul className="divide-y divide-slate-100">
            {mine.map((t) => {
              const overdue = !t.done && t.due < TODAY;
              const today = t.due === TODAY;
              return (
                <li key={t.id} className="group flex items-start gap-3 px-4 py-2.5 hover:bg-slate-50">
                  <input type="checkbox" checked={toggle.isPending && toggle.variables?.id === t.id ? toggle.variables.done : t.done} disabled={toggle.isPending && toggle.variables?.id === t.id} onChange={(e) => complete(t, e.target.checked)} aria-label={`Mark "${t.title}" ${t.done ? "not done" : "done"}`} className="mt-0.5 size-4 cursor-pointer accent-brand-700" />
                  <div className="min-w-0 flex-1">
                    <p className={cn("text-[13px] font-medium text-slate-900", t.done && "text-slate-500 line-through")}>{t.title}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                      <button type="button" className="hover:text-slate-900 hover:underline" onClick={() => navigate({ to: "/clients/$clientId", params: { clientId: t.clientId } })}>{clientName(t.clientId)}</button>
                      <span aria-hidden>·</span><span>{t.department}</span>
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className={cn("text-xs font-medium", overdue ? "text-red-700" : today ? "text-amber-700" : "text-slate-500")}>{t.done ? formatDate(t.due, { year: false }) : relativeDue(t.due, TODAY)}</span>
                    {t.priority === "high" && !t.done && <Badge tone="danger">High</Badge>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
    </Card>
  );
}

function Deadlines() {
  const gst = useGstReturns();
  const engagements = useEngagements();
  const clients = useClients();
  const name = (id: string) => clients.data?.find((c) => c.id === id)?.name ?? "";
  const loading = gst.isLoading || engagements.isLoading;
  const pending = new Map<string, { form: string; due: string; count: number }>();
  (gst.data ?? []).filter((r) => r.status !== "Filed").forEach((r) => {
    const k = `${r.form}-${r.due}`;
    const g = pending.get(k) ?? { form: r.form, due: r.due, count: 0 };
    pending.set(k, { ...g, count: g.count + 1 });
  });
  const items = [
    ...[...pending].map(([key, g]) => ({ key, title: `${g.form} · November`, due: g.due, detail: `${g.count} client${g.count > 1 ? "s" : ""} not filed`, to: "/gst" })),
    ...(engagements.data ?? []).filter((e) => e.stage !== "Archived" && e.due <= "2027-01-15").map((e) => ({ key: e.id, title: `${e.name} · ${name(e.clientId)}`, due: e.due, detail: e.stage, to: e.department === "Audit" ? `/engagements/${e.id}` : `/clients/${e.clientId}` })),
  ].sort((a, b) => a.due.localeCompare(b.due)).slice(0, 7);
  return (
    <Card>
      <CardHeader title="Deadlines" description="Statutory due dates and engagement deadlines, next four weeks" />
      {gst.isError || engagements.isError ? <ErrorState reference={(gst.error ?? engagements.error)?.message} onRetry={() => { gst.refetch(); engagements.refetch(); }} />
        : loading ? <SkeletonRows rows={5} cols={2} />
        : items.length === 0 ? <EmptyState icon={<CalendarClock className="size-5" />} title="No deadlines in the next four weeks" />
        : (
          <ul className="divide-y divide-slate-100">
            {items.map((d) => {
              const overdue = d.due < TODAY;
              return (
                <li key={d.key}>
                  <Link to={d.to} className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50">
                    <div className={cn("flex w-11 shrink-0 flex-col items-center rounded-md border py-1", overdue ? "border-red-200 bg-red-50 text-red-800" : "border-slate-200 text-slate-700")}>
                      <span className="text-[10px] font-semibold uppercase">{formatDate(d.due, { year: false }).split(" ")[1]}</span>
                      <span className="num text-sm leading-4 font-semibold">{formatDate(d.due).split(" ")[0]}</span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium text-slate-900">{d.title}</p>
                      <p className="text-xs text-slate-500">{d.detail}</p>
                    </div>
                    <span className={cn("shrink-0 text-xs", overdue ? "font-medium text-red-700" : "text-slate-500")}>{relativeDue(d.due, TODAY)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
    </Card>
  );
}

function RecentActivity() {
  const activity = useActivity();
  const clients = useClients();
  const name = (id?: string) => clients.data?.find((c) => c.id === id)?.name;
  return (
    <Card>
      <CardHeader title="Recent activity" description="Across clients you can access" />
      {activity.isError ? <ErrorState reference={activity.error.message} onRetry={() => activity.refetch()} />
        : activity.isLoading ? <SkeletonRows rows={4} cols={2} />
        : (
          <ol className="space-y-3 px-4 py-3">
            {activity.data!.slice(0, 6).map((a) => (
              <li key={a.id} className="text-[13px] text-slate-700">
                <span className="font-medium text-slate-900">{a.who}</span> {a.text}
                <span className="block text-xs text-slate-400">{formatDate(a.at.slice(0, 10), { year: false })}, {a.at.slice(11)}{name(a.clientId) && <> · {name(a.clientId)}</>}</span>
              </li>
            ))}
          </ol>
        )}
    </Card>
  );
}

function AdminHome() {
  return (
    <Page>
      <h1 className="text-xl font-semibold tracking-tight text-slate-900">Good morning</h1>
      <p className="mt-1 text-[13px] text-slate-600">You are viewing the prototype as a Super Administrator.</p>
      <Card className="mt-5">
        <EmptyState icon={<Lock className="size-5" />} title="No client data in this role"
          body="Administrators run the platform (users, integrations, settings) but cannot open client files unless a partner grants time-limited access, which is logged."
          action={<div className="flex gap-2"><Link to="/integrations"><Button icon={<PlugZap className="size-4" />}>Integration Hub</Button></Link><Link to="/design-system"><Button icon={<Palette className="size-4" />}>Design system</Button></Link></div>} />
      </Card>
    </Page>
  );
}

export function HomePage() {
  const { role } = usePrefs();
  const navigate = useNavigate();
  const me = roleUser[role];
  const tasks = useTasks();
  const approvals = useApprovals();
  const timesheet = useTimesheet();
  if (!can.clientData(role)) return <AdminHome />;

  const open = (tasks.data ?? []).filter((t) => t.assignee === me && !t.done);
  const dueWeek = open.filter((t) => t.due <= "2026-12-24").length;
  const overdue = open.filter((t) => t.due < TODAY).length;
  const hoursToday = (timesheet.data ?? []).reduce((s, t) => s + t.hours, 0);

  return (
    <Page>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[13px] text-slate-500">Friday, 18 December 2026</p>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">Good morning, {me.split(" ")[0]}</h1>
        </div>
        <div className="flex gap-2">
          <Button icon={<Clock className="size-4" />} onClick={() => openCreate("time")}>Log time</Button>
          <Button icon={<FolderInput className="size-4" />} onClick={() => openCreate("request")}>Request documents</Button>
        </div>
      </div>

      <Card className="mt-4 flex flex-wrap divide-x divide-slate-100">
        <Stat label="Open tasks" value={open.length} loading={tasks.isLoading} />
        <Stat label="Due this week" value={dueWeek} loading={tasks.isLoading} />
        <Stat label="Overdue" value={overdue} loading={tasks.isLoading} />
        {can.approve(role) && <Stat label="Waiting for your approval" value={approvals.data?.length ?? 0} loading={approvals.isLoading} onClick={() => navigate({ to: "/approvals" })} />}
        <Stat label="Logged today" value={`${hoursToday} h`} loading={timesheet.isLoading} />
      </Card>

      <div className="mt-4 grid gap-4 @5xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <MyTasks me={me} />
        <div className="space-y-4">
          <Deadlines />
          <RecentActivity />
        </div>
      </div>
      <p className="mt-6 text-xs text-slate-400">Signed in as {me} · {roleLabels[role]}. Switch roles from the profile menu to see what each role can do.</p>
    </Page>
  );
}
