import { useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Building2, Copy, Plus, Search, UserCheck } from "lucide-react";
import { Badge, Button, Card, DataTable, EmptyState, Input, Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger, Segmented, Select, toast, type ColumnDef } from "@firmos/ui";
import { useAssignPartner, useClients, usePeople } from "../data/api";
import type { Client } from "../data/types";
import { Page, PageHeader } from "../app/PageHeader";
import { openCreate } from "../app/create";
import { AiPolicyBadge, HealthBadge } from "../app/status";
import { can, roleUser, usePrefs } from "../app/prefs";
import { useFormat } from "../app/useFormat";

type View = "all" | "mine" | "risk" | "overdue";

export function ClientsPage() {
  const { role, density } = usePrefs();
  const navigate = useNavigate();
  const clients = useClients();
  const people = usePeople();
  const assign = useAssignPartner();
  const { money } = useFormat();
  const [q, setQ] = useState("");
  const [view, setView] = useState<View>("all");
  const [partner, setPartner] = useState("all");
  const fees = can.seeFees(role);
  const me = roleUser[role];

  const rows = useMemo(() => (clients.data ?? []).filter((c) =>
    (partner === "all" || c.partner === partner) &&
    (view === "all" || (view === "mine" && (c.partner === me || c.manager === me)) || (view === "risk" && c.health !== "good") || (view === "overdue" && c.oldestDueDays > 60)),
  ), [clients.data, view, partner, me]);

  const columns = useMemo<ColumnDef<Client, any>[]>(() => [
    { accessorKey: "name", header: "Client", cell: ({ row }) => (
      <div className="min-w-[200px]"><p className="font-medium text-slate-900">{row.original.name}</p><p className="text-xs text-slate-500">{row.original.group} · {row.original.city}</p></div>
    ) },
    { accessorKey: "type", header: "Constitution" },
    { accessorKey: "partner", header: "Partner" },
    { id: "services", header: "Services", accessorFn: (c) => c.services.join(" "), enableSorting: false, cell: ({ row }) => <div className="flex max-w-[220px] flex-wrap gap-1">{row.original.services.map((s) => <Badge key={s}>{s}</Badge>)}</div> },
    ...(fees ? [
      { accessorKey: "feesYtd", header: "Fees YTD", meta: { align: "right" }, cell: ({ getValue }) => money(getValue<number>()), footer: ({ table }) => money(table.getFilteredRowModel().rows.reduce((s, r) => s + r.original.feesYtd, 0)) },
      { accessorKey: "outstanding", header: "Outstanding", meta: { align: "right" }, cell: ({ getValue }) => getValue<number>() ? money(getValue<number>()) : <span className="text-slate-400">–</span>, footer: ({ table }) => money(table.getFilteredRowModel().rows.reduce((s, r) => s + r.original.outstanding, 0)) },
      { accessorKey: "oldestDueDays", header: "Oldest due", meta: { align: "right" }, cell: ({ getValue }) => { const d = getValue<number>(); return d ? <span className={d > 90 ? "font-medium text-red-700" : d > 60 ? "text-amber-700" : ""}>{d} days</span> : <span className="text-slate-400">–</span>; } },
    ] as ColumnDef<Client, any>[] : []),
    { accessorKey: "health", header: "Health", cell: ({ row }) => <HealthBadge health={row.original.health} /> },
    { accessorKey: "aiPolicy", header: "AI", cell: ({ row }) => <AiPolicyBadge policy={row.original.aiPolicy} /> },
  ], [fees, money]);

  const partners = people.data?.filter((p) => p.title === "Partner") ?? [];
  const copy = async (list: Client[]) => {
    try { await navigator.clipboard.writeText(list.map((c) => `${c.name}\t${c.partner}\t${c.city}`).join("\n")); toast.success(`${list.length} rows copied. Paste into Excel.`); }
    catch { toast.error("This browser blocked clipboard access."); }
  };

  return (
    <>
      <PageHeader title="Clients" meta={<span>{clients.data ? `${clients.data.length} clients you can access` : "Loading…"}</span>}
        actions={fees ? <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => openCreate("client")}>New client</Button> : undefined} />
      <Page>
        <Card>
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
            <Input icon={<Search />} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, group, city, partner…" aria-label="Search clients" className="w-full sm:w-72" />
            <Segmented label="Saved view" value={view} onChange={setView} options={[{ value: "all", label: "All" }, { value: "mine", label: "My clients" }, { value: "risk", label: "Watch and at risk" }, ...(fees ? [{ value: "overdue" as View, label: "Fees overdue" }] : [])]} />
            <Select aria-label="Partner" value={partner} onChange={(e) => setPartner(e.target.value)} className="w-44">
              <option value="all">All partners</option>
              {partners.map((p) => <option key={p.id}>{p.name}</option>)}
            </Select>
            {(q || view !== "all" || partner !== "all") && <Button variant="link" size="sm" onClick={() => { setQ(""); setView("all"); setPartner("all"); }}>Clear filters</Button>}
          </div>
          <DataTable label="Clients" data={rows} columns={columns} getRowId={(c) => c.id} density={density}
            loading={clients.isLoading} error={clients.isError ? clients.error.message : null} onRetry={() => clients.refetch()}
            globalFilter={q} selectable={fees} showFooter={fees} maxHeight="calc(100dvh - 260px)"
            onRowClick={(c) => navigate({ to: "/clients/$clientId", params: { clientId: c.id } })}
            empty={clients.data?.length === 0 ? <EmptyState icon={<Building2 className="size-5" />} title="No clients yet" body="Add your first client to start." action={<Button onClick={() => openCreate("client")}>New client</Button>} /> : undefined}
            bulkActions={(sel, clear) => (
              <>
                <Menu>
                  <MenuTrigger asChild><Button size="sm" icon={<UserCheck className="size-3.5" />} loading={assign.isPending}>Assign partner</Button></MenuTrigger>
                  <MenuContent align="start">
                    <MenuLabel>Assign {sel.length} client{sel.length > 1 ? "s" : ""} to</MenuLabel>
                    {partners.map((p) => <MenuItem key={p.id} onSelect={() => assign.mutate({ ids: sel.map((c) => c.id), partner: p.name }, { onSuccess: () => { toast.success(`${sel.length} client(s) assigned to ${p.name}`); clear(); }, onError: (e) => toast.error(`Not saved. Reference ${e.message}`) })}>{p.name}</MenuItem>)}
                  </MenuContent>
                </Menu>
                <Button size="sm" icon={<Copy className="size-3.5" />} onClick={() => copy(sel)}>Copy rows</Button>
              </>
            )} />
        </Card>
        {!fees && <p className="mt-3 text-xs text-slate-500">Fees and outstanding amounts are visible to partners and managers.</p>}
      </Page>
    </>
  );
}
