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
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayDate = toLocalDate(today);

  const [customersRes, quotesAllRes, quotesMonthRes, invoicesRes, paymentsRes] = await Promise.all([
    supabase
      .from("customers")
      .select("id", { count: "exact", head: true })
      .eq("company_id", companyId)
      .is("archived_at", null),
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
      .is("invoices.cancelled_at", null)
      .is("voided_at", null)
      .gte("paid_at", toLocalDate(start)),
  ]);

  if (customersRes.error) throw customersRes.error;
  if (quotesAllRes.error) throw quotesAllRes.error;
  if (quotesMonthRes.error) throw quotesMonthRes.error;
  if (invoicesRes.error) throw invoicesRes.error;
  if (paymentsRes.error) throw paymentsRes.error;

  const quotesAll = quotesAllRes.data ?? [];
  const quotesMonth = quotesMonthRes.data ?? [];
  const invoices = invoicesRes.data ?? [];
  const payments = paymentsRes.data ?? [];

  const accepted = quotesAll.filter((q: any) => q.status === "accepted").length;
  const sentFollowUp = quotesAll.filter((q: any) =>
    ["sent", "follow_up"].includes(q.status),
  ).length;
  const openInv = invoices.filter((i: any) => i.status !== "paid");
  const overdueInv = invoices.filter(
    (i: any) => i.due_date && new Date(i.due_date) < today && i.status !== "paid",
  );
  const overdueAmt = overdueInv.reduce((s, i) => s + Number(i.balance || 0), 0);
  const cash = payments.reduce((s, p: any) => s + Number(p.amount), 0);

  return {
    activeCustomers: customersRes.count ?? 0,
    activeQuotes: quotesAll.length,
    monthQuotes: quotesMonth.length,
    accepted,
    sentFollowUp,
    openCount: openInv.length,
    openAmount: openInv.reduce((s, i) => s + Number(i.balance || 0), 0),
    overdueAmt,
    overdueCount: overdueInv.length,
    paidCount: invoices.filter((i: any) => i.status === "paid").length,
    partialCount: invoices.filter((i: any) => i.status === "partial").length,
    unpaidCount: invoices.filter((i: any) => i.status === "unpaid" || i.status === "overdue")
      .length,
    cash,
  };
}

/** Actionable items for the "À traiter aujourd'hui" cockpit. */
export async function fetchDashboardActions(companyId: string): Promise<DashboardActions> {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayDate = toLocalDate(today);

  const [overdueRes, acceptedRes, pendingRes] = await Promise.all([
    supabase
      .from("invoices")
      .select("id,invoice_number,balance,due_date,customers(name,phone,whatsapp)")
      .eq("company_id", companyId)
      .is("cancelled_at", null)
      .neq("status", "paid")
      .lt("due_date", todayDate)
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

  if (overdueRes.error) throw overdueRes.error;
  if (acceptedRes.error) throw acceptedRes.error;
  if (pendingRes.error) throw pendingRes.error;

  return {
    overdueInvoices: (overdueRes.data ?? []) as OverdueInvoiceItem[],
    acceptedQuotes: (acceptedRes.data ?? []) as QuoteActionItem[],
    pendingQuotes: (pendingRes.data ?? []) as QuoteActionItem[],
  };
}

function toLocalDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
