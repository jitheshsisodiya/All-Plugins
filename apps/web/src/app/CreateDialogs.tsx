import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Button, Checkbox, Dialog, Field, Input, Select, Textarea, toast } from "@firmos/ui";
import { useAddClient, useAddEngagement, useAddTask, useClients, useLogTime, usePeople, useRequestDocuments } from "../data/api";
import { TODAY } from "../data/sample";
import type { Client, Department, Task } from "../data/types";
import { openCreate, useCreate, type CreateKind } from "./create";
import { roleUser, usePrefs } from "./prefs";
import { isPan, panHolderCode } from "../lib/validation";

const departments: Department[] = ["Audit", "GST", "Direct Tax", "Books", "ROC", "MIS", "Advisory"];
const panType = panHolderCode;

type Errors = Record<string, string | null>;
const failed = (e: Error) => toast.error(`Not saved. Nothing was changed. Reference ${e.message}`);

/** Shared frame: a form inside a dialog, with submit on Enter and the primary action in the footer. */
function FormDialog({ kind, title, description, submitLabel, pending, onSubmit, children }: {
  kind: CreateKind; title: string; description?: string; submitLabel: string; pending: boolean; onSubmit: () => void; children: ReactNode;
}) {
  const { kind: open } = useCreate();
  const formId = `create-${kind}`;
  const submit = (e: FormEvent) => { e.preventDefault(); onSubmit(); };
  return (
    <Dialog open={open === kind} onOpenChange={(o) => !o && openCreate(null)} title={title} description={description}
      footer={<><Button onClick={() => openCreate(null)}>Cancel</Button><Button variant="primary" type="submit" form={formId} loading={pending}>{submitLabel}</Button></>}>
      <form id={formId} onSubmit={submit} noValidate className="space-y-4">{children}</form>
    </Dialog>
  );
}

function ClientSelect({ value, onChange, error }: { value: string; onChange: (v: string) => void; error?: string | null }) {
  const clients = useClients();
  return (
    <Field label="Client" required error={error ?? (clients.isError ? "Clients could not be loaded" : null)}>{(p) => (
      <Select {...p} value={value} onChange={(e) => onChange(e.target.value)} disabled={clients.isLoading}>
        <option value="">{clients.isLoading ? "Loading…" : "Choose a client"}</option>
        {clients.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </Select>
    )}</Field>
  );
}

function TaskForm() {
  const { kind, clientId } = useCreate();
  const { role } = usePrefs();
  const people = usePeople();
  const add = useAddTask();
  const blank = { title: "", clientId: "", assignee: roleUser[role], due: TODAY, priority: "normal" as Task["priority"], department: "Audit" as Department };
  const [f, setF] = useState(blank);
  const [err, setErr] = useState<Errors>({});
  useEffect(() => { if (kind === "task") { setF({ ...blank, clientId: clientId ?? "" }); setErr({}); } }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps
  const submit = () => {
    const e: Errors = { title: f.title.trim().length < 3 ? "Describe the task in a few words" : null, clientId: f.clientId ? null : "Choose the client this is for", due: f.due < TODAY ? "The due date cannot be in the past" : null };
    setErr(e);
    if (Object.values(e).some(Boolean)) return;
    add.mutate({ ...f, title: f.title.trim() }, { onSuccess: () => { toast.success(`Task added for ${f.assignee}`); openCreate(null); }, onError: failed });
  };
  return (
    <FormDialog kind="task" title="New task" submitLabel="Add task" pending={add.isPending} onSubmit={submit}>
      <Field label="Task" required error={err.title}>{(p) => <Input {...p} autoFocus value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Vouch fixed asset additions above ₹5 lakh" />}</Field>
      <ClientSelect value={f.clientId} onChange={(v) => setF({ ...f, clientId: v })} error={err.clientId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Assignee">{(p) => <Select {...p} value={f.assignee} onChange={(e) => setF({ ...f, assignee: e.target.value })}>{[...new Set([roleUser[role], ...(people.data?.map((x) => x.name) ?? [])])].map((n) => <option key={n}>{n}</option>)}</Select>}</Field>
        <Field label="Due" required error={err.due}>{(p) => <Input {...p} type="date" min={TODAY} value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} />}</Field>
        <Field label="Priority">{(p) => <Select {...p} value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value as Task["priority"] })}><option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option></Select>}</Field>
        <Field label="Department">{(p) => <Select {...p} value={f.department} onChange={(e) => setF({ ...f, department: e.target.value as Department })}>{departments.map((d) => <option key={d}>{d}</option>)}</Select>}</Field>
      </div>
    </FormDialog>
  );
}

