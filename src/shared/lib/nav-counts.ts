import { useQuery } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";

/** Sidebar counts, as in the prototype shell (design/full-ui/app.js `shell()`). */
export type NavCounts = {
  customers: number;
  quotes: number;
  work: number;
  invoices: number;
  lateInvoices: number;
  pendingPayments: number;
  deliveryNotes: number;
};

function today() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export async function fetchNavCounts(companyId: string): Promise<NavCounts> {
  const head = { count: "exact" as const, head: true };
  const [customers, quotes, accepted, invoices, late, pending, notes] = await Promise.all([
    supabase
      .from("customers")
      .select("id", head)
      .eq("company_id", companyId)
      .is("archived_at", null),
    // Root quotes only: amendments live inside their quote (D13).
    supabase
      .from("quotes")
      .select("id", head)
      .eq("company_id", companyId)
      .is("archived_at", null)
      .neq("quote_type", "amendment"),
    // Travaux: accepted root quotes whose invoice is not issued yet ("Facturé" leaves the count).
    supabase
      .from("quotes")
      .select("id, invoices!invoices_quote_id_fkey(issue_state, cancelled_at)")
      .eq("company_id", companyId)
      .is("archived_at", null)
      .eq("status", "accepted")
      .neq("quote_type", "amendment"),
    supabase
      .from("invoices")
      .select("id", head)
      .eq("company_id", companyId)
      .is("cancelled_at", null),
    supabase
      .from("invoices")
      .select("id", head)
      .eq("company_id", companyId)
      .is("cancelled_at", null)
      .eq("issue_state", "issued")
      .gt("balance", 0)
      .lt("due_date", today()),
    supabase
      .from("payments")
      .select("id", head)
      .eq("company_id", companyId)
      .eq("status", "pending"),
    supabase.from("delivery_notes").select("id", head).eq("company_id", companyId),
  ]);
  for (const res of [customers, quotes, accepted, invoices, late, pending, notes]) {
    if (res.error) throw res.error;
  }
  type Row = { invoices: { issue_state: string | null; cancelled_at: string | null }[] | null };
  const work = ((accepted.data ?? []) as unknown as Row[]).filter(
    (q) => !(q.invoices ?? []).some((i) => i.issue_state === "issued" && !i.cancelled_at),
  ).length;
  return {
    customers: customers.count ?? 0,
    quotes: quotes.count ?? 0,
    work,
    invoices: invoices.count ?? 0,
    lateInvoices: late.count ?? 0,
    pendingPayments: pending.count ?? 0,
    deliveryNotes: notes.count ?? 0,
  };
}

export function useNavCounts(companyId: string | null | undefined) {
  return useQuery({
    queryKey: ["nav-counts", companyId],
    enabled: !!companyId,
    queryFn: () => fetchNavCounts(companyId!),
    staleTime: 30_000,
  });
}
