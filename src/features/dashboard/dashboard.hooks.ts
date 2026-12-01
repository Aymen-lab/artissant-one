import { useQuery } from "@tanstack/react-query";
import { todayIso } from "@/shared/bplus";
import { fetchDashboardActions, fetchHomeData } from "./dashboard.api";
import { buildActions } from "./home-model";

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

/**
 * The ranked actions of Home and Actions ("Tout" tab). `data.length` is the sidebar Actions count,
 * as in the prototype shell (`D.actions().length`).
 */
export function useActionList(companyId: string | null | undefined) {
  return useQuery({
    queryKey: ["home-data", companyId],
    enabled: !!companyId,
    queryFn: () => fetchHomeData(companyId!),
    select: (data) => buildActions(data, todayIso()),
  });
}
