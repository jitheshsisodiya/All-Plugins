import { Building2, Lock } from "lucide-react";
import { Badge, Button, Card, CardHeader, cn, EmptyState, ErrorState, SkeletonRows } from "@firmos/ui";
import type { ZohoOrganisation } from "../../lib/platformApi";
import { useZohoOrganisations } from "../../data/zohoBooks";

export function OrganisationsCard({ base, selected, onSelect, canSeeBalances }: { base: string; selected: string | null; onSelect: (id: string) => void; canSeeBalances: boolean }) {
  const orgs = useZohoOrganisations(base, true);
  const list: ZohoOrganisation[] = orgs.data ?? [];
  return (
    <Card>
      <CardHeader title="Organisations" description="The Zoho Books organisations this sign-in can see. Linking each one to a client in the firm comes next." />
      {orgs.isError ? <ErrorState reference={orgs.error.message} onRetry={() => orgs.refetch()} />
        : orgs.isLoading ? <SkeletonRows rows={2} cols={3} />
        : !list.length ? <EmptyState icon={<Building2 className="size-5" />} title="No organisations" body="This Zoho user does not belong to any Zoho Books organisation. Add the user to the client's organisation in Zoho, then check again." action={<Button onClick={() => orgs.refetch()}>Check again</Button>} />
        : (
          <ul className="divide-y divide-slate-100" aria-label="Zoho Books organisations">
            {list.map((o) => (
              <li key={o.id} className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 text-[13px]", o.id === selected && "bg-brand-50/60")}>
                <span className="font-medium text-slate-900">{o.name}</span>
                <span className="num text-xs text-slate-500">{o.id}</span>
                {o.isDefault && <Badge tone="neutral">Default</Badge>}
                {o.currency && <span className="text-xs text-slate-500">{o.currency}</span>}
                <span className="flex-1" />
                {canSeeBalances
                  ? (o.id === selected ? <Badge tone="brand">Trial balance shown below</Badge> : <Button size="sm" onClick={() => onSelect(o.id)}>Read trial balance</Button>)
                  : <span className="inline-flex items-center gap-1.5 text-xs text-slate-500"><Lock className="size-3.5" />Balances hidden for this role</span>}
              </li>
            ))}
          </ul>
        )}
      {!canSeeBalances && list.length > 0 && <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">Super administrators manage the connection but have no default access to client data, so balances are not shown.</p>}
    </Card>
  );
}
