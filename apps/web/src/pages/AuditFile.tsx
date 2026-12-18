import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { Check, ClipboardList, Lock, Sparkles } from "lucide-react";
import { Avatar, Badge, Button, Card, CardHeader, cn, EmptyState, ErrorState, formatDate, Progress, relativeDue, Skeleton, SkeletonRows, TabList, TabPanel, TabsRoot } from "@firmos/ui";
import { useActivity, useClient, useEngagement, useReviewNotes, useWorkingPapers } from "../data/api";
import { TODAY } from "../data/sample";
import type { Engagement } from "../data/types";
import { Fact, Page, PageHeader } from "../app/PageHeader";
import { stages } from "../app/status";
import { can, setPrefs, usePrefs } from "../app/prefs";
import { useFormat } from "../app/useFormat";
import { WorkingPapers } from "./audit/WorkingPapers";
import { ReviewNotes } from "./audit/ReviewNotes";
import { LeadSchedule } from "./audit/LeadSchedule";
import { SignOff, useGates } from "./audit/SignOff";

/** Only one engagement carries a full audit file in the sample data. */
const SAMPLE_FILE = "e-stx-sa";

function Stepper({ stage }: { stage: Engagement["stage"] }) {
  const current = stages.indexOf(stage);
  return (
    <ol className="flex items-center gap-1 overflow-x-auto pb-3" aria-label="Engagement stage">
      {stages.map((s, i) => (
        <li key={s} className="flex shrink-0 items-center gap-1" aria-current={i === current ? "step" : undefined}>
          {i > 0 && <span className={cn("h-px w-4 sm:w-8", i <= current ? "bg-brand-500" : "bg-slate-200")} aria-hidden />}
          <span className={cn("flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium",
            i < current ? "text-brand-800" : i === current ? "bg-brand-700 text-white" : "text-slate-400")}>
            {i < current && <Check className="size-3" aria-hidden />}{s}
          </span>
        </li>
      ))}
    </ol>
  );
}

