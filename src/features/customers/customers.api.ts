import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import type { Customer, CustomerFormValues, CustomerWorkspace } from "./customers.types";

type CustomerInsertRow = Database["public"]["Tables"]["customers"]["Insert"];

/** List all customers for a company, newest first. */
export async function fetchCustomers(companyId: string): Promise<Customer[]> {
  const { data } = await supabase
    .from("customers")
    .select("*")
    .eq("company_id", companyId)
    .order("created_at", { ascending: false });
  return (data ?? []) as Customer[];
}

/** Insert a new customer or update an existing one. */
export async function saveCustomer(params: {
  companyId: string;
  values: CustomerFormValues;
  editingId?: string;
}) {
  // status/risk_level are free-form strings in the form; cast to the DB enum
  // types at the Supabase boundary (preserves prior `as any` behavior).
  const payload = { ...params.values, company_id: params.companyId } as CustomerInsertRow;
  return params.editingId
    ? supabase.from("customers").update(payload).eq("id", params.editingId)
    : supabase.from("customers").insert(payload);
}

export async function deleteCustomer(customerId: string) {
  return supabase.from("customers").delete().eq("id", customerId);
}

/** Aggregate workspace (customer + related quotes, invoices, payments) for the detail page. */
export async function fetchCustomerWorkspace(customerId: string): Promise<CustomerWorkspace> {
  const [{ data: customer }, { data: quotes }, { data: invoices }, { data: payments }] =
    await Promise.all([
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
      supabase
        .from("payments")
        .select("*, invoices!inner(customer_id, invoice_number)")
        .eq("invoices.customer_id", customerId)
        .order("paid_at", { ascending: false })
        .limit(20),
    ]);

  return {
    customer: (customer as Customer) ?? null,
    quotes: quotes ?? [],
    invoices: invoices ?? [],
    payments: (payments ?? []) as CustomerWorkspace["payments"],
  };
}
