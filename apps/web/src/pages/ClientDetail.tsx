import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { Clock, FileText, FolderInput, ListPlus, Lock, Mail, Phone, Sparkles } from "lucide-react";
import { Badge, Button, Card, CardHeader, Code, DataTable, EmptyState, ErrorState, formatDate, Progress, relativeDue, Skeleton, SkeletonRows, TabList, TabPanel, TabsRoot, type ColumnDef } from "@firmos/ui";
import { useActivity, useClient, useDocuments, useEngagements, useGstReturns, useInvoices } from "../data/api";
import { TODAY } from "../data/sample";
import type { Engagement, GstReturn, Invoice } from "../data/types";
import { Fact, Page, PageHeader } from "../app/PageHeader";
import { openCreate } from "../app/create";
import { AiPolicyBadge, HealthBadge, ReturnBadge, StageBadge } from "../app/status";
import { can, setPrefs, usePrefs } from "../app/prefs";
import { useFormat } from "../app/useFormat";
import { TallyDataTab } from "./client/TallyDataTab";
import { ZohoClientTab } from "./client/ZohoClientTab";

function Activity({ clientId }: { clientId: string }) {
  const activity = useActivity({ clientId });
  return (
    <Card>
      <CardHeader title="Activity" description="Everything that happened on this client, newest first" />
      {activity.isError ? <ErrorState reference={activity.error.message} onRetry={() => activity.refetch()} />
        : activity.isLoading ? <SkeletonRows rows={4} cols={2} />
        : activity.data!.length === 0 ? <EmptyState title="No activity yet" />
        : (
          <ol className="relative space-y-4 px-4 py-4 before:absolute before:top-5 before:bottom-5 before:left-[23px] before:w-px before:bg-slate-200">
            {activity.data!.slice(0, 10).map((a) => (
              <li key={a.id} className="relative pl-6 text-[13px] text-slate-700">
                <span className="absolute top-1.5 left-[3px] size-2 rounded-full bg-slate-300 ring-4 ring-white" aria-hidden />
                <span className="font-medium text-slate-900">{a.who}</span> {a.text}
                <span className="block text-xs text-slate-400">{formatDate(a.at.slice(0, 10))}, {a.at.slice(11)}</span>
              </li>
            ))}
          </ol>
        )}
    </Card>
  );
}

function EngagementsTab({ clientId }: { clientId: string }) {
  const engagements = useEngagements(clientId);
  const { role } = usePrefs();
  const navigate = useNavigate();
  const { money } = useFormat();
  const columns: ColumnDef<Engagement, any>[] = [
    { accessorKey: "name", header: "Engagement", cell: ({ row }) => <span className="font-medium text-slate-900">{row.original.name}</span> },
    { accessorKey: "fy", header: "FY" },
    { accessorKey: "stage", header: "Stage", cell: ({ row }) => <StageBadge stage={row.original.stage} /> },
    { accessorKey: "partner", header: "Partner" },
    { id: "hours", header: "Hours used", accessorFn: (e) => e.actualHours / e.budgetHours, cell: ({ row }) => { const e = row.original; const pct = (e.actualHours / e.budgetHours) * 100; return <div className="w-32"><div className="num mb-1 text-xs text-slate-600">{e.actualHours} / {e.budgetHours} h</div><Progress value={pct} tone={pct > 100 ? "danger" : pct > 85 ? "warning" : "brand"} label="Hours used" /></div>; } },
    ...(can.seeFees(role) ? [{ accessorKey: "fee", header: "Fee", meta: { align: "right" }, cell: ({ getValue }: { getValue: () => number }) => money(getValue()) } as ColumnDef<Engagement, any>] : []),
    { accessorKey: "due", header: "Due", cell: ({ getValue }) => formatDate(getValue<string>()) },
  ];
  return (
    <Card>
      <DataTable label="Engagements" data={engagements.data} columns={columns} getRowId={(e) => e.id} loading={engagements.isLoading} error={engagements.isError ? engagements.error.message : null} onRetry={() => engagements.refetch()}
        onRowClick={(e) => e.department === "Audit" && navigate({ to: "/engagements/$engagementId", params: { engagementId: e.id } })}
        rowClassName={(e) => (e.department === "Audit" ? undefined : "cursor-default")}
        empty={<EmptyState title="No engagements" body="Create an engagement to start work for this client." action={can.seeFees(role) ? <Button onClick={() => openCreate("engagement", clientId)}>New engagement</Button> : undefined} />} />
      <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">Audit engagements open their audit file. Other departments' workspaces are planned (see the sidebar).</p>
    </Card>
  );
}

