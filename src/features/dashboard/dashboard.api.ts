import { supabase } from "@/integrations/supabase/client";
import type {
  DashboardActions,
  DashboardStats,
  OverdueInvoiceItem,
  QuoteActionItem,
} from "./dashboard.types";

/** KPI tile metrics for the current month + open/overdue totals. */
export async function fetchDashboardStats(companyId: string): Promise<DashboardStats> {
  const start = new Date();
  start.setDate(1);
  start.setHours(0, 0, 0, 0);

  const [quotesAll, quotesMonth, invoices, payments] = await Promise.all([
    supabase.from("quotes").select("id,status").eq("company_id", companyId).is("archived_at", null),
    supabase
      .from("quotes")
      .select("id")
      .eq("company_id", companyId)
      .is("archived_at", null)
      .gte("created_at", start.toISOString()),
    supabase
      .from("invoices")
      .select("id,status,total,balance,due_date")
      .eq("company_id", companyId)
      .is("cancelled_at", null),
    supabase
      .from("payments")
      .select("amount, paid_at, invoice_id, invoices!inner(company_id)")
      .eq("invoices.company_id", companyId)
      .gte("paid_at", start.toISOString().slice(0, 10)),
  ]);

  const today = new Date(new Date().toDateString());
  const accepted = (quotesAll.data ?? []).filter((q) => q.status === "accepted").length;
  const openInv = (invoices.data ?? []).filter((i) => i.status !== "paid");
  const overdueInv = (invoices.data ?? []).filter(
    (i) => i.due_date && new Date(i.due_date) < today && i.status !== "paid",
  );
  const overdueAmt = overdueInv.reduce((s, i) => s + Number(i.balance || 0), 0);
  const cash = (payments.data ?? []).reduce((s, p) => s + Number(p.amount), 0);

  return {
    monthQuotes: quotesMonth.data?.length ?? 0,
    accepted,
    openCount: openInv.length,
    openAmount: openInv.reduce((s, i) => s + Number(i.balance || 0), 0),
    overdueAmt,
    overdueCount: overdueInv.length,
    cash,
  };
}

/** Actionable items for the "À traiter aujourd'hui" cockpit. */
export async function fetchDashboardActions(companyId: string): Promise<DashboardActions> {
  const today = new Date(new Date().toDateString());

  const [{ data: overdueInvoices }, { data: acceptedQuotes }, { data: pendingQuotes }] =
    await Promise.all([
      supabase
        .from("invoices")
        .select("id,invoice_number,balance,due_date,customers(name,phone,whatsapp)")
        .eq("company_id", companyId)
        .is("cancelled_at", null)
        .neq("status", "paid")
        .lte("due_date", today.toISOString().slice(0, 10))
        .order("due_date")
        .limit(5),
      supabase
        .from("quotes")
        .select("id,quote_number,total,project_name,customers(name)")
        .eq("company_id", companyId)
        .is("archived_at", null)
        .eq("status", "accepted")
        .order("created_at", { ascending: false })
        .limit(5),
      supabase
        .from("quotes")
        .select("id,quote_number,total,project_name,customers(name)")
        .eq("company_id", companyId)
        .is("archived_at", null)
        .in("status", ["sent", "follow_up"])
        .order("created_at", { ascending: false })
        .limit(5),
    ]);

  return {
    overdueInvoices: (overdueInvoices ?? []) as OverdueInvoiceItem[],
    acceptedQuotes: (acceptedQuotes ?? []) as QuoteActionItem[],
    pendingQuotes: (pendingQuotes ?? []) as QuoteActionItem[],
  };
}
