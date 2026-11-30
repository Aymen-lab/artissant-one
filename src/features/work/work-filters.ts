import { normalizeWorkStatus, type QuoteWorkStatus } from "@/features/quotes/quote-workflow";

export type WorkFilter = "all" | "start" | "production" | "install" | "completed";

const FILTER_STATUSES: Record<Exclude<WorkFilter, "all">, QuoteWorkStatus[]> = {
  start: ["not_started", "materials_purchase"],
  production: ["in_production", "ready"],
  install: ["installation_scheduled"],
  completed: ["completed"],
};

export function matchesWorkFilter(status: string | null | undefined, filter: WorkFilter) {
  if (filter === "all") return normalizeWorkStatus(status) !== "cancelled";
  return FILTER_STATUSES[filter].includes(normalizeWorkStatus(status));
}