function ComplianceTab({ clientId }: { clientId: string }) {
  const gst = useGstReturns();
  const rows = gst.data?.filter((r) => r.clientId === clientId);
  const columns: ColumnDef<GstReturn, any>[] = [
    { accessorKey: "form", header: "Return", cell: ({ row }) => <span className="font-medium text-slate-900">{row.original.form}</span> },
    { accessorKey: "period", header: "Period", cell: () => "November 2026" },
    { accessorKey: "gstin", header: "GSTIN", cell: ({ getValue }) => <Code>{getValue<string>()}</Code> },
    { accessorKey: "due", header: "Due", cell: ({ row }) => <span>{formatDate(row.original.due)} <span className="text-xs text-slate-500">· {row.original.status === "Filed" ? "filed" : relativeDue(row.original.due, TODAY)}</span></span> },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <ReturnBadge status={row.original.status} /> },
    { accessorKey: "arn", header: "ARN", cell: ({ getValue }) => getValue<string>() ? <Code>{getValue<string>()}</Code> : <span className="text-slate-400">–</span> },
  ];
  return (
    <Card>
      <DataTable label="Compliance" data={rows} columns={columns} getRowId={(r) => r.id} loading={gst.isLoading} error={gst.isError ? gst.error.message : null} onRetry={() => gst.refetch()}
        empty={<EmptyState title="No GST returns tracked" body="This client is not on GST compliance with the firm. Income-tax, TDS and ROC trackers arrive with their modules." />} />
    </Card>
  );
}

function DocumentsTab({ clientId }: { clientId: string }) {
  const docs = useDocuments();
  const list = clientId === "sharma-textiles-pvt-ltd" ? docs.data : [];
  return (
    <Card>
      <CardHeader title="Documents" description="Latest files across this client's folders" actions={<Button size="sm" icon={<FolderInput className="size-3.5" />} onClick={() => openCreate("request", clientId)}>Request documents</Button>} />
      {docs.isError ? <ErrorState reference={docs.error.message} onRetry={() => docs.refetch()} />
        : docs.isLoading ? <SkeletonRows rows={4} cols={3} />
        : !list?.length ? <EmptyState icon={<FileText className="size-5" />} title="No documents in the sample data for this client" body="The prototype has documents for Sharma Textiles only. Request documents to see how the portal flow starts." />
        : (
          <ul className="divide-y divide-slate-100">
            {list.map((d) => (
              <li key={d.id} className="flex items-center gap-3 px-4 py-2.5">
                <FileText className="size-4 shrink-0 text-slate-400" aria-hidden />
                <div className="min-w-0 flex-1"><p className="truncate text-[13px] font-medium text-slate-900">{d.name}</p><p className="truncate text-xs text-slate-500">{d.folder}</p></div>
                <span className="hidden text-xs text-slate-500 sm:block">v{d.version} · {d.size}</span>
                <span className="hidden w-40 text-right text-xs text-slate-500 md:block">{d.by}, {formatDate(d.at, { year: false })}</span>
              </li>
            ))}
          </ul>
        )}
    </Card>
  );
}

