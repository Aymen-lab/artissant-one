import { supabase } from "@/integrations/supabase/client";
import { fetchQuoteDeliveryNotes } from "@/features/delivery-notes/delivery-notes.api";
import type { InvoiceLineSnapshot, InvoiceListItem } from "./invoices.types";

/** List all invoices for a company (with customer summary), newest first. */
export async function fetchInvoices(companyId: string): Promise<InvoiceListItem[]> {
  const { data: invoices, error } = await supabase
    .from("invoices")
    .select("*")
    .eq("company_id", companyId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  const rows = invoices ?? [];
  if (!rows.length) return [];

  const customerIds = [
    ...new Set(
      rows.map((invoice) => invoice.customer_id).filter((id): id is string => Boolean(id)),
    ),
  ];
  const quoteIds = [
    ...new Set(rows.map((invoice) => invoice.quote_id).filter((id): id is string => Boolean(id))),
  ];
  const [customersRes, quotesRes] = await Promise.all([
    customerIds.length
      ? supabase.from("customers").select("id, name, phone, whatsapp").in("id", customerIds)
      : Promise.resolve({ data: [], error: null }),
    quoteIds.length
      ? supabase.from("quotes").select("id, quote_number, project_name").in("id", quoteIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (customersRes.error) throw customersRes.error;
  if (quotesRes.error) throw quotesRes.error;

  const customersById = new Map(
    (customersRes.data ?? []).map((customer) => [customer.id, customer]),
  );
  const quotesById = new Map((quotesRes.data ?? []).map((quote) => [quote.id, quote]));

  return rows.map((invoice) => ({
    ...invoice,
    customers: customersById.get(invoice.customer_id) ?? null,
    quotes: invoice.quote_id ? (quotesById.get(invoice.quote_id) ?? null) : null,
  })) as InvoiceListItem[];
}

export async function fetchInvoiceKpis(companyId: string) {
  const now = new Date();
  const firstDay = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
  const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1).toISOString().slice(0, 10);

  const { data, error } = await supabase
    .from("payments")
    .select("amount, paid_at, payment_type, voided_at")
    .eq("company_id", companyId)
    .gte("paid_at", firstDay)
    .lt("paid_at", nextMonth)
    .is("voided_at", null);

  if (error) throw error;

  return {
    collectedThisMonth: (data ?? []).reduce((sum, payment) => sum + Number(payment.amount || 0), 0),
  };
}

export async function cancelInvoice(id: string, reason?: string) {
  const { data, error } = await supabase.rpc("cancel_invoice", {
    p_invoice_id: id,
    p_reason: reason?.trim() || undefined,
  });
  if (error) throw error;
  if (!data) throw new Error("Failed to cancel invoice");
  return data;
}

/** Aggregate detail (invoice + payments + recent follow-ups + company) for one invoice. */
export async function fetchInvoiceDetail(invoiceId: string, companyId: string) {
  const [invoiceRes, paymentsRes, followupsRes, companyRes, linesRes] = await Promise.all([
    supabase.from("invoices").select("*").eq("id", invoiceId).eq("company_id", companyId).single(),
    supabase
      .from("payments")
      .select("*")
      .eq("invoice_id", invoiceId)
      .order("paid_at", { ascending: false }),
    supabase
      .from("follow_ups")
      .select("*")
      .eq("invoice_id", invoiceId)
      .order("created_at", { ascending: false })
      .limit(5),
    supabase.from("companies").select("*").eq("id", companyId).single(),
    supabase
      .from("invoice_lines")
      .select("*")
      .eq("invoice_id", invoiceId)
      .order("position", { ascending: true }),
  ]);

  if (invoiceRes.error) throw invoiceRes.error;
  if (paymentsRes.error) throw paymentsRes.error;
  if (followupsRes.error) throw followupsRes.error;
  if (companyRes.error) throw companyRes.error;

  const invoice = invoiceRes.data;
  const [customerRes, quoteRes] = await Promise.all([
    supabase
      .from("customers")
      .select("id, name, phone, whatsapp, address")
      .eq("id", invoice.customer_id)
      .maybeSingle(),
    invoice.quote_id
      ? supabase.from("quotes").select("*").eq("id", invoice.quote_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);

  if (customerRes.error) throw customerRes.error;
  if (quoteRes.error) throw quoteRes.error;

  let quoteLines: any[] = [];
  if (quoteRes.data?.id) {
    const { data: lines, error: linesError } = await supabase
      .from("quote_lines")
      .select("*")
      .eq("quote_id", quoteRes.data.id)
      .order("position", { ascending: true });
    if (linesError) throw linesError;
    quoteLines = lines ?? [];
  }

  let deposits: any[] = [];
  let deliveryNotes: any[] = [];
  if (invoice.quote_id) {
    const depositsRes = await supabase
      .from("payments")
      .select("*")
      .eq("quote_id", invoice.quote_id)
      .eq("payment_type", "deposit")
      .order("paid_at", { ascending: false });
    if (depositsRes.error) throw depositsRes.error;
    deposits = depositsRes.data ?? [];

    try {
      deliveryNotes = await fetchQuoteDeliveryNotes(invoice.quote_id);
    } catch {
      deliveryNotes = [];
    }
  }

  return {
    inv: {
      ...invoice,
      customers: customerRes.data,
      quotes: quoteRes.data
        ? {
            ...quoteRes.data,
            quote_lines: quoteLines,
          }
        : null,
    },
    payments: paymentsRes.data ?? [],
    deposits,
    followups: followupsRes.data ?? [],
    company: companyRes.data,
    deliveryNotes,
    invoiceLines: linesRes.error ? [] : (((linesRes.data ?? []) as InvoiceLineSnapshot[]) ?? []),
  };
}