function Overview({ e, onGoTo }: { e: Engagement; onGoTo: (t: string) => void }) {
  const wps = useWorkingPapers();
  const notes = useReviewNotes();
  const activity = useActivity({ engagementId: e.id });
  const { gates } = useGates();
  const { money } = useFormat();
  const { role } = usePrefs();
  const areas = [...new Set(wps.data?.map((w) => w.area) ?? [])];
  const pct = (e.actualHours / e.budgetHours) * 100;
  return (
    <div className="grid gap-4 @5xl:grid-cols-3">
      <Card className="@5xl:col-span-2">
        <CardHeader title="Progress by area" description="Working papers reviewed out of total" actions={<Button size="sm" onClick={() => onGoTo("papers")}>Open working papers</Button>} />
        {wps.isLoading ? <SkeletonRows rows={5} cols={2} /> : wps.isError ? <ErrorState reference={wps.error.message} onRetry={() => wps.refetch()} /> : (
          <ul className="divide-y divide-slate-100">
            {areas.map((a) => {
              const list = wps.data!.filter((w) => w.area === a);
              const done = list.filter((w) => w.status === "Reviewed").length;
              return (
                <li key={a} className="flex items-center gap-4 px-4 py-2.5">
                  <span className="w-32 shrink-0 text-[13px] font-medium text-slate-800">{a}</span>
                  <Progress value={(done / list.length) * 100} tone={done === list.length ? "success" : "brand"} label={`${a} reviewed`} className="flex-1" />
                  <span className="num w-12 shrink-0 text-right text-xs text-slate-600">{done}/{list.length}</span>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      <div className="space-y-4">
        <Card className="p-4">
          <h3 className="text-sm font-semibold text-slate-900">Budget</h3>
          <p className="num mt-2 text-2xl font-semibold text-slate-900">{e.actualHours}<span className="text-sm font-normal text-slate-500"> / {e.budgetHours} hours</span></p>
          <Progress value={pct} tone={pct > 100 ? "danger" : pct > 85 ? "warning" : "brand"} className="mt-2" label="Budget used" />
          {can.seeFees(role) && <p className="mt-2 text-xs text-slate-500">Fee {money(e.fee)} · billed {money(e.billed)}</p>}
          <div className="mt-3 flex items-center gap-2"><span className="text-xs text-slate-500">Team</span>{[e.manager, ...e.team].map((n) => <Avatar key={n} name={n} />)}</div>
        </Card>
        <Card className="p-4">
          <h3 className="text-sm font-semibold text-slate-900">Sign-off readiness</h3>
          {!gates ? <Skeleton className="mt-3 h-12 w-full" /> : (
            <>
              <p className="mt-1 text-[13px] text-slate-600">{gates.filter((g) => g.ok).length} of {gates.length} checks passed · {notes.data?.filter((n) => !n.cleared).length ?? 0} open notes</p>
              <Button size="sm" className="mt-3" onClick={() => onGoTo("signoff")}>View checks</Button>
            </>
          )}
        </Card>
      </div>
      <Card className="@5xl:col-span-3">
        <CardHeader title="Engagement activity" />
        {activity.isLoading ? <SkeletonRows rows={3} cols={2} /> : activity.isError ? <ErrorState reference={activity.error.message} onRetry={() => activity.refetch()} /> : activity.data!.length === 0 ? <EmptyState title="No activity yet" /> : (
          <ol className="divide-y divide-slate-100">
            {activity.data!.slice(0, 8).map((a) => (
              <li key={a.id} className="flex gap-3 px-4 py-2 text-[13px] text-slate-700">
                <span className="w-28 shrink-0 text-xs text-slate-400">{formatDate(a.at.slice(0, 10), { year: false })}, {a.at.slice(11)}</span>
                <span><span className="font-medium text-slate-900">{a.who}</span> {a.text}</span>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  );
}

export function AuditFilePage() {
  const { engagementId = "" } = useParams({ strict: false }) as { engagementId?: string };
  const { tab = "overview" } = useSearch({ strict: false }) as { tab?: string };
  const navigate = useNavigate();
  const { role } = usePrefs();
  const eng = useEngagement(engagementId);
  const client = useClient(eng.data?.clientId ?? "");
  const notes = useReviewNotes();
  const wps = useWorkingPapers();

  if (!can.clientData(role)) return <Page><Card><EmptyState icon={<Lock className="size-5" />} title="You don't have access to audit files" body="Super administrators have no default access to client files." /></Card></Page>;
  if (eng.isError) return <Page><Card>{eng.error.message === "NOT-FOUND" ? <EmptyState title="Engagement not found" action={<Link to="/work"><Button>All engagements</Button></Link>} /> : <ErrorState reference={eng.error.message} onRetry={() => eng.refetch()} />}</Card></Page>;
  if (eng.isLoading || !eng.data) return <div className="border-b border-slate-200 bg-white px-6 py-4"><Skeleton className="h-3 w-40" /><Skeleton className="mt-3 h-6 w-80" /><Skeleton className="mt-3 h-3 w-96" /></div>;

  const e = eng.data;
  const locked = e.stage === "Archived";
  const hasFile = e.id === SAMPLE_FILE;
  const setTab = (t: string) => navigate({ to: "/engagements/$engagementId", params: { engagementId }, search: { tab: t }, replace: true });
  const tabs = [
    { value: "overview", label: "Overview" },
    { value: "papers", label: "Working papers", count: hasFile ? wps.data?.length : undefined },
    { value: "notes", label: "Review notes", count: hasFile ? notes.data?.filter((n) => !n.cleared).length : undefined },
    { value: "lead", label: "Lead schedule" },
    { value: "signoff", label: "Sign-off" },
  ];
  const current = tabs.some((t) => t.value === tab) ? tab : "overview";

  return (
    <TabsRoot value={current} onValueChange={setTab}>
      <PageHeader
        crumbs={[{ label: "Engagements", to: "/work" }, ...(client.data ? [{ label: client.data.name, to: "/clients/$clientId", params: { clientId: client.data.id } }] : []), { label: e.name }]}
        title={<span className="flex flex-wrap items-center gap-2">{e.name} · FY {e.fy}{locked && <Badge tone="success"><Lock className="size-3" />Signed</Badge>}</span>}
        meta={<><Fact label="Client">{client.data?.name ?? "…"}</Fact><Fact label="Partner">{e.partner}</Fact><Fact label="Manager">{e.manager}</Fact>
          <Fact label="Due">{formatDate(e.due)} <span className={cn("font-normal", e.due < TODAY && !locked ? "text-red-700" : "text-slate-500")}>({locked ? "closed" : relativeDue(e.due, TODAY)})</span></Fact></>}
        actions={<>
          <Button icon={<Sparkles className="size-4" />} onClick={() => setPrefs({ assistantOpen: true })}>Ask AI</Button>
          <Button variant="primary" icon={<ClipboardList className="size-4" />} onClick={() => setTab("signoff")}>{locked ? "View sign-off" : "Sign-off checks"}</Button>
        </>}>
        <Stepper stage={e.stage} />
        {hasFile ? <TabList tabs={tabs} className="border-b-0" /> : <div className="h-2" />}
      </PageHeader>
      <Page>
        {!hasFile ? (
          <Card><EmptyState icon={<ClipboardList className="size-5" />} title="This engagement's file is not in the sample data"
            body="The prototype carries one complete audit file, for Sharma Textiles. Every audit engagement gets the same workspace in production."
            action={<Link to="/engagements/$engagementId" params={{ engagementId: SAMPLE_FILE }}><Button>Open the Sharma Textiles file</Button></Link>} /></Card>
        ) : (
          <>
            <TabPanel value="overview" className="pt-0"><Overview e={e} onGoTo={setTab} /></TabPanel>
            <TabPanel value="papers" className="pt-0"><WorkingPapers locked={locked} /></TabPanel>
            <TabPanel value="notes" className="pt-0"><ReviewNotes locked={locked} /></TabPanel>
            <TabPanel value="lead" className="pt-0"><LeadSchedule locked={locked} /></TabPanel>
            <TabPanel value="signoff" className="pt-0"><SignOff engagement={e} onGoTo={setTab} /></TabPanel>
          </>
        )}
      </Page>
    </TabsRoot>
  );
}