function BillingTab({ clientId }: { clientId: string }) {
  const invoices = useInvoices(clientId);
  const { money } = useFormat();
  const columns: ColumnDef<Invoice, any>[] = [
    { accessorKey: "number", header: "Invoice", cell: ({ getValue }) => <Code>{getValue<string>()}</Code> },
    { accessorKey: "date", header: "Date", cell: ({ getValue }) => formatDate(getValue<string>()) },
    { accessorKey: "amount", header: "Amount", meta: { align: "right" }, cell: ({ getValue }) => money(getValue<number>()), footer: ({ table }) => money(table.getRowModel().rows.reduce((s, r) => s + r.original.amount, 0)) },
    { id: "balance", header: "Balance", meta: { align: "right" }, accessorFn: (i) => i.amount - i.paid, cell: ({ getValue }) => getValue<number>() ? money(getValue<number>()) : <Badge tone="success">Paid</Badge>, footer: ({ table }) => money(table.getRowModel().rows.reduce((s, r) => s + r.original.amount - r.original.paid, 0)) },
    { accessorKey: "due", header: "Due", cell: ({ row }) => { const i = row.original; const late = i.paid < i.amount && i.due < TODAY; return <span className={late ? "font-medium text-red-700" : ""}>{formatDate(i.due)}{late && ` · ${relativeDue(i.due, TODAY)}`}</span>; } },
  ];
  return (
    <Card>
      <DataTable label="Invoices" data={invoices.data} columns={columns} getRowId={(i) => i.id} showFooter loading={invoices.isLoading} error={invoices.isError ? invoices.error.message : null} onRetry={() => invoices.refetch()}
        empty={<EmptyState title="No invoices in the sample data for this client" body="The prototype has invoices for Sharma Textiles only." />} />
    </Card>
  );
}

