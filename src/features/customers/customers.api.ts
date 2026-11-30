import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { throwRpcError } from "@/shared/lib/rpc-errors";
import type { Customer, CustomerFormValues, CustomerWorkspace } from "./customers.types";

/** List all ACTIVE customers for a company (excludes archived), newest first. */
export async function fetchCustomers(companyId: string): Promise<Customer[]> {
  const { data, error } = await supabase
    .from("customers")
    .select("*")
    .eq("company_id", companyId)
    .is("archived_at", null)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as Customer[];
}

/** Create or update a customer through the role-checked RPCs (T019/T026). Returns the customer id. */
export async function saveCustomer(params: {
  companyId: string;
  values: CustomerFormValues;
  editingId?: string;
}): Promise<string> {
  const payload = params.values as unknown as Json;
  const { data, error } = params.editingId
    ? await supabase.rpc("update_customer", { p_customer_id: params.editingId, p_payload: payload })
    : await supabase.rpc("create_customer", { p_payload: payload });
  if (error) throwRpcError(error);
  return data as string;
}

/** Archive a customer instead of deleting it. */
export async function archiveCustomer(customerId: string, reason?: string) {
  const { data, error } = await supabase.rpc("archive_customer", {
    p_customer_id: customerId,
    p_reason: reason?.trim() || undefined,
  });
  if (error) throwRpcError(error);
  if (!data) throw new Error("Failed to archive customer");
  return data;
}

/** @deprecated Use archiveCustomer() instead. */
export async function deleteCustomer(customerId: string) {
  throw new Error("Use archiveCustomer() to archive a customer instead of deleting it");
}

/** Aggregate workspace (customer + related quotes, invoices, payments) for the detail page. */
export async function fetchCustomerWorkspace(customerId: string): Promise<CustomerWorkspace> {
  const [customerRes, quotesRes, invoicesRes, paymentsRes, deliveryNotesRes] = await Promise.all([
    supabase.from("customers").select("*").eq("id", customerId).single(),
    supabase
      .from("quotes")
      .select("*")
      .eq("customer_id", customerId)
      .is("archived_at", null)
      .order("created_at", { ascending: false }),
    supabase
      .from("invoices")
      .select("*")
      .eq("customer_id", customerId)
      .is("cancelled_at", null)
      .order("created_at", { ascending: false }),
    (supabase as any)
      .from("payments")
      .select("*, invoices(invoice_number)")
      .eq("customer_id", customerId)
      .is("voided_at", null)
      .order("paid_at", { ascending: false })
      .limit(20),
    (supabase as any)
      .from("delivery_notes")
      .select("*, invoices(invoice_number)")
      .eq("customer_id", customerId)
      .order("created_at", { ascending: false }),
  ]);

  if (customerRes.error) throw customerRes.error;
  if (quotesRes.error) throw quotesRes.error;
  if (invoicesRes.error) throw invoicesRes.error;
  if (paymentsRes.error) throw paymentsRes.error;
  if (deliveryNotesRes.error) throw deliveryNotesRes.error;

  return {
    customer: (customerRes.data as Customer) ?? null,
    quotes: quotesRes.data ?? [],
    invoices: invoicesRes.data ?? [],
    payments: (paymentsRes.data ?? []) as CustomerWorkspace["payments"],
    deliveryNotes: deliveryNotesRes.data ?? [],
  };
}
