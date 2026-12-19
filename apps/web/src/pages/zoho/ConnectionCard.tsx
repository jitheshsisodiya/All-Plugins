import { useState } from "react";
import { ExternalLink, KeyRound, RefreshCw, ShieldCheck, Unplug } from "lucide-react";
import { Badge, Button, Card, CardHeader, Code, ConfirmDialog, EmptyState, ErrorState, SkeletonRows, toast } from "@firmos/ui";
import { zohoBooks, type ZohoStatus } from "../../lib/platformApi";
import { useZohoDisconnect } from "../../data/zohoBooks";
import { Fact } from "../../app/PageHeader";
import { localTime } from "./format";

interface StatusQuery { data?: ZohoStatus; isLoading: boolean; isFetching: boolean; isError: boolean; error: Error | null; refetch: () => void }

export function ConnectionCard({ base, status, canManage }: { base: string; status: StatusQuery; canManage: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const disconnect = useZohoDisconnect(base);
  const s = status.data;

  const connect = () => {
    window.open(zohoBooks.connectUrl(base), "_blank", "noopener,noreferrer");
    toast("Approve read-only access in the Zoho tab, then come back here. This page checks again when you return.");
  };
  const runDisconnect = () => disconnect.mutate(undefined, {
    onSuccess: (r) => r.revokedAtZoho ? toast.success("Zoho Books disconnected, and access revoked at Zoho.")
      : r.disconnected ? toast.warning(r.detail ?? "Disconnected here, but Zoho did not confirm the revoke.")
      : toast(r.detail ?? "Zoho Books was not connected."),
    onError: (e) => toast.error(`Not disconnected: ${e.message}`),
  });

  const badge = s ? (s.connected ? <Badge tone="success" dot>Connected</Badge> : s.configured ? <Badge tone="neutral">Not connected</Badge> : <Badge tone="warning">Not set up</Badge>) : null;

  return (
    <Card>
      <CardHeader title="Zoho connection" description="One Zoho sign-in, read-only. It can see the organisations that Zoho user belongs to." actions={badge} />
      {status.isError ? <ErrorState reference={status.error?.message} onRetry={() => status.refetch()} />
        : status.isLoading || !s ? <SkeletonRows rows={2} cols={3} />
        : !s.configured ? (
          <EmptyState icon={<KeyRound className="size-5" />} title="The server has no Zoho API client yet"
            body={<>Register a server-based client in the Zoho API Console, then set these in the server's <Code>.env</Code> and restart it: {s.missing.map((m, i) => <span key={m}>{i > 0 && ", "}<Code>{m}</Code></span>)}. Keep them out of code, chat and GitHub.</>}
            action={<Button icon={<RefreshCw className="size-3.5" />} onClick={() => status.refetch()} loading={status.isFetching}>Check again</Button>} />
        )
        : !s.connected ? (
          <EmptyState icon={<ShieldCheck className="size-5" />} title="Zoho Books is not connected"
            body={canManage ? `Sign in to Zoho (${s.dataCentre.toUpperCase()} data centre) and approve read-only access. Use a Zoho user with a read-only role in the client organisations.` : "A partner or administrator can connect it."}
            action={canManage ? (
              <div className="flex gap-2">
                <Button variant="primary" icon={<ExternalLink className="size-3.5" />} onClick={connect}>Connect Zoho Books</Button>
                <Button icon={<RefreshCw className="size-3.5" />} onClick={() => status.refetch()} loading={status.isFetching}>Check again</Button>
              </div>
            ) : undefined} />
        )
        : (
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 pb-4">
            <div className="flex flex-wrap gap-x-6 gap-y-1.5 text-[13px] text-slate-600">
              <Fact label="Data centre">{s.connection?.dataCentre.toUpperCase()}</Fact>
              <Fact label="Connected by">{s.connection?.connectedBy}</Fact>
              <Fact label="Since">{s.connection ? localTime(s.connection.connectedAt) : ""}</Fact>
              <Fact label="Access">Read only</Fact>
            </div>
            {canManage && <Button variant="danger" icon={<Unplug className="size-3.5" />} loading={disconnect.isPending} onClick={() => setConfirming(true)}>Disconnect</Button>}
          </div>
        )}
      <ConfirmDialog open={confirming} onOpenChange={setConfirming} tone="danger" title="Disconnect Zoho Books?" confirmLabel="Disconnect"
        body={<p>The server deletes its Zoho sign-in and asks Zoho to revoke it. Nobody can read Zoho Books data until someone connects again. Nothing in Zoho itself changes.</p>}
        onConfirm={runDisconnect} />
    </Card>
  );
}
