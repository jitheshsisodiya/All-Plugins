import { useState } from "react";
import { Page, PageHeader } from "../../app/PageHeader";
import { ConnectorBadge } from "../../app/status";
import { can, usePrefs } from "../../app/prefs";
import { normaliseServerAddress } from "../../lib/platformApi";
import { useServerHealth, useZohoOrganisations, useZohoStatus } from "../../data/zohoBooks";
import { ServerCard } from "./ServerCard";
import { LoginsCard } from "./LoginsCard";
import { InvitesCard } from "./InvitesCard";
import { OrganisationsCard } from "./OrganisationsCard";
import { TrialBalanceCard } from "./TrialBalanceCard";

/**
 * Zoho Books: real calls to the platform server, which holds the Zoho sign-ins. No sample data.
 * Anyone can open it and connect a Zoho login; what else they can do depends on their role.
 */
export function ZohoBooksPage() {
  const { role, serverUrl } = usePrefs();
  const base = normaliseServerAddress(serverUrl);
  const health = useServerHealth(base);
  const status = useZohoStatus(base, health.isSuccess);
  const [orgId, setOrgId] = useState<string | null>(null);
  const ready = !!base && health.isSuccess;
  const hasLogins = !!status.data?.configured && (status.data?.logins.length ?? 0) > 0;
  const balances = can.clientData(role);

  return (
    <>
      <PageHeader crumbs={[{ label: "Integration Hub", to: "/integrations" }, { label: "Zoho Books" }]} title="Zoho Books"
        meta={<><ConnectorBadge status="In development" /><span>Read-only. Nothing here can change a client's books.</span></>} />
      <Page className="space-y-4">
        <ServerCard key={serverUrl} saved={serverUrl} health={health} />
        {ready && <LoginsCard base={base} status={status} canDisconnect={can.zohoDisconnect(role)} />}
        {ready && status.data?.configured && can.zohoLink(role) && <InvitesCard base={base} />}
        {ready && hasLogins && <OrganisationsCard base={base} selected={orgId} onSelect={setOrgId} canSeeBalances={balances} canLink={can.zohoLink(role)} />}
        {ready && hasLogins && orgId && balances && <OrgTrialBalance base={base} orgId={orgId} />}
      </Page>
    </>
  );
}

function OrgTrialBalance({ base, orgId }: { base: string; orgId: string }) {
  // The organisation list is already cached by OrganisationsCard; read its name from there.
  const { data } = useZohoOrganisations(base, true);
  const org = data?.organisations.find((o) => o.id === orgId);
  return org ? <TrialBalanceCard key={orgId} base={base} org={org} /> : null;
}
