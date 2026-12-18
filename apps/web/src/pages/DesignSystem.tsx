import { useState, type ReactNode } from "react";
import { Plus, Search, Trash2 } from "lucide-react";
import {
  Avatar, Badge, Button, Card, CardHeader, Code, ConfirmDialog, DataTable, EmptyState, ErrorState, Field, Input, KpiCard, Kbd, Progress, Segmented, Select,
  sequentialBlue, seriesColours, Skeleton, Textarea, toast, type ColumnDef, type Tone,
} from "@firmos/ui";
import { Page, PageHeader } from "../app/PageHeader";
import { useFormat } from "../app/useFormat";

const brand = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const tones: Tone[] = ["neutral", "brand", "info", "success", "warning", "danger", "violet"];

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader title={title} description={description} />
      <div className="p-4">{children}</div>
    </Card>
  );
}

type Demo = { id: string; client: string; fee: number; status: string };
const demoRows: Demo[] = [
  { id: "1", client: "Sample Client One Pvt Ltd", fee: 1240000, status: "Fieldwork" },
  { id: "2", client: "Sample Client Two LLP", fee: 385000, status: "Review" },
  { id: "3", client: "Sample Trust", fee: 96000, status: "Planning" },
];

export function DesignSystemPage() {
  const { money } = useFormat();
  const [seg, setSeg] = useState("week");
  const [confirm, setConfirm] = useState(false);
  const columns: ColumnDef<Demo, any>[] = [
    { accessorKey: "client", header: "Client" },
    { accessorKey: "status", header: "Stage", cell: ({ getValue }) => <Badge tone="brand" dot>{getValue<string>()}</Badge> },
    { accessorKey: "fee", header: "Fee", meta: { align: "right" }, cell: ({ getValue }) => money(getValue<number>()) },
  ];
  return (
    <>
      <PageHeader title="Design system" meta={<span>Tokens and components in packages/ui. Every screen is built from these.</span>} />
      <Page className="grid gap-4 @5xl:grid-cols-2">
        <Section title="Colour" description="One brand blue for action and focus. Status colours are reserved for status and always come with a label.">
          <div className="flex overflow-hidden rounded-lg">{brand.map((b) => <div key={b} className="h-12 flex-1" style={{ background: `var(--color-brand-${b})` }} title={`brand-${b}`} />)}</div>
          <div className="mt-1 flex justify-between text-[11px] text-slate-500"><span>brand-50</span><span>brand-700 (primary)</span><span>brand-950</span></div>
          <p className="mt-4 text-xs font-semibold text-slate-500">Chart series, in fixed order (validated for colour-vision deficiency)</p>
          <div className="mt-1.5 flex gap-2">{seriesColours.map((c, i) => <div key={c} className="flex items-center gap-1.5 text-xs text-slate-600"><span className="size-4 rounded" style={{ background: c }} />{i + 1}</div>)}</div>
          <p className="mt-4 text-xs font-semibold text-slate-500">Sequential (magnitude, e.g. heatmaps)</p>
          <div className="mt-1.5 flex overflow-hidden rounded">{sequentialBlue.map((c) => <div key={c} className="h-4 flex-1" style={{ background: c }} />)}</div>
          <p className="mt-4 text-xs font-semibold text-slate-500">Status tones</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">{tones.map((t) => <Badge key={t} tone={t} dot>{t}</Badge>)}</div>
        </Section>

        <Section title="Type" description="Inter for text, JetBrains Mono for identifiers. Numbers use tabular figures so columns line up.">
          <div className="space-y-2">
            <p className="text-xl font-semibold tracking-tight text-slate-900">Page title · 20/600</p>
            <p className="text-base font-semibold text-slate-900">Dialog title · 16/600</p>
            <p className="text-sm font-semibold text-slate-900">Card title · 14/600</p>
            <p className="text-[13px] text-slate-700">Body and table text · 13/400. Dense screens stay readable at a desk.</p>
            <p className="text-xs text-slate-500">Secondary and helper text · 12/400</p>
            <p className="num text-2xl font-semibold text-slate-900">₹12,34,567 · ₹4.82 Cr</p>
            <p className="flex flex-wrap gap-2"><Code>27AAACS1234F1Z5</Code><Code>26123456ABCDE12345</Code><Kbd>Ctrl</Kbd><Kbd>K</Kbd></p>
          </div>
        </Section>

        <Section title="Buttons" description="One primary action per area. Destructive actions ask for confirmation.">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => toast.success("Primary action ran")}>Primary</Button>
            <Button onClick={() => toast("Secondary action ran")}>Secondary</Button>
            <Button variant="ghost" onClick={() => toast("Ghost action ran")}>Ghost</Button>
            <Button variant="danger" icon={<Trash2 className="size-4" />} onClick={() => setConfirm(true)}>Delete…</Button>
            <Button variant="link" onClick={() => toast("Link action ran")}>Link</Button>
            <Button loading>Saving</Button>
            <Button disabled>Disabled</Button>
          </div>
          <div className="mt-4"><Segmented label="Demo period" value={seg} onChange={setSeg} options={[{ value: "week", label: "Week" }, { value: "month", label: "Month" }, { value: "year", label: "Year" }]} /></div>
        </Section>

        <Section title="Forms" description="Label above, hint or error below, errors in words that say how to fix it.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Search" hint="With an icon">{(p) => <Input {...p} icon={<Search />} placeholder="Client or PAN" />}</Field>
            <Field label="PAN" required error="PAN is 5 letters, 4 digits and a letter">{(p) => <Input {...p} defaultValue="AAAC1234" className="font-mono" />}</Field>
            <Field label="Department">{(p) => <Select {...p}><option>Audit</option><option>GST</option></Select>}</Field>
            <Field label="Note">{(p) => <Textarea {...p} rows={2} placeholder="Multi-line text" />}</Field>
          </div>
        </Section>

        <Section title="Data display">
          <div className="grid gap-3 sm:grid-cols-2">
            <KpiCard label="Revenue" value="₹4.82 Cr" delta={14.2} deltaLabel="vs last year" trend={[3, 4, 3.6, 5, 5.4, 6.1, 5.8, 6.6]} />
            <KpiCard label="Loading state" value="" loading />
          </div>
          <div className="mt-4 flex items-center gap-3"><Avatar name="Ananya Mehta" size={28} /><Avatar name="Rohan Iyer" size={28} /><Progress value={62} label="Demo progress" className="flex-1" /></div>
        </Section>

        <Section title="Table" description="Sortable headers, right-aligned amounts, keyboard Enter on rows.">
          <div className="overflow-hidden rounded-lg border border-slate-200"><DataTable label="Demo table" data={demoRows} columns={columns} getRowId={(r) => r.id} /></div>
        </Section>

        <Section title="States" description="Every screen has loading, empty, error and success states.">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-slate-200 p-3"><p className="mb-2 text-xs font-semibold text-slate-500">Loading</p><Skeleton className="h-3 w-3/4" /><Skeleton className="mt-2 h-3 w-1/2" /><Skeleton className="mt-2 h-3 w-2/3" /></div>
            <div className="rounded-lg border border-slate-200"><EmptyState title="Nothing here yet" body="Says what will appear." className="py-6" /></div>
            <div className="rounded-lg border border-slate-200"><ErrorState reference="REQ-7F2K9A" onRetry={() => toast("Retried")} /></div>
          </div>
          <Button className="mt-3" onClick={() => toast.success("Saved. Toasts confirm success and offer Undo where it is safe.")}>Show a success toast</Button>
        </Section>
      </Page>
      <ConfirmDialog open={confirm} onOpenChange={setConfirm} title="Delete this draft?" tone="danger" confirmLabel="Delete" body="Destructive actions always confirm, and say what will be lost." onConfirm={() => toast.success("Draft deleted (demo)")} />
    </>
  );
}
