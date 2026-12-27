import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { fetchQuoteDeliveryNotes } from "@/features/delivery-notes/delivery-notes.api";
import { sumTnd } from "@/shared/lib/money";
import { fetchCurrentScopeQuoteId } from "@/features/quotes/quotes.api";
import { saveCustomer } from "@/features/customers/customers.api";
import type { CustomerFormValues } from "@/features/customers/customers.types";
import type { InvoicePaymentLike } from "./invoice-domain";
import type { InvoiceLineSnapshot, InvoiceListItem } from "./invoices.types";

const PAYMENT_FIELDS = "id, amount, status, voided_at, payment_type, invoice_id, quote_id";

/** List all invoices for a company (with customer summary and payment states), newest first. */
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
  const empty = Promise.resolve({ data: [], error: null });
  const [customersRes, quotesRes, paymentsRes, depositsRes] = await Promise.all([
    customerIds.length
      ? supabase.from("customers").select("id, name, phone, whatsapp").in("id", customerIds)
      : empty,
    quoteIds.length
      ? supabase
          .from("quotes")
          .select("id, quote_number, project_name, total, current_contract_amount")
          .in("id", quoteIds)
      : empty,
    supabase
      .from("payments")
      .select(PAYMENT_FIELDS)
      .in(
        "invoice_id",
        rows.map((r) => r.id),
      ),
    quoteIds.length
      ? supabase
          .from("payments")
          .select(PAYMENT_FIELDS)
          .in("quote_id", quoteIds)
          .eq("payment_type", "deposit")
      : empty,
  ]);

  if (customersRes.error) throw customersRes.error;
  if (quotesRes.error) throw quotesRes.error;
  if (paymentsRes.error) throw paymentsRes.error;
  if (depositsRes.error) throw depositsRes.error;

  type Pay = { invoice_id: string | null; quote_id: string | null } & InvoicePaymentLike;
  const customersById = new Map(
    (customersRes.data ?? []).map((customer) => [customer.id, customer]),
  );
  const quotesById = new Map((quotesRes.data ?? []).map((quote) => [quote.id, quote]));
  const payments = (paymentsRes.data ?? []) as Pay[];
  const deposits = (depositsRes.data ?? []) as Pay[];

  return rows.map((invoice) => ({
    ...invoice,
    customers: customersById.get(invoice.customer_id) ?? null,
    quotes: invoice.quote_id ? (quotesById.get(invoice.quote_id) ?? null) : null,
    payments: payments.filter((p) => p.invoice_id === invoice.id),
    deposits: invoice.quote_id ? deposits.filter((p) => p.quote_id === invoice.quote_id) : [],
  })) as InvoiceListItem[];
}

