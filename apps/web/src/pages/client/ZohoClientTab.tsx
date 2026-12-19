import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Building2, CircleCheck, MailPlus, Settings2 } from "lucide-react";
import { Badge, Button, Card, CardHeader, cn, EmptyState, ErrorState, SkeletonRows, toast } from "@firmos/ui";
import { can, usePrefs } from "../../app/prefs";
import { normaliseServerAddress } from "../../lib/platformApi";
import { useServerHealth, useZohoClientOrganisations, useZohoCreateInvite, useZohoStatus } from "../../data/zohoBooks";
import { NewInviteLink } from "../zoho/InvitesCard";
import { TrialBalanceCard } from "../zoho/TrialBalanceCard";
import { localTime } from "../zoho/format";

/** The Zoho Books organisation(s) linked to this client, read live through the platform server. */
export function ZohoClientTab({ clientId, clientName }: { clientId: string; clientName: string }) {
  const { role, serverUrl } = usePrefs();
  const navigate = useNavigate();
  const base = normaliseServerAddress(serverUrl);
  const health = useServerHealth(base);
  const status = useZohoStatus(base, health.isSuccess);
  const ready = !!base && health.isSuccess && !!status.data?.configured;
  const orgs = useZohoClientOrganisations(base, clientId, ready);
  const invite = useZohoCreateInvite(base);
  const [made, setMade] = useState<string | null>(null);
  const [orgId, setOrgId] = useState<string | null>(null);
  const settings = <Button icon={<Settings2 className="size-3.5" />} onClick={() => navigate({ to: "/integrations/zoho-books" })}>Open Zoho Books settings</Button>;

  const sendInvite = () => invite.mutate({ id: clientId, name: clientName }, {
    onSuccess: (r) => setMade(r.url),
    onError: (e) => toast.error(`No invitation made: ${e.message}`),
  });

  if (!base) {
    return <Card><EmptyState icon={<Building2 className="size-5" />} title="Zoho Books is read through the platform server" body="Set the server's address on the Zoho Books page first. The server is not hosted yet, so for now it runs on a developer's computer." action={settings} /></Card>;
  }
  if (health.isLoading || (health.isSuccess && status.isLoading)) return <Card><SkeletonRows rows={2} cols={3} /></Card>;
  if (health.isError) return <Card><ErrorState title="The platform server could not be reached" reference={health.error.message} onRetry={() => health.refetch()} /></Card>;
  if (status.isError) return <Card><ErrorState reference={status.error.message} onRetry={() => status.refetch()} /></Card>;
  if (!status.data?.configured) return <Card><EmptyState title="Zoho Books is not set up on the server yet" body="The server needs a Zoho API client before anyone can connect." action={settings} /></Card>;

  const list = orgs.data ?? [];
  const current = list.find((o) => o.id === orgId) ?? null;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Zoho Books" description={`Organisations linked to ${clientName}. Read-only: nothing here changes the client's books.`}
          actions={list.length ? <Badge tone="success" dot>Linked</Badge> : undefined} />
        {orgs.isError ? <ErrorState reference={orgs.error.message} onRetry={() => orgs.refetch()} />
          : orgs.isLoading ? <SkeletonRows rows={1} cols={3} />
          : !list.length ? (
            <EmptyState icon={<Building2 className="size-5" />} title="No Zoho Books organisation is linked"
              body={can.zohoLink(role) ? `Invite ${clientName} to sign in to their own Zoho, or link an organisation a connected login already sees.` : "A partner or manager can link one."}
              action={can.zohoLink(role) ? (
                <div className="flex flex-wrap justify-center gap-2">
                  <Button variant="primary" icon={<MailPlus className="size-3.5" />} loading={invite.isPending} onClick={sendInvite}>Invite {clientName}</Button>
                  <Button onClick={() => navigate({ to: "/integrations/zoho-books" })}>Link an organisation</Button>
                </div>
              ) : settings} />
          )
          : (
            <ul className="divide-y divide-slate-100" aria-label="Linked Zoho Books organisations">
              {list.map((o) => (
                <li key={o.id} className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 text-[13px]", o.id === current?.id && "bg-brand-50/60")}>
                  <span className="font-medium text-slate-900">{o.name}</span>
                  <span className="num text-xs text-slate-500">{o.id}</span>
                  <span className="text-xs text-slate-500">linked by {o.linkedBy}, {localTime(o.linkedAt)}</span>
                  <span className="flex-1" />
                  {o.id === current?.id ? <Badge tone="brand">Trial balance shown below</Badge> : <Button size="sm" onClick={() => setOrgId(o.id)}>Read trial balance</Button>}
                </li>
              ))}
            </ul>
          )}
        {made && <div className="border-t border-slate-100 p-4"><NewInviteLink url={made} clientName={clientName} /></div>}
      </Card>
      {current && <TrialBalanceCard key={current.id} base={base} org={{ id: current.id, name: current.name, currency: null, logins: [], link: null, suggestedClient: null }} />}
      {!list.length && !orgs.isLoading && (
        <p className="flex items-start gap-2 px-1 text-xs text-slate-500"><CircleCheck className="mt-0.5 size-3.5 shrink-0" />Only people with access to this client see its Zoho Books balances.</p>
      )}
    </div>
  );
}
