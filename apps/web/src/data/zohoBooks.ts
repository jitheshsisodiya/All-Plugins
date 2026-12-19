// React Query hooks for the Zoho Books connection on the platform server. Real network calls:
// nothing here goes through the prototype's mock data.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { zohoBooks } from "../lib/platformApi";

const key = (base: string, ...rest: string[]) => ["platform", base, ...rest];

export function useServerHealth(base: string | null) {
  return useQuery({ queryKey: key(base ?? "", "health"), queryFn: () => zohoBooks.health(base!), enabled: !!base, staleTime: 0 });
}

export function useZohoStatus(base: string | null, enabled: boolean) {
  // Re-checked when the person comes back from the Zoho sign-in tab.
  return useQuery({ queryKey: key(base ?? "", "zoho", "status"), queryFn: () => zohoBooks.status(base!), enabled: !!base && enabled, staleTime: 0, refetchOnWindowFocus: true });
}

export function useZohoOrganisations(base: string | null, enabled: boolean) {
  return useQuery({ queryKey: key(base ?? "", "zoho", "orgs"), queryFn: () => zohoBooks.organisations(base!), enabled: !!base && enabled });
}

/** Read only when asked: each read calls Zoho and counts against the organisation's API limit. */
export function useZohoTrialBalance(base: string | null, orgId: string | null) {
  return useQuery({ queryKey: key(base ?? "", "zoho", "tb", orgId ?? ""), queryFn: () => zohoBooks.trialBalance(base!, orgId!), enabled: !!base && !!orgId, staleTime: Infinity });
}

export function useZohoDisconnect(base: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => zohoBooks.disconnect(base!),
    onSettled: () => {
      qc.removeQueries({ queryKey: key(base ?? "", "zoho", "orgs") });
      qc.removeQueries({ queryKey: key(base ?? "", "zoho", "tb") });
      return qc.invalidateQueries({ queryKey: key(base ?? "", "zoho", "status") });
    },
  });
}
