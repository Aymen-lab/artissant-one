import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchFollowUpInvoices, fetchFollowUpQuotes, fetchFollowUps } from "./follow-ups.api";

/** Loads the three datasets the follow-ups page derives its work queue from. */
export function useFollowUpsData(companyId: string | null | undefined) {
  const qc = useQueryClient();

  const invoicesQuery = useQuery({
    queryKey: ["fu-invoices", companyId],
    enabled: !!companyId,
    queryFn: () => fetchFollowUpInvoices(companyId!),
  });

  const quotesQuery = useQuery({
    queryKey: ["fu-quotes", companyId],
    enabled: !!companyId,
    queryFn: () => fetchFollowUpQuotes(companyId!),
  });

  const followUpsQuery = useQuery({
    queryKey: ["follow_ups", companyId],
    enabled: !!companyId,
    queryFn: () => fetchFollowUps(companyId!),
  });

  const invalidateFollowUps = () => {
    qc.invalidateQueries({ queryKey: ["follow_ups", companyId] });
    qc.invalidateQueries({ queryKey: ["fu-invoices", companyId] });
    qc.invalidateQueries({ queryKey: ["fu-quotes", companyId] });
    qc.invalidateQueries({ queryKey: ["dashboard", companyId] });
    qc.invalidateQueries({ queryKey: ["dashboard-actions", companyId] });
  };

  return {
    invoices: invoicesQuery.data ?? [],
    quotes: quotesQuery.data ?? [],
    followUps: followUpsQuery.data ?? [],
    invalidateFollowUps,
  };
}
