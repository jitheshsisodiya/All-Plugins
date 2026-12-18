import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Cloud, FileUp, Laptop, Lock, PlugZap, ShieldCheck, Trash2, Wifi, WifiOff } from "lucide-react";
import { Badge, Button, Card, CardHeader, cn, ConfirmDialog, Dialog, EmptyState, ErrorState, formatDate, Skeleton, SkeletonRows, toast } from "@firmos/ui";
import { useConnectors, useRevokeDevice } from "../data/api";
import type { Connector, ConnectorStatus } from "../data/types";
import { Page, PageHeader } from "../app/PageHeader";
import { ConnectorBadge } from "../app/status";
import { roleUser, usePrefs } from "../app/prefs";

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
      ? `${connector.name} is in development and not connected. This prototype does not talk to any gateway or Tally installation. ${connector.note}`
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
  const revoke = useRevokeDevice();
  const [testing, setTesting] = useState<Connector | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);

  if (!(role === "admin" || role === "partner")) {
    return <Page><Card><EmptyState icon={<Lock className="size-5" />} title="The Integration Hub is for administrators and partners" action={<Button onClick={() => navigate({ to: "/" })}>Go to Home</Button>} /></Card></Page>;
  }
  const device = data.data?.devices.find((d) => d.id === revoking);
  const counts = (["Live", "Sandbox-tested", "In development", "Not built"] as ConnectorStatus[]).map((s) => ({ s, n: data.data?.connectors.filter((c) => c.status === s).length ?? 0 }));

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
              {data.data!.connectors.map((c) => {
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
                      <Button size="sm" onClick={() => setTesting(c)}>Test</Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader title={<span className="flex items-center gap-2">Tally gateway devices <Badge tone="warning">Sample, illustrative</Badge></span>}
            description="How registered gateway agents will appear. Agents connect outward only; no Tally port is ever opened to the internet." />
          {data.isLoading ? <SkeletonRows rows={3} cols={4} /> : !data.data?.devices.length ? <EmptyState icon={<PlugZap className="size-5" />} title="No devices registered" body="Install the gateway agent on a Tally machine and pair it with a one-time code." /> : (
            <ul className="divide-y divide-slate-100">
              {data.data.devices.map((d) => (
                <li key={d.id} className="flex flex-col gap-2 px-4 py-3 md:flex-row md:items-center">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <span className={cn("mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md", d.online ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-400")}>{d.online ? <Wifi className="size-4" aria-hidden /> : <WifiOff className="size-4" aria-hidden />}</span>
                    <div className="min-w-0">
                      <p className="font-mono text-[13px] font-medium text-slate-900">{d.name}</p>
                      <p className="text-xs text-slate-500">{d.site} · {d.companies.length} compan{d.companies.length > 1 ? "ies" : "y"} · {d.mode}</p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 pl-11 md:pl-0">
                    <span className={cn("text-xs", d.online ? "text-emerald-700" : "text-slate-500")}>{d.online ? "Online" : "Offline"} · seen {formatDate(d.lastSeen.slice(0, 10), { year: false })} {d.lastSeen.slice(11)}</span>
                    {role === "admin" && <Button size="sm" variant="danger" icon={<Trash2 className="size-3.5" />} onClick={() => setRevoking(d.id)}>Revoke</Button>}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="flex items-start gap-2 border-t border-slate-100 px-4 py-2.5 text-xs text-slate-500"><ShieldCheck className="mt-0.5 size-3.5 shrink-0" />Revoking a device is an administrator action. Partners can see devices but not change them.</p>
        </Card>
      </Page>
      <TestResult connector={testing} onClose={() => setTesting(null)} />
      <ConfirmDialog open={!!device} onOpenChange={(o) => !o && setRevoking(null)} title={`Revoke ${device?.name ?? ""}?`} tone="danger" confirmLabel="Revoke device" typeToConfirm={device?.name}
        body={<p>The agent's certificate is revoked at once. It stops syncing {device?.companies.join(", ")} until it is paired again with a new one-time code.</p>}
        onConfirm={() => device && revoke.mutate({ id: device.id, by: roleUser[role] }, { onSuccess: () => toast.success(`${device.name} revoked`), onError: (e) => toast.error(`Not revoked. Reference ${e.message}`) })} />
    </>
  );
}
