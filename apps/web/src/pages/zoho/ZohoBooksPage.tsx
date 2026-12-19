import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Lock } from "lucide-react";
import { Button, Card, EmptyState } from "@firmos/ui";
import { Page, PageHeader } from "../../app/PageHeader";
import { ConnectorBadge } from "../../app/status";
import { can, usePrefs } from "../../app/prefs";
import { normaliseServerAddress } from "../../lib/platformApi";
import { useServerHealth, useZohoOrganisations, useZohoStatus } from "../../data/zohoBooks";
import { ServerCard } from "./ServerCard";
import { ConnectionCard } from "./ConnectionCard";
import { OrganisationsCard } from "./OrganisationsCard";
import { TrialBalanceCard } from "./TrialBalanceCard";

/** Zoho Books: real calls to the platform server, which holds the Zoho sign-in. No sample data. */
export function ZohoBooksPage() {
  const { role, serverUrl } = usePrefs();
  const navigate = useNavigate();
  const base = normaliseServerAddress(serverUrl);
  const health = useServerHealth(base);
  const status = useZohoStatus(base, health.isSuccess);
  const [orgId, setOrgId] = useState<string | null>(null);
  const orgs = status.data?.connected;

  if (!(role === "admin" || role === "partner")) {
    return <Page><Card><EmptyState icon={<Lock className="size-5" />} title="Zoho Books is managed by administrators and partners" action={<Button onClick={() => navigate({ to: "/" })}>Go to Home</Button>} /></Card></Page>;
  }

  return (
    <>
      <PageHeader crumbs={[{ label: "Integration Hub", to: "/integrations" }, { label: "Zoho Books" }]} title="Zoho Books"
        meta={<><ConnectorBadge status="In development" /><span>Read-only. Nothing here can change a client's books.</span></>} />
      <Page className="space-y-4">
        <ServerCard key={serverUrl} saved={serverUrl} health={health} />
        {base && health.isSuccess && <ConnectionCard base={base} status={status} canManage />}
        {base && health.isSuccess && orgs && <OrganisationsCard base={base} selected={orgId} onSelect={setOrgId} canSeeBalances={can.clientData(role)} />}
        {base && health.isSuccess && orgs && orgId && can.clientData(role) && <OrgTrialBalance base={base} orgId={orgId} />}
      </Page>
    </>
  );
}

function OrgTrialBalance({ base, orgId }: { base: string; orgId: string }) {
  // The organisation list is already cached by OrganisationsCard; read its name from there.
  const { data } = useZohoOrganisations(base, true);
  const org = data?.find((o) => o.id === orgId);
  return org ? <TrialBalanceCard key={orgId} base={base} org={org} /> : null;
}
