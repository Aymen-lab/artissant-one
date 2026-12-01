import { useQuery } from "@tanstack/react-query";
import { fetchDashboardActions, fetchHomeData } from "./dashboard.api";

/** Legacy cockpit items. Preserves the ["dashboard-actions", cid] query key (shell sidebar). */
export function useDashboardActions(companyId: string | null | undefined) {
  return useQuery({
    queryKey: ["dashboard-actions", companyId],
    enabled: !!companyId,
    queryFn: () => fetchDashboardActions(companyId!),
  });
}

/** Rows behind the Home money block and the ranked actions (one fetch for Home and Actions). */
export function useHomeData(companyId: string | null | undefined) {
  return useQuery({
    queryKey: ["home-data", companyId],
    enabled: !!companyId,
    queryFn: () => fetchHomeData(companyId!),
  });
}
