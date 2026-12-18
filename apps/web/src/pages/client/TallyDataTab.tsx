import { useState } from "react";
import { CircleCheck, FileUp, Search, TriangleAlert, Upload } from "lucide-react";
import { Badge, Button, Card, CardHeader, cn, Code, DataTable, EmptyState, ErrorState, formatDate, Input, SkeletonRows, type ColumnDef } from "@firmos/ui";
import { useTallyImports } from "../../data/api";
import type { TallyImport } from "../../data/types";
import { formatDrCr } from "../../lib/tallyImport";
import { TallyUploadDialog } from "./TallyUploadDialog";

type Row = TallyImport["rows"][number];
const amount = (p: number) => (p ? formatDrCr(p).slice(0, -3) : "");

function Status({ t }: { t: TallyImport }) {
  if (t.difference) return <Badge tone="warning">Differs by {formatDrCr(t.difference)}</Badge>;
  if (t.unreadable.length) return <Badge tone="warning">{t.unreadable.length} unreadable</Badge>;
  return <Badge tone="success">Balanced</Badge>;
}

const columns: ColumnDef<Row, any>[] = [
  { accessorKey: "name", header: "Ledger or group", cell: ({ getValue }) => <span className="text-slate-800">{getValue<string>()}</span>, footer: () => "Total" },
  { id: "dr", header: "Debit", meta: { align: "right" }, accessorFn: (r) => Math.max(r.closing, 0), cell: ({ getValue }) => amount(getValue<number>()), footer: ({ table }) => amount(table.getFilteredRowModel().rows.reduce((s, r) => s + Math.max(r.original.closing, 0), 0)) },
  { id: "cr", header: "Credit", meta: { align: "right" }, accessorFn: (r) => Math.max(-r.closing, 0), cell: ({ getValue }) => amount(-getValue<number>()), footer: ({ table }) => amount(-table.getFilteredRowModel().rows.reduce((s, r) => s + Math.max(-r.original.closing, 0), 0)) },
];

function ImportDetail({ t }: { t: TallyImport }) {
  const [filter, setFilter] = useState("");
  return (
    <Card>
      <CardHeader title={`Trial balance as at ${formatDate(t.asAt)}`}
        description={<>From <Code>{t.fileName}</Code> ({t.format}{t.excel ? `, sheet ${t.excel.sheet}${t.excel.company ? `, company "${t.excel.company}"` : ""}` : ""}), uploaded by {t.importedBy} on {formatDate(t.importedAt.slice(0, 10))} at {t.importedAt.slice(11)}. Fingerprint <Code>{t.sha256.slice(0, 12)}</Code></>}
        actions={<Status t={t} />} />
      {(t.acknowledged || t.unreadable.length > 0) && (
        <div className="space-y-1 border-b border-slate-100 px-4 py-2.5 text-[13px] text-amber-900">
          {t.acknowledged && <p className="flex gap-2"><TriangleAlert className="mt-0.5 size-4 shrink-0" />Imported with a noted issue: {t.acknowledged}.</p>}
          {t.unreadable.length > 0 && <p className="pl-6 text-xs">Left out of the totals: {t.unreadable.join("; ")}</p>}
        </div>
      )}
      <div className="px-4 pt-3 pb-2"><Input icon={<Search />} value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Find a ledger" aria-label="Find a ledger" className="max-w-xs" /></div>
      <DataTable label={`Trial balance as at ${t.asAt}`} data={t.rows} columns={columns} getRowId={(r) => r.name + r.closing} globalFilter={filter} density="compact" maxHeight={420} showFooter
        empty={<EmptyState title="No rows match" body="Clear the search to see every row." />} />
      <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">Figures exactly as read from the TallyPrime export, in rupees.{t.excel?.grandTotal?.agrees && " They agree with the file's Grand Total."} Totals follow the search. Mapping to the lead schedule comes next.</p>
    </Card>
  );
}

export function TallyDataTab({ clientId, clientName }: { clientId: string; clientName: string }) {
  const imports = useTallyImports(clientId);
  const [uploading, setUploading] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const list = imports.data ?? [];
  const current = list.find((t) => t.id === selected) ?? list[0];
  const upload = <Button variant="primary" size="sm" icon={<Upload className="size-3.5" />} onClick={() => setUploading(true)}>Upload trial balance</Button>;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Tally data" description="Trial balances exported from TallyPrime and uploaded here. Nothing is installed or connected; a person exports the report and uploads the file." actions={list.length ? upload : undefined} />
        {imports.isError ? <ErrorState reference={imports.error.message} onRetry={() => imports.refetch()} />
          : imports.isLoading ? <SkeletonRows rows={2} cols={4} />
          : !list.length ? <EmptyState icon={<FileUp className="size-5" />} title="No Tally data yet" body="Export the trial balance from TallyPrime as XML or Excel and upload it. You can try it with a built-in sample of a fictitious company." action={upload} />
          : (
            <ul className="divide-y divide-slate-100" aria-label="Uploaded trial balances">
              {list.map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => setSelected(t.id)} aria-current={t.id === current?.id ? "true" : undefined}
                    className={cn("flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-left text-[13px] hover:bg-slate-50", t.id === current?.id && "bg-brand-50/60")}>
                    <span className="font-medium text-slate-900">As at {formatDate(t.asAt)}</span>
                    <span className="text-slate-500">{t.format} · {t.rows.length} rows</span>
                    <span className="num text-slate-600">{amount(t.debit)} Dr · {amount(-t.credit)} Cr</span>
                    <span className="flex-1" />
                    <Status t={t} />
                    <span className="text-xs text-slate-500">{t.importedBy}, {formatDate(t.importedAt.slice(0, 10), { year: false })}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
      </Card>
      {current && <ImportDetail key={current.id} t={current} />}
      {!list.length && !imports.isLoading && !imports.isError && (
        <p className="flex items-start gap-2 px-1 text-xs text-slate-500"><CircleCheck className="mt-0.5 size-3.5 shrink-0" />Only people with access to this client can upload or see its Tally data. The same file cannot be imported twice.</p>
      )}
      <TallyUploadDialog clientId={clientId} clientName={clientName} open={uploading} onOpenChange={setUploading} onImported={setSelected} />
    </div>
  );
}
