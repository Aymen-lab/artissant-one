import { supabase } from "@/integrations/supabase/client";

/** Company-wide payment row for the Paiements page (prototype finance.js `#/paiements`). */
export type PaymentRow = {
  id: string;
  amount: number;
  method: string | null;
  status: string | null;
  payment_type: string | null;
  paid_at: string;
  notes: string | null;
  void_reason: string | null;
  expected_collection_date: string | null;
  collected_at: string | null;
  reference: string | null;
  bank_name: string | null;
  rejection_reason: string | null;
  voided_at: string | null;
  rejection_handled_at: string | null;
  replacement_of_payment_id: string | null;
  reversal_of_payment_id: string | null;
  invoice_id: string | null;
  quote_id: string | null;
  customer: string;
  invoiceNumber: string | null;
  quoteNumber: string | null;
};

export async function fetchCompanyPayments(companyId: string): Promise<PaymentRow[]> {
  const { data, error } = await supabase
    .from("payments")
    .select(
      "id, amount, method, status, payment_type, paid_at, notes, void_reason, expected_collection_date, collected_at, reference, bank_name, rejection_reason, voided_at, rejection_handled_at, replacement_of_payment_id, reversal_of_payment_id, invoice_id, quote_id, customers(name), invoices(invoice_number), quotes(quote_number)",
    )
    .eq("company_id", companyId)
    .order("paid_at", { ascending: false })
    .limit(500);
  if (error) throw error;
  type Raw = Omit<PaymentRow, "customer" | "invoiceNumber" | "quoteNumber"> & {
    customers: { name: string } | null;
    invoices: { invoice_number: string | null } | null;
    quotes: { quote_number: string | null } | null;
  };
  return ((data ?? []) as unknown as Raw[]).map(({ customers, invoices, quotes, ...p }) => ({
    ...p,
    amount: Number(p.amount || 0),
    customer: customers?.name ?? "",
    invoiceNumber: invoices?.invoice_number ?? null,
    quoteNumber: quotes?.quote_number ?? null,
  }));
}
