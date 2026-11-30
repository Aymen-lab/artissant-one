import { supabase } from "@/integrations/supabase/client";
import type {
  DashboardActions,
  DeliveryInvoiceActionItem,
  DeliveryNoteActionItem,
  PendingInstrumentItem,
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
    (supabase as any)
      .from("payments")
      .select("amount, paid_at, company_id")
      .eq("company_id", companyId)
      .eq("status", "collected")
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
  const cash = payments.reduce((s: number, p: any) => s + Number(p.amount), 0);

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

  const [
    overdueRes,
    acceptedRes,
    pendingRes,
    deliveryInvoicesRes,
    draftDeliveryNotesRes,
    instrumentsRes,
  ] = await Promise.all([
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
    (supabase as any)
      .from("invoices")
      .select(
        "id, invoice_number, customers(name), quotes!invoices_quote_id_fkey(quote_lines(id, quantity)), delivery_notes(status, delivery_note_lines(source_quote_line_id, quantity))",
      )
      .eq("company_id", companyId)
      .is("cancelled_at", null)
      .limit(25),
    (supabase as any)
      .from("delivery_notes")
      .select("id, delivery_number, customers(name)")
      .eq("company_id", companyId)
      .eq("status", "draft")
      .order("created_at", { ascending: false })
      .limit(5),
    // Cheques and traites to present or follow up, due first.
    supabase
      .from("payments")
      .select(
        "id,amount,method,reference,expected_collection_date,invoice_id,quote_id,customers(name)",
      )
      .eq("company_id", companyId)
      .eq("status", "pending")
      .order("expected_collection_date", { ascending: true, nullsFirst: false })
      .limit(5),
  ]);

  if (overdueRes.error) throw overdueRes.error;
  if (acceptedRes.error) throw acceptedRes.error;
  if (pendingRes.error) throw pendingRes.error;
  if (deliveryInvoicesRes.error) throw deliveryInvoicesRes.error;
  if (draftDeliveryNotesRes.error) throw draftDeliveryNotesRes.error;
  if (instrumentsRes.error) throw instrumentsRes.error;

  const undeliveredInvoices: DeliveryInvoiceActionItem[] = [];
  const partiallyDeliveredInvoices: DeliveryInvoiceActionItem[] = [];
  for (const invoice of deliveryInvoicesRes.data ?? []) {
    const quoteLines = invoice.quotes?.quote_lines ?? [];
    const ordered = quoteLines.reduce(
      (sum: number, line: any) => sum + Number(line.quantity || 0),
      0,
    );
    const delivered = (invoice.delivery_notes ?? [])
      .filter((note: any) => note.status !== "cancelled")
      .flatMap((note: any) => note.delivery_note_lines ?? [])
      .reduce((sum: number, line: any) => sum + Number(line.quantity || 0), 0);

    if (ordered <= 0) continue;
    const item = {
      id: invoice.id,
      invoice_number: invoice.invoice_number,
      customers: invoice.customers,
    };
    if (delivered <= 0) undeliveredInvoices.push(item);
    else if (delivered < ordered) partiallyDeliveredInvoices.push(item);
  }

  return {
    overdueInvoices: (overdueRes.data ?? []) as OverdueInvoiceItem[],
    acceptedQuotes: (acceptedRes.data ?? []) as QuoteActionItem[],
    pendingQuotes: (pendingRes.data ?? []) as QuoteActionItem[],
    undeliveredInvoices: undeliveredInvoices.slice(0, 5),
    partiallyDeliveredInvoices: partiallyDeliveredInvoices.slice(0, 5),
    draftDeliveryNotes: (draftDeliveryNotesRes.data ?? []) as DeliveryNoteActionItem[],
    pendingInstruments: (instrumentsRes.data ?? []) as PendingInstrumentItem[],
  };
}

function toLocalDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