const localIso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Money actually collected this month (collection date; legacy rows fall back to paid_at). */
export async function fetchInvoiceKpis(companyId: string) {
  const now = new Date();
  const firstDay = localIso(new Date(now.getFullYear(), now.getMonth(), 1));
  const nextMonth = localIso(new Date(now.getFullYear(), now.getMonth() + 1, 1));

  const { data, error } = await supabase
    .from("payments")
    .select("amount, paid_at, collected_at, status, voided_at")
    .eq("company_id", companyId)
    .eq("status", "collected")
    .or(`collected_at.gte.${firstDay},paid_at.gte.${firstDay}`);

  if (error) throw error;

  return {
    collectedThisMonth: sumTnd(
      (data ?? [])
        .filter((p) => {
          const day = (p.collected_at ?? p.paid_at ?? "").slice(0, 10);
          return day >= firstDay && day < nextMonth;
        })
        .map((p) => p.amount),
    ),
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

export class InvoiceIssueError extends Error {
  constructor(
    message: string,
    readonly code: string | null,
    readonly missing: string[],
  ) {
    super(message);
  }
}

/**
 * Issue a draft: FAC number, frozen snapshots, collected advances applied once (T083).
 * Refusals keep their DETAIL code; fiscal readiness returns the missing field keys.
 */
export async function issueInvoice(invoiceId: string, earlyInvoicingConfirmed: boolean) {
  const { data, error } = await supabase.rpc("issue_invoice", {
    p_invoice_id: invoiceId,
    p_early_invoicing_confirmed: earlyInvoicingConfirmed,
  });
  if (error) {
    const missing =
      error.details === "fiscal_readiness_incomplete" && error.hint ? error.hint.split(",") : [];
    throw new InvoiceIssueError(error.message, error.details ?? null, missing);
  }
  return data;
}

/**
 * Complete the customer's MF (and legal name) from the issue drawer. `update_customer` only writes
 * the keys present in the payload; a duplicate MF is refused (CustomerDuplicateError).
 */
export async function completeCustomerFiscal(
  companyId: string,
  customerId: string,
  fields: { tax_id: string; legal_name?: string },
) {
  const values = {
    tax_id: fields.tax_id.trim(),
    ...(fields.legal_name?.trim() ? { legal_name: fields.legal_name.trim() } : {}),
  };
  await saveCustomer({
    companyId,
    editingId: customerId,
    values: values as unknown as CustomerFormValues,
  });
}

export type InvoiceScopeQuote = {
  id: string;
  quote_number: string;
  project_name: string | null;
  project_label: string | null;
  installation_address: string | null;
  subtotal: number;
  discount: number;
  transport: number;
  installation: number;
  tax_base: number | null;
  tax_rate: number;
  tax_amount: number;
  fodec_rate: number;
  fodec_amount: number;
  total: number;
  conditions: string | null;
  notes: string | null;
  customer_notes: string | null;
};

/** Aggregate detail for one invoice: payments, advances, follow-ups, company, lines and links. */
export async function fetchInvoiceDetail(invoiceId: string, companyId: string) {
  const [invoiceRes, paymentsRes, followupsRes, companyRes, linesRes, allocationsRes] =
    await Promise.all([
      supabase
        .from("invoices")
        .select("*")
        .eq("id", invoiceId)
        .eq("company_id", companyId)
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
      supabase
        .from("invoice_lines")
        .select("*")
        .eq("invoice_id", invoiceId)
        .order("position", { ascending: true }),
      supabase
        .from("invoice_advance_allocations")
        .select("amount, source")
        .eq("invoice_id", invoiceId),
    ]);

  if (invoiceRes.error) throw invoiceRes.error;
  if (paymentsRes.error) throw paymentsRes.error;
  if (followupsRes.error) throw followupsRes.error;
  if (companyRes.error) throw companyRes.error;
  if (allocationsRes.error) throw allocationsRes.error;

  const invoice = invoiceRes.data;
  // Advances deducted by issue_invoice (source "issue", released or not): part of the
  // issued document. Allocations made later are payment status, not document content.
  const issuedAdvances =
    invoice.issue_state === "issued" && invoice.issued_at
      ? (allocationsRes.data ?? [])
          .filter((a) => a.source === "issue")
          .reduce((sum, a) => sum + Number(a.amount || 0), 0)
      : null;
  const rootId = invoice.quote_id;
  const [customerRes, quoteRes, depositsRes, amendmentsRes, scopeId] = await Promise.all([
    supabase
      .from("customers")
      .select(
        "id, name, phone, whatsapp, email, address, billing_address, customer_type, legal_name, tax_id",
      )
      .eq("id", invoice.customer_id)
      .maybeSingle(),
    rootId
      ? supabase.from("quotes").select("*").eq("id", rootId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    rootId
      ? supabase
          .from("payments")
          .select("*")
          .eq("quote_id", rootId)
          .eq("payment_type", "deposit")
          .order("paid_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    rootId
      ? supabase
          .from("quotes")
          .select("id, quote_number, status, total, archived_at, created_at")
          .eq("parent_quote_id", rootId)
          .eq("quote_type", "amendment")
          .order("created_at", { ascending: true })
      : Promise.resolve({ data: [], error: null }),
    rootId ? fetchCurrentScopeQuoteId(rootId).catch(() => rootId) : Promise.resolve(null),
  ]);

  if (customerRes.error) throw customerRes.error;
  if (quoteRes.error) throw quoteRes.error;
  if (depositsRes.error) throw depositsRes.error;
  if (amendmentsRes.error) throw amendmentsRes.error;

  // Lines and totals of the current agreed scope (latest accepted amendment, else the root): the
  // draft preview; issued invoices print their frozen invoice_lines.
  let scope: InvoiceScopeQuote | null = null;
  let scopeLines: Database["public"]["Tables"]["quote_lines"]["Row"][] = [];
  if (scopeId) {
    const [scopeRes, scopeLinesRes] = await Promise.all([
      scopeId === rootId
        ? Promise.resolve({ data: quoteRes.data, error: null })
        : supabase.from("quotes").select("*").eq("id", scopeId).maybeSingle(),
      supabase
        .from("quote_lines")
        .select("*")
        .eq("quote_id", scopeId)
        .order("position", { ascending: true }),
    ]);
    if (scopeRes.error) throw scopeRes.error;
    if (scopeLinesRes.error) throw scopeLinesRes.error;
    scope = (scopeRes.data as InvoiceScopeQuote | null) ?? null;
    scopeLines = scopeLinesRes.data ?? [];
  }

  let deliveryNotes: Awaited<ReturnType<typeof fetchQuoteDeliveryNotes>> = [];
  if (rootId) {
    try {
      deliveryNotes = await fetchQuoteDeliveryNotes(rootId);
    } catch {
      deliveryNotes = [];
    }
  }

  // Follow-ups logged on the root quote before the invoice was issued stay in its history.
  let followups = followupsRes.data ?? [];
  if (rootId) {
    const { data: quoteFollowups, error } = await supabase
      .from("follow_ups")
      .select("*")
      .eq("quote_id", rootId)
      .is("invoice_id", null)
      .order("created_at", { ascending: false })
      .limit(5);
    if (error) throw error;
    followups = [...followups, ...(quoteFollowups ?? [])]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 5);
  }

  return {
    inv: { ...invoice, customers: customerRes.data, quotes: quoteRes.data },
    payments: paymentsRes.data ?? [],
    deposits: depositsRes.data ?? [],
    issuedAdvances,
    followups,
    company: companyRes.data,
    deliveryNotes,
    amendments: (amendmentsRes.data ?? []).filter((a) => !a.archived_at),
    scope,
    scopeLines,
    invoiceLines: linesRes.error ? [] : ((linesRes.data ?? []) as InvoiceLineSnapshot[]),
  };
}

export type InvoiceDetail = Awaited<ReturnType<typeof fetchInvoiceDetail>>;
