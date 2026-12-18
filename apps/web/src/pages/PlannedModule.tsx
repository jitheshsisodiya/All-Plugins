import { Link, useParams } from "@tanstack/react-router";
import { Construction, FileText } from "lucide-react";
import { Badge, Button, Card, EmptyState } from "@firmos/ui";
import { Page, PageHeader } from "../app/PageHeader";
import { plannedModules } from "../app/nav";

/** Modules the blueprint plans but this prototype does not draw. Says so plainly instead of showing fake screens. */
export function PlannedModulePage() {
  const { module = "" } = useParams({ strict: false }) as { module?: string };
  const m = plannedModules[module];
  if (!m) return <Page><Card><EmptyState title="Unknown module" action={<Link to="/"><Button>Go to Home</Button></Link>} /></Card></Page>;
  return (
    <>
      <PageHeader title={m.title} meta={<><Badge tone="neutral">Not built in this prototype</Badge><span>Planned for {m.release}</span></>} />
      <Page>
        <div className="grid gap-4 @3xl:grid-cols-[minmax(0,1fr)_320px]">
          <Card className="p-5">
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700"><Construction className="size-5" aria-hidden /></span>
              <div>
                <h2 className="text-sm font-semibold text-slate-900">What this module will do</h2>
                <p className="mt-1 text-[13px] text-slate-600">{m.purpose}</p>
              </div>
            </div>
            <ul className="mt-5 space-y-2">
              {m.features.map((f) => <li key={f} className="flex gap-2 text-[13px] text-slate-700"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-brand-500" aria-hidden />{f}</li>)}
            </ul>
          </Card>
          <Card className="p-5">
            <h2 className="text-sm font-semibold text-slate-900">Why it isn't here yet</h2>
            <p className="mt-1 text-[13px] text-slate-600">The prototype draws the shell, the cross-cutting patterns and the audit and GST workflows in depth. Other modules reuse the same components and are built release by release.</p>
            <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500"><FileText className="size-3.5" />See docs/02-product-blueprint.md and docs/06-hosting-costs-roadmap.md in the repository.</p>
          </Card>
        </div>
      </Page>
    </>
  );
}
