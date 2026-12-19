import { useState } from "react";
import { ExternalLink, KeyRound, LogIn, RefreshCw, Unplug } from "lucide-react";
import { Badge, Button, Card, CardHeader, Code, ConfirmDialog, EmptyState, ErrorState, SkeletonRows, toast } from "@firmos/ui";
import { zohoBooks, type ZohoLogin, type ZohoStatus } from "../../lib/platformApi";
import { useZohoDisconnect } from "../../data/zohoBooks";
import { localTime } from "./format";

interface StatusQuery { data?: ZohoStatus; isLoading: boolean; isFetching: boolean; isError: boolean; error: Error | null; refetch: () => void }

/** Zoho logins: anyone in the firm can add one; a client can add one through an invitation. */
export function LoginsCard({ base, status, canDisconnect }: { base: string; status: StatusQuery; canDisconnect: boolean }) {
  const [leaving, setLeaving] = useState<ZohoLogin | null>(null);
  const disconnect = useZohoDisconnect(base);
  const s = status.data;

  const connect = () => {
    window.open(zohoBooks.connectUrl(base), "_blank", "noopener,noreferrer");
    toast("Sign in and approve read-only access in the Zoho tab, then come back here. This page checks again when you return.");
  };
  const runDisconnect = (login: ZohoLogin) => disconnect.mutate(login.id, {
    onSuccess: (r) => {
      const links = r.linksRemoved ? ` ${r.linksRemoved} client link${r.linksRemoved > 1 ? "s" : ""} removed with it.` : "";
      if (r.revokedAtZoho) toast.success(`Zoho login removed and access revoked at Zoho.${links}`);
      else toast.warning(`${r.detail ?? "Removed here, but Zoho did not confirm the revoke."}${links}`);
    },
    onError: (e) => toast.error(`Not disconnected: ${e.message}`),
  });
  const connectButton = (primary: boolean) => <Button variant={primary ? "primary" : "secondary"} size={primary ? "md" : "sm"} icon={<ExternalLink className="size-3.5" />} onClick={connect}>Connect a Zoho login</Button>;

  return (
    <Card>
      <CardHeader title="Zoho logins" description="Anyone in the firm can connect their Zoho login, and clients can connect theirs through an invitation. Each login is read-only and sees the organisations its Zoho user belongs to."
        actions={s?.configured && s.logins.length > 0 ? connectButton(false) : undefined} />
      {status.isError ? <ErrorState reference={status.error?.message} onRetry={() => status.refetch()} />
        : status.isLoading || !s ? <SkeletonRows rows={2} cols={3} />
        : !s.configured ? (
          <EmptyState icon={<KeyRound className="size-5" />} title="The server has no Zoho API client yet"
            body={<>Register a server-based client in the Zoho API Console, then set these in the server's <Code>.env</Code> and restart it: {s.missing.map((m, i) => <span key={m}>{i > 0 && ", "}<Code>{m}</Code></span>)}. Keep them out of code, chat and GitHub.</>}
            action={<Button icon={<RefreshCw className="size-3.5" />} onClick={() => status.refetch()} loading={status.isFetching}>Check again</Button>} />
        )
        : !s.logins.length ? (
          <EmptyState icon={<LogIn className="size-5" />} title="No Zoho login yet"
            body={`Sign in to Zoho (${s.dataCentre.toUpperCase()} data centre) and approve read-only access, or invite a client to connect their own.`}
            action={<div className="flex gap-2">{connectButton(true)}<Button icon={<RefreshCw className="size-3.5" />} onClick={() => status.refetch()} loading={status.isFetching}>Check again</Button></div>} />
        )
        : (
          <ul className="divide-y divide-slate-100" aria-label="Zoho logins">
            {s.logins.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 text-[13px]">
                <span className="font-medium text-slate-900">{l.connectedBy}</span>
                {l.via === "invite" ? <Badge tone="violet">Client invitation</Badge> : <Badge tone="neutral">Staff</Badge>}
                <span className="text-xs text-slate-500">{l.dataCentre.toUpperCase()} · since {localTime(l.connectedAt)}</span>
                <span className="min-w-0 flex-1 truncate text-xs text-slate-600">{l.organisations.length ? l.organisations.map((o) => o.name).join(", ") : "No organisations seen yet"}</span>
                {canDisconnect && <Button size="sm" variant="ghost" icon={<Unplug className="size-3.5" />} loading={disconnect.isPending && disconnect.variables === l.id} onClick={() => setLeaving(l)}>Disconnect</Button>}
              </li>
            ))}
          </ul>
        )}
      <ConfirmDialog open={!!leaving} onOpenChange={(o) => !o && setLeaving(null)} tone="danger" title="Disconnect this Zoho login?" confirmLabel="Disconnect"
        body={<p>The server deletes the sign-in of <strong>{leaving?.connectedBy}</strong> and asks Zoho to revoke it. Client links that only this login covers are removed. Nothing in Zoho itself changes.</p>}
        onConfirm={() => leaving && runDisconnect(leaving)} />
    </Card>
  );
}
