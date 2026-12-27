import { useQuery } from "@tanstack/react-query";
import { fetchHomeData } from "./dashboard.api";

/** Rows behind the Home money block, the ranked actions and the sidebar badge (one fetch). */
export function useHomeData(companyId: string | null | undefined) {
  return useQuery({
    queryKey: ["home-data", companyId],
    enabled: !!companyId,
    queryFn: () => fetchHomeData(companyId!),
    // Also behind the sidebar badge on every page: reuse for 30 s (mutations invalidate it).
    staleTime: 30_000,
  });
}
