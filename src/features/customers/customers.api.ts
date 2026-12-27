import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { throwRpcError } from "@/shared/lib/rpc-errors";
import type {
  Customer,
  CustomerDuplicate,
  CustomerFormValues,
  CustomerInvoiceFigures,
  CustomerPayment,
  CustomerQuoteFigures,
  CustomerPaymentFigures,
  CustomerWorkspace,
  SaveCustomerResult,
} from "./customers.types";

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

/** Raised by saveCustomer() when likely duplicates exist and the caller did not ask for the result. */
class CustomerDuplicateError extends Error {
  constructor(readonly duplicates: CustomerDuplicate[]) {
    super(
      `Un client semblable existe déjà (${duplicates.map((d) => d.name).join(", ")}). ` +
        "Vérifiez le téléphone ou le matricule fiscal.",
    );
    this.name = "CustomerDuplicateError";
  }
}

function toSaveResult(data: unknown): SaveCustomerResult {
  const result = (data ?? {}) as { id?: string; duplicates?: CustomerDuplicate[] };
  if (result.duplicates) return { status: "duplicates", duplicates: result.duplicates };
  if (!result.id) throw new Error("Impossible d'enregistrer le client.");
  return { status: "saved", id: result.id };
}

/**
 * Create or update a customer through the role-checked RPCs (T019, T035).
 * The RPC returns {id}, or {duplicates} without writing anything when likely duplicates exist (FR-005).
 * - `allowDuplicate: true` records an explicit "distinct customer" override.
 * - `onDuplicate: "return"` resolves with the discriminated result so the form can show the warning;
 *   by default a duplicate is thrown as CustomerDuplicateError, so callers that only await the save
 *   never treat a refused write as saved.
 */
export async function saveCustomer(params: {
  companyId: string;
  values: CustomerFormValues;
  editingId?: string;
  allowDuplicate?: boolean;
  onDuplicate: "return";
}): Promise<SaveCustomerResult>;
export async function saveCustomer(params: {
  companyId: string;
  values: CustomerFormValues;
  editingId?: string;
  allowDuplicate?: boolean;
  onDuplicate?: "throw";
}): Promise<{ status: "saved"; id: string }>;
export async function saveCustomer(params: {
  companyId: string;
  values: CustomerFormValues;
  editingId?: string;
  allowDuplicate?: boolean;
  onDuplicate?: "return" | "throw";
}): Promise<SaveCustomerResult> {
  const payload = params.values as unknown as Json;
  const allow = params.allowDuplicate ?? false;
  const { data, error } = params.editingId
    ? await supabase.rpc("update_customer", {
        p_customer_id: params.editingId,
        p_payload: payload,
        p_allow_duplicate: allow,
      })
    : await supabase.rpc("create_customer", { p_payload: payload, p_allow_duplicate: allow });
  if (error) throwRpcError(error);
  const result = toSaveResult(data);
  if (result.status === "duplicates" && params.onDuplicate !== "return") {
    throw new CustomerDuplicateError(result.duplicates);
  }
  return result;
}

/** Confirm the type of a historical customer (required before the first fiscal issue, T039). */
export async function confirmCustomerType(customerId: string, type: "particulier" | "entreprise") {
  const { error } = await supabase.rpc("confirm_customer_type", {
    p_customer_id: customerId,
    p_customer_type: type,
  });
  if (error) throwRpcError(error);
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

/** Bring an archived customer back to the active list (FR-006, D11.6). */
export async function restoreCustomer(customerId: string): Promise<string> {
  const { data, error } = await supabase.rpc("restore_customer", { p_customer_id: customerId });
  if (error) throwRpcError(error);
  return data as string;
}

/** Quote, invoice and payment fields behind the Clients list columns (Devis, Reste à payer). */
export async function fetchCustomerListFigures(companyId: string): Promise<{
  quotes: CustomerQuoteFigures[];
  invoices: CustomerInvoiceFigures[];
  payments: CustomerPaymentFigures[];
}> {
  const [quotesRes, invoicesRes, paymentsRes] = await Promise.all([
    supabase
      .from("quotes")
      .select(
        "id, customer_id, status, total, current_contract_amount, parent_quote_id, quote_type, work_status, advance_request_amount, advance_due_date, balance_due_date",
      )
      .eq("company_id", companyId)
      .is("archived_at", null),
    supabase
      .from("invoices")
      .select(
        "id, quote_id, customer_id, status, total, paid, balance, due_date, cancelled_at, created_at, issue_state",
      )
      .eq("company_id", companyId)
      .is("cancelled_at", null),
    supabase
      .from("payments")
      .select("customer_id, quote_id, invoice_id, amount, status, voided_at, payment_type")
      .eq("company_id", companyId),
  ]);
  if (quotesRes.error) throw quotesRes.error;
  if (invoicesRes.error) throw invoicesRes.error;
  if (paymentsRes.error) throw paymentsRes.error;
  return {
    // advance_due_date / balance_due_date are not in the generated types yet.
    quotes: (quotesRes.data ?? []) as unknown as CustomerQuoteFigures[],
    invoices: invoicesRes.data ?? [],
    payments: paymentsRes.data ?? [],
  };
}

/** Aggregate workspace (customer + related quotes, invoices, payments) for the detail page. */
export async function fetchCustomerWorkspace(customerId: string): Promise<CustomerWorkspace> {
  const [customerRes, quotesRes, invoicesRes, paymentsRes, refundsRes] = await Promise.all([
    supabase.from("customers").select("*").eq("id", customerId).maybeSingle(),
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
      .select("*, invoices(invoice_number), quotes(quote_number)")
      .eq("customer_id", customerId)
      .order("paid_at", { ascending: false }),
    supabase
      .from("customer_refunds")
      .select("root_quote_id, amount, status")
      .eq("customer_id", customerId),
  ]);

  if (customerRes.error) throw customerRes.error;
  if (quotesRes.error) throw quotesRes.error;
  if (invoicesRes.error) throw invoicesRes.error;
  if (paymentsRes.error) throw paymentsRes.error;
  if (refundsRes.error) throw refundsRes.error;

  return {
    customer: (customerRes.data as Customer | null) ?? null,
    quotes: quotesRes.data ?? [],
    invoices: invoicesRes.data ?? [],
    payments: (paymentsRes.data ?? []) as unknown as CustomerPayment[],
    refunds: refundsRes.data ?? [],
  };
}
