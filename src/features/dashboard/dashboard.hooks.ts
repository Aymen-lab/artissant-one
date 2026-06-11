import { useQuery } from "@tanstack/react-query";
import { fetchDashboardActions, fetchDashboardStats } from "./dashboard.api";

/** KPI tile metrics. Preserves the ["dashboard", cid] query key. */
export function useDashboardStats(companyId: string | null | undefined) {
  return useQuery({
    queryKey: ["dashboard", companyId],
    enabled: !!companyId,
    queryFn: () => fetchDashboardStats(companyId!),
  });
}

/** Action cockpit items. Preserves the ["dashboard-actions", cid] query key. */
export function useDashboardActions(companyId: string | null | undefined) {
  return useQuery({
    queryKey: ["dashboard-actions", companyId],
    enabled: !!companyId,
    queryFn: () => fetchDashboardActions(companyId!),
  });
}
