import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Cloud, FileUp, Laptop, Lock, ShieldCheck } from "lucide-react";
import { Button, Card, CardHeader, Dialog, EmptyState, ErrorState, Skeleton, SkeletonRows } from "@firmos/ui";
import { useConnectors } from "../data/api";
import type { Connector, ConnectorStatus } from "../data/types";
import { Page, PageHeader } from "../app/PageHeader";
import { ConnectorBadge } from "../app/status";
import { usePrefs } from "../app/prefs";

const locationIcon = { Cloud: Cloud, "Local agent": Laptop, File: FileUp };
const statusHelp: Record<ConnectorStatus, string> = {
  "Not built": "Designed in the blueprint; no code yet.",
  "In development": "Being built; not connected to anything.",
  "Sandbox-tested": "Works against a test account; not used with client data.",
  Live: "Implemented, tested and in use.",
};

function TestResult({ connector, onClose }: { connector: Connector | null; onClose: () => void }) {
  if (!connector) return null;
  const body = connector.status === "Not built"
    ? `${connector.name} is not built yet, so there is no connection to test. It is planned for ${connector.release}.`
    : connector.status === "In development"
      ? connector.location === "File"
        ? `${connector.name} has no connection to test: it reads files people upload. Try it on a client's Tally data tab with the built-in sample export. ${connector.note}`
        : `${connector.name} is in development and not connected. This prototype does not talk to any outside system. ${connector.note}`
      : `${connector.name} would run a live health check here.`;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={`Test ${connector.name}`} footer={<Button variant="primary" onClick={onClose}>OK</Button>}>
      <div className="flex gap-3 text-[13px] text-slate-700"><ConnectorBadge status={connector.status} /><p>{body}</p></div>
    </Dialog>
  );
}

export function IntegrationsPage() {
  const { role } = usePrefs();
  const navigate = useNavigate();
  const data = useConnectors();
  const [testing, setTesting] = useState<Connector | null>(null);

  if (!(role === "admin" || role === "partner")) {
    return <Page><Card><EmptyState icon={<Lock className="size-5" />} title="The Integration Hub is for administrators and partners" action={<Button onClick={() => navigate({ to: "/" })}>Go to Home</Button>} /></Card></Page>;
  }
  const counts = (["Live", "Sandbox-tested", "In development", "Not built"] as ConnectorStatus[]).map((s) => ({ s, n: data.data?.filter((c) => c.status === s).length ?? 0 }));

  return (
    <>
      <PageHeader title="Integration Hub" meta={<span>Every connector, with its true status. A connector is marked Live only after it is implemented and tested.</span>} />
      <Page className="space-y-4">
        <div className="grid grid-cols-2 gap-3 @2xl:grid-cols-4">
          {counts.map(({ s, n }) => (
            <Card key={s} className="p-3">
              <ConnectorBadge status={s} />
              {data.isLoading ? <Skeleton className="mt-2 h-7 w-8" /> : <p className="num mt-2 text-2xl font-semibold text-slate-900">{data.isError ? "–" : n}</p>}
              <p className="mt-0.5 text-xs text-slate-500">{statusHelp[s]}</p>
            </Card>
          ))}
        </div>

        <Card>
          <CardHeader title="Connectors" description="Credentials live in the vault, never in code or GitHub. Access is read-only unless a write is approved." />
          {data.isError ? <ErrorState reference={data.error.message} onRetry={() => data.refetch()} /> : data.isLoading ? <SkeletonRows rows={6} cols={5} /> : (
            <ul className="divide-y divide-slate-100">
              {data.data!.map((c) => {
                const Icon = locationIcon[c.location];
                return (
                  <li key={c.id} className="flex flex-col gap-2 px-4 py-3 md:flex-row md:items-center">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-500"><Icon className="size-4" aria-hidden /></span>
                      <div className="min-w-0">
                        <p className="text-[13px] font-medium text-slate-900">{c.name} <span className="font-normal text-slate-500">· {c.category}</span></p>
                        <p className="text-xs text-slate-500">{c.method} · {c.location} · {c.access}</p>
                        {c.note && <p className="mt-0.5 text-xs text-slate-600">{c.note}</p>}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-3 pl-11 md:pl-0">
                      <span className="text-xs text-slate-500">{c.release}</span>
                      <ConnectorBadge status={c.status} />
                      {c.id === "zoho-books" ? <Button size="sm" variant="primary" onClick={() => navigate({ to: "/integrations/zoho-books" })}>Open</Button> : <Button size="sm" onClick={() => setTesting(c)}>Test</Button>}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card className="flex items-start gap-3 p-4 text-[13px] text-slate-700">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden />
          <p>Nothing is installed on staff or client computers. Tally data arrives as reports exported from TallyPrime and uploaded on the client's page by someone with access to that client. The file is read in the browser; no Tally port or service is reached over the internet.</p>
        </Card>
      </Page>
      <TestResult connector={testing} onClose={() => setTesting(null)} />
    </>
  );
}
