import { supabase } from "@/integrations/supabase/client";
import type { InvoiceListItem } from "./invoices.types";

/** List all invoices for a company (with customer summary), newest first. */
export async function fetchInvoices(companyId: string): Promise<InvoiceListItem[]> {
  const { data, error } = await supabase
    .from("invoices")
    .select("*, customers(name, phone)")
    .eq("company_id", companyId)
    .is("cancelled_at", null)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as InvoiceListItem[];
}

export async function cancelInvoice(id: string, reason?: string) {
  const { data, error } = await supabase.rpc("cancel_invoice", {
    p_invoice_id: id,
    p_reason: reason?.trim() || null,
  });
  if (error) throw error;
  if (!data) throw new Error("Failed to cancel invoice");
  return data;
}

/** Aggregate detail (invoice + payments + recent follow-ups + company) for one invoice. */
export async function fetchInvoiceDetail(invoiceId: string, companyId: string) {
  const [invoiceRes, paymentsRes, followupsRes, companyRes] = await Promise.all([
    supabase
      .from("invoices")
      .select(
        "*, customers(name, phone, whatsapp, address), quotes(quote_number, subtotal, discount, transport, installation, tax_rate, tax_amount, total, quote_lines(*))",
      )
      .eq("id", invoiceId)
      .single(),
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
  ]);

  if (invoiceRes.error) throw invoiceRes.error;
  if (paymentsRes.error) throw paymentsRes.error;
  if (followupsRes.error) throw followupsRes.error;
  if (companyRes.error) throw companyRes.error;

  return {
    inv: invoiceRes.data,
    payments: paymentsRes.data ?? [],
    followups: followupsRes.data ?? [],
    company: companyRes.data,
  };
}
