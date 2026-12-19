import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Building2, Link2, Lock, TriangleAlert } from "lucide-react";
import { Badge, Button, Card, CardHeader, cn, ConfirmDialog, EmptyState, ErrorState, Select, SkeletonRows, toast } from "@firmos/ui";
import type { ZohoOrganisation } from "../../lib/platformApi";
import { useClients } from "../../data/api";
import { useZohoLink, useZohoOrganisations, useZohoUnlink } from "../../data/zohoBooks";

function LinkControl({ base, org }: { base: string; org: ZohoOrganisation }) {
  const clients = useClients();
  const link = useZohoLink(base);
  const [clientId, setClientId] = useState(org.suggestedClient?.id ?? "");
  const submit = () => {
    const c = clients.data?.find((x) => x.id === clientId);
    if (!c) return;
    link.mutate({ orgId: org.id, client: { id: c.id, name: c.name } }, {
      onSuccess: () => toast.success(`${org.name} linked to ${c.name}.`),
      onError: (e) => toast.error(`Not linked: ${e.message}`),
    });
  };
  return (
    <div className="flex items-center gap-2">
      <Select value={clientId} onChange={(e) => setClientId(e.target.value)} aria-label={`Client for ${org.name}`} className="h-8 w-56 text-[13px]" disabled={clients.isLoading}>
        <option value="">{clients.isLoading ? "Loading clients…" : "Choose a client"}</option>
        {clients.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </Select>
      <Button size="sm" icon={<Link2 className="size-3.5" />} disabled={!clientId || !clients.data} loading={link.isPending} onClick={submit}>Link</Button>
    </div>
  );
}

export function OrganisationsCard({ base, selected, onSelect, canSeeBalances, canLink }: {
  base: string; selected: string | null; onSelect: (id: string) => void; canSeeBalances: boolean; canLink: boolean;
}) {
  const orgs = useZohoOrganisations(base, true);
  const unlink = useZohoUnlink(base);
  const [unlinking, setUnlinking] = useState<ZohoOrganisation | null>(null);
  const list = orgs.data?.organisations ?? [];
  const problems = orgs.data?.problems ?? [];
  const unlinked = list.filter((o) => !o.link).length;

  return (
    <Card>
      <CardHeader title="Organisations"
        description={canLink ? "Every Zoho Books organisation the connected logins can see. Link each one to its client, so it appears on the client's page." : "Every Zoho Books organisation the connected logins can see, and the client each one is linked to."}
        actions={list.length > 0 ? <span className="text-xs text-slate-500">{list.length - unlinked} of {list.length} linked</span> : undefined} />
      {problems.length > 0 && (
        <div className="space-y-1 border-b border-slate-100 px-4 py-2.5 text-[13px] text-amber-900">
          {problems.map((p) => <p key={p.loginId} className="flex gap-2"><TriangleAlert className="mt-0.5 size-4 shrink-0" />The login of {p.connectedBy} could not be read: {p.message} Its organisations are shown as last seen.</p>)}
        </div>
      )}
      {orgs.isError ? <ErrorState reference={orgs.error.message} onRetry={() => orgs.refetch()} />
        : orgs.isLoading ? <SkeletonRows rows={2} cols={3} />
        : !list.length ? <EmptyState icon={<Building2 className="size-5" />} title="No organisations" body="The connected Zoho logins do not belong to any Zoho Books organisation yet." action={<Button onClick={() => orgs.refetch()}>Check again</Button>} />
        : (
          <ul className="divide-y divide-slate-100" aria-label="Zoho Books organisations">
            {list.map((o) => (
              <li key={o.id} className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 text-[13px]", o.id === selected && "bg-brand-50/60")}>
                <div className="min-w-0">
                  <p className="font-medium text-slate-900">{o.name} <span className="num ml-1 text-xs font-normal text-slate-500">{o.id}</span></p>
                  <p className="text-xs text-slate-500">
                    {o.link ? <>Linked to <Link to="/clients/$clientId" params={{ clientId: o.link.clientId }} search={{ tab: "zoho" }} className="font-medium text-brand-700 hover:underline">{o.link.clientName}</Link> by {o.link.linkedBy}</>
                      : o.suggestedClient ? <>Not linked. Connected through the invitation for {o.suggestedClient.name}.</>
                      : "Not linked to a client"}
                    {o.logins.length > 1 && ` · seen by ${o.logins.length} logins`}
                  </p>
                </div>
                <span className="flex-1" />
                {canLink && (o.link
                  ? <Button size="sm" variant="ghost" loading={unlink.isPending && unlink.variables === o.id} onClick={() => setUnlinking(o)}>Unlink</Button>
                  : <LinkControl base={base} org={o} />)}
                {canSeeBalances
                  ? (o.id === selected ? <Badge tone="brand">Trial balance shown below</Badge> : <Button size="sm" onClick={() => onSelect(o.id)}>Read trial balance</Button>)
                  : <span className="inline-flex items-center gap-1.5 text-xs text-slate-500"><Lock className="size-3.5" />Balances hidden for this role</span>}
              </li>
            ))}
          </ul>
        )}
      {!canSeeBalances && list.length > 0 && <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">Super administrators manage the connection but have no default access to client data, so balances are not shown.</p>}
      <ConfirmDialog open={!!unlinking} onOpenChange={(o) => !o && setUnlinking(null)} tone="danger" title="Unlink this organisation?" confirmLabel="Unlink"
        body={<p><strong>{unlinking?.name}</strong> will no longer appear on the page of {unlinking?.link?.clientName}. The Zoho login stays connected and you can link it again.</p>}
        onConfirm={() => unlinking && unlink.mutate(unlinking.id, { onSuccess: () => toast.success(`${unlinking.name} unlinked.`), onError: (e) => toast.error(`Not unlinked: ${e.message}`) })} />
    </Card>
  );
}
