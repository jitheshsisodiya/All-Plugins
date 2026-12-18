import { useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { BellRing, ChevronDown, Search } from "lucide-react";
import { Button, Card, Code, DataTable, Dialog, EmptyState, Field, formatDate, Input, Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger, relativeDue, Segmented, Select, Tooltip, toast, type ColumnDef } from "@firmos/ui";
import { useClients, useGstReturns, useSendReminder, useUpdateReturn } from "../data/api";
import { TODAY } from "../data/sample";
import type { GstReturn, ReturnStatus } from "../data/types";
import { Page, PageHeader } from "../app/PageHeader";
import { ReturnBadge, returnStatuses } from "../app/status";
import { usePrefs } from "../app/prefs";
import { useFormat } from "../app/useFormat";
import { isGstArn } from "../lib/validation";

type Row = GstReturn & { clientName: string };

export function GstPage() {
  const { density } = usePrefs();
  const navigate = useNavigate();
  const gst = useGstReturns();
  const clients = useClients();
  const update = useUpdateReturn();
  const remind = useSendReminder();
  const { money } = useFormat();
  const [form, setForm] = useState<"GSTR-3B" | "GSTR-1">("GSTR-3B");
  const [status, setStatus] = useState<ReturnStatus | "all" | "pending">("pending");
  const [q, setQ] = useState("");
  const [filing, setFiling] = useState<Row | null>(null);
  const [arn, setArn] = useState("");
  const [arnErr, setArnErr] = useState<string | null>(null);

  const all = useMemo<Row[]>(() => (gst.data ?? []).map((r) => ({ ...r, clientName: clients.data?.find((c) => c.id === r.clientId)?.name ?? "" })), [gst.data, clients.data]);
  const ofForm = all.filter((r) => r.form === form);
  const rows = ofForm.filter((r) => status === "all" || (status === "pending" ? r.status !== "Filed" : r.status === status));
  const filed = ofForm.filter((r) => r.status === "Filed").length;
  const due = ofForm[0]?.due;

  const move = (r: Row, s: ReturnStatus) => update.mutate({ id: r.id, status: s }, { onSuccess: () => toast.success(`${r.clientName}: ${r.form} moved to ${s}`), onError: (e) => toast.error(`Not saved. Reference ${e.message}`) });
  const recordArn = () => {
    if (!filing) return;
    if (!isGstArn(arn)) { setArnErr("An ARN is 15 characters: AA, the 2-digit state code, MMYY, then 7 letters or digits"); return; }
    update.mutate({ id: filing.id, status: "Filed", arn: arn.trim().toUpperCase() }, {
      onSuccess: () => { toast.success(`${filing.clientName}: ${filing.form} recorded as filed`); setFiling(null); setArn(""); setArnErr(null); },
      onError: (e) => toast.error(`Not saved. Reference ${e.message}`),
    });
  };

  const columns: ColumnDef<Row, any>[] = [
    { id: "client", header: "Client", accessorFn: (r) => `${r.clientName} ${r.gstin}`, cell: ({ row }) => <div className="min-w-[200px]"><p className="font-medium text-slate-900">{row.original.clientName}</p><Code className="mt-0.5 inline-block">{row.original.gstin}</Code></div> },
    { accessorKey: "status", header: "Status", sortingFn: (a, b) => returnStatuses.indexOf(a.original.status) - returnStatuses.indexOf(b.original.status), cell: ({ row }) => <ReturnBadge status={row.original.status} /> },
    ...(form === "GSTR-3B" ? [{ accessorKey: "mismatch", header: "2B vs books", meta: { align: "right" }, cell: ({ getValue }: { getValue: () => number | undefined }) => { const v = getValue(); return v ? <Tooltip content="Input tax credit in books not matched in GSTR-2B"><span className="font-medium text-amber-800">{money(v)}</span></Tooltip> : <span className="text-slate-400">Matched</span>; } } as ColumnDef<Row, any>] : []),
    { accessorKey: "assignee", header: "Assignee" },
    { accessorKey: "arn", header: "ARN", cell: ({ getValue }) => getValue<string>() ? <Code>{getValue<string>()}</Code> : <span className="text-slate-400">–</span> },
    { id: "actions", header: "", enableSorting: false, cell: ({ row }) => {
      const r = row.original;
      if (r.status === "Filed") return null;
      return (
        <div className="flex justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
          <Menu>
            <MenuTrigger asChild><Button size="sm" variant="ghost" aria-label={`Change status for ${r.clientName}`}>Move<ChevronDown className="size-3.5" /></Button></MenuTrigger>
            <MenuContent>
              <MenuLabel>Move to</MenuLabel>
              {returnStatuses.filter((s) => s !== "Filed" && s !== r.status).map((s) => <MenuItem key={s} onSelect={() => move(r, s)}>{s}</MenuItem>)}
            </MenuContent>
          </Menu>
          <Tooltip content={r.status === "Client approval" ? "Record the ARN after filing on the GST portal" : "Available once the return is reviewed and approved by the client"}>
            <span><Button size="sm" disabled={r.status !== "Client approval"} onClick={() => { setFiling(r); setArn(""); setArnErr(null); }}>Record filing</Button></span>
          </Tooltip>
        </div>
      );
    } },
  ];

  const chase = rows.filter((r) => r.status === "Data awaited" || r.status === "Client approval");
  return (
    <>
      <PageHeader title="GST returns" meta={<span>Period November 2026 · {form} due {due ? `${formatDate(due)} (${relativeDue(due, TODAY)})` : "…"}</span>}
        actions={<Button icon={<BellRing className="size-4" />} disabled={!chase.length} loading={remind.isPending}
          onClick={() => remind.mutate({ clientIds: chase.map((r) => r.clientId), what: `${form} November: ${chase.length > 1 ? "data or approval pending" : chase[0]!.status.toLowerCase()}` }, { onSuccess: () => toast.success(`Reminder recorded for ${chase.length} client(s). In production they get an email or WhatsApp message with a portal link.`) })}>
          Remind {chase.length || ""} waiting client{chase.length === 1 ? "" : "s"}</Button>} />
      <Page className="space-y-4">
        <div className="grid grid-cols-2 gap-3 @2xl:grid-cols-4">
          {(["Data awaited", "Review", "Client approval", "Filed"] as ReturnStatus[]).map((s) => (
            <button key={s} type="button" onClick={() => setStatus(s)} aria-pressed={status === s} className={`rounded-[var(--radius-card)] border bg-white p-3 text-left shadow-[var(--shadow-card)] ${status === s ? "border-brand-300 ring-2 ring-brand-100" : "border-slate-200 hover:border-slate-300"}`}>
              <ReturnBadge status={s} />
              <p className="num mt-2 text-2xl font-semibold text-slate-900">{gst.isLoading || gst.isError ? "–" : ofForm.filter((r) => r.status === s).length}</p>
            </button>
          ))}
        </div>
        <Card>
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
            <Segmented label="Return" value={form} onChange={setForm} options={[{ value: "GSTR-3B", label: "GSTR-3B" }, { value: "GSTR-1", label: "GSTR-1" }]} />
            <Select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className="w-44">
              <option value="pending">Not filed</option><option value="all">All statuses</option>
              {returnStatuses.map((s) => <option key={s}>{s}</option>)}
            </Select>
            <Input icon={<Search />} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Client or GSTIN" aria-label="Search returns" className="w-full sm:w-60" />
            <span className="ml-auto text-xs text-slate-500">{filed} of {ofForm.length} filed</span>
          </div>
          <DataTable label="GST returns" data={rows} columns={columns} getRowId={(r) => r.id} density={density} globalFilter={q}
            loading={gst.isLoading} error={gst.isError ? gst.error.message : null} onRetry={() => gst.refetch()}
            onRowClick={(r) => navigate({ to: "/clients/$clientId", params: { clientId: r.clientId }, search: { tab: "compliance" } })}
            empty={<EmptyState title={status === "pending" ? "Everything is filed" : "No returns match"} body={status === "pending" ? `All ${form} returns for November are filed.` : "Try another status."} />} />
        </Card>
        <p className="text-xs text-slate-500">Filing happens on the GST portal by the authorised person. The platform records the ARN afterwards and never files on its own.</p>
      </Page>
      <Dialog open={!!filing} onOpenChange={(o) => !o && setFiling(null)} title={`Record filing · ${filing?.clientName ?? ""}`} description={`${filing?.form} for November 2026, GSTIN ${filing?.gstin ?? ""}. Enter the ARN from the GST portal's acknowledgement.`}
        footer={<><Button onClick={() => setFiling(null)}>Cancel</Button><Button variant="primary" loading={update.isPending} onClick={recordArn}>Record as filed</Button></>}>
        <Field label="ARN" required error={arnErr} hint="Example: AA2412260012345">{(p) => <Input {...p} autoFocus value={arn} maxLength={15} onChange={(e) => setArn(e.target.value.toUpperCase())} className="font-mono" />}</Field>
      </Dialog>
    </>
  );
}