export function ClientDetailPage() {
  const { clientId = "" } = useParams({ strict: false }) as { clientId?: string };
  const { tab = "overview" } = useSearch({ strict: false }) as { tab?: string };
  const navigate = useNavigate();
  const { role } = usePrefs();
  const client = useClient(clientId);
  const engagements = useEngagements(clientId);
  const { money } = useFormat();
  const fees = can.seeFees(role);

  if (!can.clientData(role)) return <Page><Card><EmptyState icon={<Lock className="size-5" />} title="You don't have access to this client" body="Super administrators have no default access to client files." /></Card></Page>;
  if (client.isError) {
    return <Page><Card>{client.error.message === "NOT-FOUND"
      ? <EmptyState title="Client not found" body="It may have been merged or you may not have access to it." action={<Link to="/clients"><Button>Back to clients</Button></Link>} />
      : <ErrorState reference={client.error.message} onRetry={() => client.refetch()} />}</Card></Page>;
  }
  if (client.isLoading || !client.data) {
    return <div className="border-b border-slate-200 bg-white px-6 py-4"><Skeleton className="h-3 w-40" /><Skeleton className="mt-3 h-6 w-72" /><Skeleton className="mt-3 h-3 w-96" /></div>;
  }
  const c = client.data;
  const setTab = (t: string) => navigate({ to: "/clients/$clientId", params: { clientId }, search: { tab: t }, replace: true });
  const tabs = [
    { value: "overview", label: "Overview" },
    { value: "engagements", label: "Engagements", count: engagements.data?.length },
    { value: "compliance", label: "Compliance" },
    { value: "documents", label: "Documents" },
    { value: "tally", label: "Tally data" },
    { value: "zoho", label: "Zoho Books" },
    ...(fees ? [{ value: "billing", label: "Billing" }] : []),
  ];

  const current = tabs.some((t) => t.value === tab) ? tab : "overview";
  return (
    <TabsRoot value={current} onValueChange={setTab}>
      <PageHeader crumbs={[{ label: "Clients", to: "/clients" }, { label: c.name }]}
        title={<span className="flex flex-wrap items-center gap-2">{c.name}<HealthBadge health={c.health} /></span>}
        meta={<><Fact label="Partner">{c.partner}</Fact><Fact label="Manager">{c.manager}</Fact><Fact label="Group">{c.group}</Fact><Fact label="Client since">{formatDate(c.since)}</Fact>{fees && <Fact label="Outstanding">{money(c.outstanding)}</Fact>}</>}
        actions={<>
          <Button icon={<Sparkles className="size-4" />} onClick={() => setPrefs({ assistantOpen: true })}>Ask AI</Button>
          <Button icon={<Clock className="size-4" />} onClick={() => openCreate("time", c.id)}>Log time</Button>
          <Button variant="primary" icon={<ListPlus className="size-4" />} onClick={() => openCreate("task", c.id)}>New task</Button>
        </>}>
        <TabList tabs={tabs} className="border-b-0" />
      </PageHeader>
      <Page>
        <div className="grid gap-4 @6xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="@container min-w-0">
              <TabPanel value="overview" className="pt-0">
                <div className="grid gap-4 @2xl:grid-cols-2">
                  <Card>
                    <CardHeader title="Registrations" description="Identifiers are shown to staff with access and masked before any AI request" />
                    <dl className="divide-y divide-slate-100">
                      {c.registrations.map((r) => <div key={r.kind} className="flex items-center justify-between px-4 py-2.5 text-[13px]"><dt className="text-slate-500">{r.kind}</dt><dd><Code>{r.value}</Code></dd></div>)}
                      <div className="flex items-center justify-between px-4 py-2.5 text-[13px]"><dt className="text-slate-500">Constitution</dt><dd className="font-medium text-slate-800">{c.type}</dd></div>
                      <div className="flex items-center justify-between px-4 py-2.5 text-[13px]"><dt className="text-slate-500">City</dt><dd className="font-medium text-slate-800">{c.city}</dd></div>
                    </dl>
                  </Card>
                  <div className="space-y-4">
                    <Card>
                      <CardHeader title="Contacts" />
                      {c.contacts.length === 0 ? <EmptyState title="No contacts yet" body="Contacts are added during onboarding (KYC)." /> : (
                        <ul className="divide-y divide-slate-100">
                          {c.contacts.map((p) => (
                            <li key={p.email} className="px-4 py-2.5 text-[13px]">
                              <p className="font-medium text-slate-900">{p.name} <span className="font-normal text-slate-500">· {p.role}</span></p>
                              <p className="mt-0.5 flex flex-wrap gap-x-4 text-xs text-slate-600"><span className="inline-flex items-center gap-1"><Mail className="size-3" />{p.email}</span><span className="inline-flex items-center gap-1"><Phone className="size-3" />{p.phone}</span></p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </Card>
                    <Card className="p-4">
                      <h3 className="text-sm font-semibold text-slate-900">Services and policies</h3>
                      <div className="mt-2 flex flex-wrap gap-1.5">{c.services.length ? c.services.map((s) => <Badge key={s} tone="brand">{s}</Badge>) : <span className="text-[13px] text-slate-500">No services yet</span>}</div>
                      <div className="mt-3 flex items-center gap-2 text-[13px] text-slate-600">AI use <AiPolicyBadge policy={c.aiPolicy} /></div>
                      <p className="mt-1 text-xs text-slate-500">Set from the engagement terms. The AI gateway enforces it on every request.</p>
                    </Card>
                  </div>
                </div>
              </TabPanel>
              <TabPanel value="engagements" className="pt-0"><EngagementsTab clientId={c.id} /></TabPanel>
              <TabPanel value="compliance" className="pt-0"><ComplianceTab clientId={c.id} /></TabPanel>
              <TabPanel value="documents" className="pt-0"><DocumentsTab clientId={c.id} /></TabPanel>
              <TabPanel value="tally" className="pt-0"><TallyDataTab clientId={c.id} clientName={c.name} /></TabPanel>
              <TabPanel value="zoho" className="pt-0"><ZohoClientTab clientId={c.id} clientName={c.name} /></TabPanel>
              {fees && <TabPanel value="billing" className="pt-0"><BillingTab clientId={c.id} /></TabPanel>}
          </div>
          <Activity clientId={c.id} />
        </div>
      </Page>
    </TabsRoot>
  );
}
