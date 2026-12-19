import { useState } from "react";
import { CircleCheck, RefreshCw, Search, TriangleAlert } from "lucide-react";
import { Badge, Button, Card, CardHeader, DataTable, EmptyState, ErrorState, Input, SkeletonRows, type ColumnDef } from "@firmos/ui";
import type { ZohoOrganisation, ZohoTbRow, ZohoTrialBalance } from "../../lib/platformApi";
import { useZohoTrialBalance } from "../../data/zohoBooks";
import { accountType, localTime, rupees } from "./format";

const columns: ColumnDef<ZohoTbRow, any>[] = [
  { accessorKey: "code", header: "Code", cell: ({ getValue }) => <span className="num text-slate-500">{getValue<string>()}</span>, footer: () => "Total" },
  { accessorKey: "name", header: "Account", cell: ({ getValue }) => <span className="text-slate-800">{getValue<string>()}</span> },
  { id: "type", header: "Type", accessorFn: (r) => accountType(r.type), cell: ({ getValue }) => <span className="text-slate-500">{getValue<string>()}</span> },
  { accessorKey: "debit", header: "Debit", meta: { align: "right" }, cell: ({ getValue }) => rupees(getValue<number>()), footer: ({ table }) => rupees(table.getFilteredRowModel().rows.reduce((s, r) => s + r.original.debit, 0)) },
  { accessorKey: "credit", header: "Credit", meta: { align: "right" }, cell: ({ getValue }) => rupees(getValue<number>()), footer: ({ table }) => rupees(table.getFilteredRowModel().rows.reduce((s, r) => s + r.original.credit, 0)) },
];

function Verdict({ tb }: { tb: ZohoTrialBalance }) {
  if (tb.status === "balanced") return <Badge tone="success" dot>Balanced</Badge>;
  if (tb.status === "ambiguous") return <Badge tone="warning" dot>Needs review</Badge>;
  if (tb.status === "empty") return <Badge tone="neutral">No balances</Badge>;
  return <Badge tone="warning" dot>Does not balance</Badge>;
}

function Notice({ tb }: { tb: ZohoTrialBalance }) {
  const lines: string[] = [];
  if (tb.status === "not-balanced") lines.push(`Debits and credits differ by ${rupees(Math.abs(tb.difference))} under every reading of Zoho's balances. Check the books in Zoho before relying on this.`);
  if (tb.status === "ambiguous") lines.push("More than one reading of Zoho's balances balances, with different results, so none is chosen. The first reading is shown for review.");
  if (tb.unknownTypes.length) lines.push(`Account types the connector does not know yet: ${tb.unknownTypes.join(", ")}. Their side cannot be placed.`);
  if (tb.unreadable.length) lines.push(`Balances that could not be read: ${tb.unreadable.join("; ")}.`);
  if (!lines.length) return null;
  return (
    <div className="space-y-1 border-b border-slate-100 px-4 py-2.5 text-[13px] text-amber-900">
      {lines.map((l) => <p key={l} className="flex gap-2"><TriangleAlert className="mt-0.5 size-4 shrink-0" />{l}</p>)}
      {tb.status !== "balanced" && tb.readings.length > 0 && (
        <ul className="pl-6 text-xs">
          {tb.readings.map((r) => <li key={r.sign + r.parents}>{r.sign === "natural-side" ? "Positive = normal side" : "Positive = debit"}, parents {r.parents}: difference {rupees(Math.abs(r.difference)) || "0.00"}</li>)}
        </ul>
      )}
    </div>
  );
}

export function TrialBalanceCard({ base, org }: { base: string; org: ZohoOrganisation }) {
  const tb = useZohoTrialBalance(base, org.id);
  const [filter, setFilter] = useState("");
  const t = tb.data;

  return (
    <Card>
      <CardHeader title={`Trial balance: ${org.name}`}
        description={t ? `Read from Zoho Books at ${localTime(t.fetchedAt)}: balances as at that moment, ${t.rows.length} accounts with a balance out of ${t.accountsRead}.` : "Built from the chart of accounts with current balances. Zoho's API has no trial-balance report."}
        actions={<div className="flex items-center gap-2">{t && <Verdict tb={t} />}<Button size="sm" icon={<RefreshCw className="size-3.5" />} loading={tb.isFetching} onClick={() => tb.refetch()}>Read again</Button></div>} />
      {tb.isError ? <ErrorState title="The trial balance could not be read" reference={tb.error.message} onRetry={() => tb.refetch()} />
        : tb.isLoading || !t ? <div aria-busy="true"><p className="px-4 pb-2 text-[13px] text-slate-500">Reading the chart of accounts from Zoho…</p><SkeletonRows rows={6} cols={5} /></div>
        : t.status === "empty" ? <EmptyState title="No account has a balance" body="Zoho shows every account in this organisation at zero." />
        : (
          <>
            <Notice tb={t} />
            <div className="px-4 pt-3 pb-2"><Input icon={<Search />} value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Find an account" aria-label="Find an account" className="max-w-xs" /></div>
            <DataTable label={`Trial balance of ${org.name}`} data={t.rows} columns={columns} getRowId={(r) => r.accountId} globalFilter={filter} density="compact" maxHeight={480} showFooter
              empty={<EmptyState title="No accounts match" body="Clear the search to see every account." />} />
            <p className="flex items-start gap-2 border-t border-slate-100 px-4 py-2 text-xs text-slate-500">
              <CircleCheck className="mt-0.5 size-3.5 shrink-0" />
              In rupees, exactly as Zoho reports them{t.status === "balanced" && ", with debits equal to credits"}. Shown here only: nothing is saved, and leaving the page discards it. Totals follow the search. Saving to a client file, with review, comes next.
            </p>
          </>
        )}
    </Card>
  );
}
