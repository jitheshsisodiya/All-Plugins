import { useState, type FormEvent, type ReactNode } from "react";
import { Copy, MailPlus, TriangleAlert } from "lucide-react";
import { Badge, Button, Card, CardHeader, ConfirmDialog, EmptyState, ErrorState, Field, Select, SkeletonRows, toast } from "@firmos/ui";
import type { InviteState, ZohoInvite } from "../../lib/platformApi";
import { useClients } from "../../data/api";
import { useZohoCancelInvite, useZohoCreateInvite, useZohoInvites } from "../../data/zohoBooks";
import { localTime } from "./format";

const stateBadge: Record<InviteState, ReactNode> = {
  open: <Badge tone="info">Waiting</Badge>,
  used: <Badge tone="success">Used</Badge>,
  expired: <Badge tone="neutral">Expired</Badge>,
  cancelled: <Badge tone="neutral">Cancelled</Badge>,
};

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success("Link copied.");
  } catch {
    toast.error("The browser did not allow copying. Select the link and copy it.");
  }
}

/** A one-time link a client opens to sign in to their own Zoho and connect it to the firm. */
export function NewInviteLink({ url, clientName }: { url: string; clientName: string }) {
  return (
    <div className="space-y-2 rounded-md border border-brand-200 bg-brand-50/50 p-3 text-[13px]">
      <p className="font-medium text-slate-900">Invitation link for {clientName}. It is shown only now.</p>
      <div className="flex items-center gap-2">
        <input readOnly value={url} aria-label="Invitation link" onFocus={(e) => e.currentTarget.select()}
          className="h-8 min-w-0 flex-1 rounded border border-slate-300 bg-white px-2 font-mono text-xs text-slate-700" />
        <Button size="sm" icon={<Copy className="size-3.5" />} onClick={() => copy(url)}>Copy</Button>
      </div>
      <p className="text-xs text-slate-600">Send it to the person at the client who uses Zoho Books. It works once, for 7 days. They sign in at Zoho and approve read-only access; you then confirm which organisation is theirs.</p>
      {/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])/.test(url) && (
        <p className="flex gap-1.5 text-xs text-amber-800"><TriangleAlert className="mt-0.5 size-3.5 shrink-0" />The server runs on this computer, so the link opens only here. Clients can use it once the server is hosted.</p>
      )}
    </div>
  );
}

export function InvitesCard({ base }: { base: string }) {
  const invites = useZohoInvites(base, true);
  const clients = useClients();
  const create = useZohoCreateInvite(base);
  const cancel = useZohoCancelInvite(base);
  const [clientId, setClientId] = useState("");
  const [made, setMade] = useState<{ url: string; clientName: string } | null>(null);
  const [cancelling, setCancelling] = useState<ZohoInvite | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const c = clients.data?.find((x) => x.id === clientId);
    if (!c) return;
    create.mutate({ id: c.id, name: c.name }, {
      onSuccess: (r) => { setMade({ url: r.url, clientName: c.name }); setClientId(""); },
      onError: (err) => toast.error(`No invitation made: ${err.message}`),
    });
  };
  const list = invites.data ?? [];

  return (
    <Card>
      <CardHeader title="Invite a client" description="Send a client a one-time link so they can sign in to their own Zoho Books. The firm gets read-only access." />
      <form onSubmit={submit} className="flex flex-col gap-3 px-4 pb-3 sm:flex-row sm:items-end">
        <Field label="Client" className="flex-1 sm:max-w-sm">
          {(a) => (
            <Select {...a} value={clientId} onChange={(e) => setClientId(e.target.value)} disabled={clients.isLoading}>
              <option value="">{clients.isLoading ? "Loading clients…" : "Choose a client"}</option>
              {clients.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          )}
        </Field>
        <Button type="submit" variant="primary" icon={<MailPlus className="size-3.5" />} disabled={!clientId || !clients.data} loading={create.isPending}>Create invitation link</Button>
      </form>
      {made && <div className="px-4 pb-3"><NewInviteLink {...made} /></div>}
      {invites.isError ? <ErrorState reference={invites.error.message} onRetry={() => invites.refetch()} />
        : invites.isLoading ? <SkeletonRows rows={2} cols={3} />
        : !list.length ? <EmptyState title="No invitations yet" body="Invitations you create appear here, with whether the client has used them." className="border-t border-slate-100" />
        : (
          <ul className="divide-y divide-slate-100 border-t border-slate-100" aria-label="Invitations">
            {list.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 text-[13px]">
                <span className="font-medium text-slate-900">{i.clientName}</span>
                {stateBadge[i.state]}
                <span className="text-xs text-slate-500">by {i.createdBy}, {localTime(i.createdAt)}</span>
                <span className="flex-1" />
                {i.state === "open" && <Button size="sm" variant="ghost" loading={cancel.isPending && cancel.variables === i.id} onClick={() => setCancelling(i)}>Cancel</Button>}
              </li>
            ))}
          </ul>
        )}
      <ConfirmDialog open={!!cancelling} onOpenChange={(o) => !o && setCancelling(null)} tone="danger" title="Cancel this invitation?" confirmLabel="Cancel invitation"
        body={<p>The link sent to <strong>{cancelling?.clientName}</strong> stops working. You can create a new one at any time.</p>}
        onConfirm={() => cancelling && cancel.mutate(cancelling.id, { onSuccess: () => toast.success("Invitation cancelled."), onError: (e) => toast.error(`Not cancelled: ${e.message}`) })} />
    </Card>
  );
}