function TimeForm() {
  const { kind, clientId } = useCreate();
  const log = useLogTime();
  const [f, setF] = useState({ clientId: "", hours: "1", note: "" });
  const [err, setErr] = useState<Errors>({});
  useEffect(() => { if (kind === "time") { setF({ clientId: clientId ?? "", hours: "1", note: "" }); setErr({}); } }, [kind, clientId]);
  const submit = () => {
    const h = Number(f.hours);
    const e: Errors = { clientId: f.clientId ? null : "Choose the client", hours: h > 0 && h <= 12 && Math.round(h * 4) === h * 4 ? null : "Enter 0.25 to 12 hours, in quarter hours", note: f.note.trim() ? null : "Say what the time was spent on" };
    setErr(e);
    if (Object.values(e).some(Boolean)) return;
    log.mutate({ clientId: f.clientId, hours: h, note: f.note.trim() }, { onSuccess: () => { toast.success(`${h} h logged for today`); openCreate(null); }, onError: failed });
  };
  return (
    <FormDialog kind="time" title="Log time" description={`For today, ${TODAY.split("-").reverse().join("-")}. Time can be edited until the week is submitted.`} submitLabel="Log time" pending={log.isPending} onSubmit={submit}>
      <ClientSelect value={f.clientId} onChange={(v) => setF({ ...f, clientId: v })} error={err.clientId} />
      <Field label="Hours" required error={err.hours}>{(p) => <Input {...p} type="number" step="0.25" min="0.25" max="12" value={f.hours} onChange={(e) => setF({ ...f, hours: e.target.value })} className="w-32" />}</Field>
      <Field label="What was done" required error={err.note}>{(p) => <Textarea {...p} rows={3} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="e.g. Reviewed C2 inventory valuation and raised notes" />}</Field>
    </FormDialog>
  );
}

