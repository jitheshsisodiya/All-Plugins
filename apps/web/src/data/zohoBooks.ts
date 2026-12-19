// React Query hooks for the Zoho Books connection on the platform server. Real network calls:
// nothing here goes through the prototype's mock data.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { zohoBooks } from "../lib/platformApi";

const key = (base: string | null, ...rest: string[]) => ["platform", base ?? "", ...rest];

export function useServerHealth(base: string | null) {
  return useQuery({ queryKey: key(base, "health"), queryFn: () => zohoBooks.health(base!), enabled: !!base, staleTime: 0 });
}

export function useZohoStatus(base: string | null, enabled: boolean) {
  // Re-checked when the person comes back from the Zoho sign-in tab.
  return useQuery({ queryKey: key(base, "zoho", "status"), queryFn: () => zohoBooks.status(base!), enabled: !!base && enabled, staleTime: 0, refetchOnWindowFocus: true });
}

export function useZohoOrganisations(base: string | null, enabled: boolean) {
  return useQuery({ queryKey: key(base, "zoho", "orgs"), queryFn: () => zohoBooks.organisations(base!), enabled: !!base && enabled });
}

export function useZohoClientOrganisations(base: string | null, clientId: string, enabled: boolean) {
  return useQuery({ queryKey: key(base, "zoho", "client", clientId), queryFn: () => zohoBooks.clientOrganisations(base!, clientId), enabled: !!base && enabled });
}

/** Read only when asked: each read calls Zoho and counts against the organisation's API limit. */
export function useZohoTrialBalance(base: string | null, orgId: string | null) {
  return useQuery({ queryKey: key(base, "zoho", "tb", orgId ?? ""), queryFn: () => zohoBooks.trialBalance(base!, orgId!), enabled: !!base && !!orgId, staleTime: Infinity });
}

export function useZohoInvites(base: string | null, enabled: boolean) {
  return useQuery({ queryKey: key(base, "zoho", "invites"), queryFn: () => zohoBooks.invites(base!), enabled: !!base && enabled });
}

function useRefresh(base: string | null) {
  const qc = useQueryClient();
  return (...parts: string[][]) => Promise.all(parts.map((p) => qc.invalidateQueries({ queryKey: key(base, "zoho", ...p) })));
}

export function useZohoDisconnect(base: string | null) {
  const refresh = useRefresh(base);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (loginId: string) => zohoBooks.disconnect(base!, loginId),
    onSettled: () => {
      qc.removeQueries({ queryKey: key(base, "zoho", "tb") });
      return refresh(["status"], ["orgs"], ["client"]);
    },
  });
}

export function useZohoLink(base: string | null) {
  const refresh = useRefresh(base);
  return useMutation({
    mutationFn: (v: { orgId: string; client: { id: string; name: string } }) => zohoBooks.link(base!, v.orgId, v.client),
    onSettled: () => refresh(["orgs"], ["client"]),
  });
}

export function useZohoUnlink(base: string | null) {
  const refresh = useRefresh(base);
  return useMutation({ mutationFn: (orgId: string) => zohoBooks.unlink(base!, orgId), onSettled: () => refresh(["orgs"], ["client"]) });
}

export function useZohoCreateInvite(base: string | null) {
  const refresh = useRefresh(base);
  return useMutation({ mutationFn: (client: { id: string; name: string }) => zohoBooks.createInvite(base!, client), onSettled: () => refresh(["invites"], ["status"]) });
}

export function useZohoCancelInvite(base: string | null) {
  const refresh = useRefresh(base);
  return useMutation({ mutationFn: (id: string) => zohoBooks.cancelInvite(base!, id), onSettled: () => refresh(["invites"], ["status"]) });
}