function EngagementForm() {
  const { kind, clientId } = useCreate();
  const people = usePeople();
  const add = useAddEngagement();
  const navigate = useNavigate();
  const blank = { clientId: "", name: "Statutory Audit", department: "Audit" as Department, fy: "2026-27", partner: "Ananya Mehta", manager: "Sneha Kapoor", due: "2027-09-30", budgetHours: "200", fee: "" };
  const [f, setF] = useState(blank);
  const [err, setErr] = useState<Errors>({});
  useEffect(() => { if (kind === "engagement") { setF({ ...blank, clientId: clientId ?? "" }); setErr({}); } }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps
  const partners = people.data?.filter((p) => p.title === "Partner") ?? [];
  const managers = people.data?.filter((p) => p.title === "Manager") ?? [];
  const submit = () => {
    const e: Errors = { clientId: f.clientId ? null : "Choose the client", name: f.name.trim() ? null : "Name the engagement", fee: Number(f.fee) > 0 ? null : "Enter the agreed fee", budgetHours: Number(f.budgetHours) > 0 ? null : "Enter budgeted hours" };
    setErr(e);
    if (Object.values(e).some(Boolean)) return;
    add.mutate({ clientId: f.clientId, name: f.name.trim(), department: f.department, fy: f.fy, partner: f.partner, manager: f.manager, team: [], due: f.due, budgetHours: Number(f.budgetHours), fee: Number(f.fee) }, {
      onSuccess: () => {
        toast.success("Engagement created. It starts in Acceptance: independence and conflict checks must pass before work begins.");
        openCreate(null);
        navigate({ to: "/clients/$clientId", params: { clientId: f.clientId }, search: { tab: "engagements" } });
      },
      onError: failed,
    });
  };
  return (
    <FormDialog kind="engagement" title="New engagement" description="Creates the engagement in the Acceptance stage. No work can be logged until acceptance checks pass." submitLabel="Create engagement" pending={add.isPending} onSubmit={submit}>
      <ClientSelect value={f.clientId} onChange={(v) => setF({ ...f, clientId: v })} error={err.clientId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Engagement" required error={err.name}>{(p) => <Input {...p} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}</Field>
        <Field label="Department">{(p) => <Select {...p} value={f.department} onChange={(e) => setF({ ...f, department: e.target.value as Department })}>{departments.map((d) => <option key={d}>{d}</option>)}</Select>}</Field>
        <Field label="Financial year">{(p) => <Select {...p} value={f.fy} onChange={(e) => setF({ ...f, fy: e.target.value })}><option>2026-27</option><option>2025-26</option></Select>}</Field>
        <Field label="Due">{(p) => <Input {...p} type="date" min={TODAY} value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} />}</Field>
        <Field label="Partner">{(p) => <Select {...p} value={f.partner} onChange={(e) => setF({ ...f, partner: e.target.value })}>{partners.map((x) => <option key={x.id}>{x.name}</option>)}</Select>}</Field>
        <Field label="Manager">{(p) => <Select {...p} value={f.manager} onChange={(e) => setF({ ...f, manager: e.target.value })}>{managers.map((x) => <option key={x.id}>{x.name}</option>)}</Select>}</Field>
        <Field label="Budgeted hours" required error={err.budgetHours}>{(p) => <Input {...p} type="number" min="1" value={f.budgetHours} onChange={(e) => setF({ ...f, budgetHours: e.target.value })} />}</Field>
        <Field label="Agreed fee (₹)" required error={err.fee}>{(p) => <Input {...p} type="number" min="1" value={f.fee} onChange={(e) => setF({ ...f, fee: e.target.value })} placeholder="e.g. 450000" />}</Field>
      </div>
    </FormDialog>
  );
}

function ClientForm() {
  const { kind } = useCreate();
  const clients = useClients();
  const add = useAddClient();
  const navigate = useNavigate();
  const blank = { name: "", type: "Private Ltd" as Client["type"], group: "Independent", partner: "Ananya Mehta", city: "", pan: "" };
  const [f, setF] = useState(blank);
  const [err, setErr] = useState<Errors>({});
  useEffect(() => { if (kind === "client") { setF(blank); setErr({}); } }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps
  const submit = () => {
    const pan = f.pan.trim().toUpperCase();
    const dupe = clients.data?.find((c) => c.name.toLowerCase() === f.name.trim().toLowerCase() || c.registrations.some((r) => r.kind === "PAN" && r.value === pan));
    const e: Errors = {
      name: !f.name.trim() ? "Enter the legal name" : dupe ? `${dupe.name} already exists with this name or PAN` : null,
      pan: !isPan(pan) ? "PAN is 5 letters, 4 digits and a letter, e.g. AAACX1234Y" : pan[3] !== panType[f.type] ? `The 4th character of a ${f.type} PAN is ${panType[f.type]}` : null,
      city: f.city.trim() ? null : "Enter the city",
    };
    setErr(e);
    if (Object.values(e).some(Boolean)) return;
    add.mutate({ ...f, name: f.name.trim(), city: f.city.trim(), pan }, {
      onSuccess: (c) => { toast.success(`${c.name} added. Run conflict and KYC checks before the first engagement.`); openCreate(null); navigate({ to: "/clients/$clientId", params: { clientId: c.id } }); },
      onError: failed,
    });
  };
  return (
    <FormDialog kind="client" title="New client" description="Checks for duplicates by name and PAN. Conflict and KYC checks follow before any engagement." submitLabel="Add client" pending={add.isPending} onSubmit={submit}>
      <Field label="Legal name" required error={err.name}>{(p) => <Input {...p} autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="As on the PAN card" />}</Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Constitution">{(p) => <Select {...p} value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as Client["type"] })}>{Object.keys(panType).map((t) => <option key={t}>{t}</option>)}</Select>}</Field>
        <Field label="PAN" required error={err.pan}>{(p) => <Input {...p} value={f.pan} maxLength={10} onChange={(e) => setF({ ...f, pan: e.target.value.toUpperCase() })} className="font-mono" placeholder="AAACX1234Y" />}</Field>
        <Field label="City" required error={err.city}>{(p) => <Input {...p} value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} />}</Field>
        <Field label="Group">{(p) => <Input {...p} value={f.group} onChange={(e) => setF({ ...f, group: e.target.value })} />}</Field>
        <Field label="Partner">{(p) => <Select {...p} value={f.partner} onChange={(e) => setF({ ...f, partner: e.target.value })}><option>Ananya Mehta</option><option>Rohan Iyer</option></Select>}</Field>
      </div>
    </FormDialog>
  );
}

const standardItems = ["Bank statements for the month", "Sales and purchase registers", "GSTR-2B download", "Fixed asset additions with invoices", "Payroll register", "Loan statements and sanction letters"];
function RequestForm() {
  const { kind, clientId } = useCreate();
  const req = useRequestDocuments();
  const [f, setF] = useState({ clientId: "", items: [] as string[], other: "", due: "7" });
  const [err, setErr] = useState<Errors>({});
  useEffect(() => { if (kind === "request") { setF({ clientId: clientId ?? "", items: [], other: "", due: "7" }); setErr({}); } }, [kind, clientId]);
  const toggle = (item: string, on: boolean) => setF({ ...f, items: on ? [...f.items, item] : f.items.filter((i) => i !== item) });
  const submit = () => {
    const items = [...f.items, ...f.other.split("\n").map((s) => s.trim()).filter(Boolean)];
    const e: Errors = { clientId: f.clientId ? null : "Choose the client", items: items.length ? null : "Choose or type at least one document" };
    setErr(e);
    if (Object.values(e).some(Boolean)) return;
    req.mutate({ clientId: f.clientId, items, dueInDays: Number(f.due) }, { onSuccess: () => { toast.success(`Request for ${items.length} document(s) recorded. In production the client gets a portal link; nothing is sent from this prototype.`); openCreate(null); }, onError: failed });
  };
  return (
    <FormDialog kind="request" title="Request documents" description="The client uploads through the portal; each item is tracked until received." submitLabel="Send request" pending={req.isPending} onSubmit={submit}>
      <ClientSelect value={f.clientId} onChange={(v) => setF({ ...f, clientId: v })} error={err.clientId} />
      <fieldset>
        <legend className="mb-1.5 text-[13px] font-medium text-slate-700">Documents <span className="text-red-600" aria-hidden>*</span></legend>
        <div className="grid gap-1.5 sm:grid-cols-2">
          {standardItems.map((i) => <label key={i} className="flex items-center gap-2 text-[13px] text-slate-700"><Checkbox label={i} checked={f.items.includes(i)} onChange={(v) => toggle(i, v)} />{i}</label>)}
        </div>
        {err.items && <p className="mt-1 text-xs text-red-600">{err.items}</p>}
      </fieldset>
      <Field label="Anything else (one per line)">{(p) => <Textarea {...p} rows={2} value={f.other} onChange={(e) => setF({ ...f, other: e.target.value })} />}</Field>
      <Field label="Due in">{(p) => <Select {...p} value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} className="w-40"><option value="3">3 days</option><option value="7">7 days</option><option value="14">14 days</option></Select>}</Field>
    </FormDialog>
  );
}

export function CreateDialogs() {
  return <><TaskForm /><TimeForm /><EngagementForm /><ClientForm /><RequestForm /></>;
}
