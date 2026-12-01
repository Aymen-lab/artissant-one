import { supabase } from "@/integrations/supabase/client";
import {
  advanceRequestAmount,
  paymentState,
  type AdvanceRequestMode,
} from "@/features/payments/payment-states";
import { sumTnd } from "@/shared/lib/money";
import type { FulfilmentKind } from "@/features/quotes/quotes.api";

/** One accepted root quote on the Travaux board (prototype sales.js `#/travaux`). */
export type WorkJob = {
  id: string;
  number: string;
  project: string;
  customer: string;
  /** Contract TTC: the latest accepted amendment, else the root (prototype D.contract). */
  contract: number;
  workStatus: string;
  plannedDate: string | null;
  collected: number;
  pending: number;
  advanceRequested: number;
  /** Advances recorded and not rejected/voided (collected or pending). */
  advanceRecorded: number;
  fulfilment: { kind: FulfilmentKind; date: string } | null;
  invoice: { id: string; issued: boolean; rest: number } | null;
  openAmendment: boolean;
};

type PaymentLite = {
  id: string;
  amount: number;
  status: string | null;
  voided_at: string | null;
  payment_type: string;
  quote_id: string | null;
  invoice_id: string | null;
};

export async function fetchWorkJobs(companyId: string): Promise<WorkJob[]> {
  const { data: quotes, error } = await supabase
    .from("quotes")
    .select(
      "id, quote_number, project_name, project_label, total, current_contract_amount, work_status, planned_installation_date, advance_request_mode, advance_request_value, advance_request_amount, quote_type, customers(name)",
    )
    .eq("company_id", companyId)
    .eq("status", "accepted")
    .is("archived_at", null)
    .is("parent_quote_id", null)
    .order("updated_at", { ascending: false });
  if (error) throw error;
  const roots = (quotes ?? []).filter((q) => q.quote_type !== "amendment");
  if (!roots.length) return [];
  const ids = roots.map((q) => q.id);

  const [amendmentsRes, invoicesRes, fulfilmentsRes, quotePaymentsRes] = await Promise.all([
    supabase
      .from("quotes")
      .select("parent_quote_id")
      .in("parent_quote_id", ids)
      .eq("quote_type", "amendment")
      .in("status", ["draft", "sent", "follow_up"])
      .is("archived_at", null),
    supabase
      .from("invoices")
      .select("id, quote_id, issue_state, total")
      .in("quote_id", ids)
      .is("cancelled_at", null),
    supabase
      .from("quote_fulfilments")
      .select("root_quote_id, kind, business_date")
      .in("root_quote_id", ids)
      .is("voided_at", null),
    supabase
      .from("payments")
      .select("id, amount, status, voided_at, payment_type, quote_id, invoice_id")
      .in("quote_id", ids),
  ]);
  if (amendmentsRes.error) throw amendmentsRes.error;
  if (invoicesRes.error) throw invoicesRes.error;
  if (fulfilmentsRes.error) throw fulfilmentsRes.error;
  if (quotePaymentsRes.error) throw quotePaymentsRes.error;

  const invoices = invoicesRes.data ?? [];
  const invoiceIds = invoices.map((i) => i.id);
  const invoicePaymentsRes = invoiceIds.length
    ? await supabase
        .from("payments")
        .select("id, amount, status, voided_at, payment_type, quote_id, invoice_id")
        .in("invoice_id", invoiceIds)
    : { data: [] as PaymentLite[], error: null };
  if (invoicePaymentsRes.error) throw invoicePaymentsRes.error;

  const payments = new Map<string, PaymentLite>();
  for (const p of [...(quotePaymentsRes.data ?? []), ...(invoicePaymentsRes.data ?? [])])
    payments.set(p.id, p as PaymentLite);
  const openAmendments = new Set((amendmentsRes.data ?? []).map((a) => a.parent_quote_id));
  const invoiceByQuote = new Map(invoices.map((i) => [i.quote_id, i]));
  const fulfilmentByQuote = new Map(
    (fulfilmentsRes.data ?? []).map((f) => [f.root_quote_id, f] as const),
  );

  return roots.map((q) => {
    const invoice = invoiceByQuote.get(q.id) ?? null;
    const mine = [...payments.values()].filter(
      (p) => p.quote_id === q.id || (invoice && p.invoice_id === invoice.id),
    );
    const amounts = (state: string, list = mine) =>
      sumTnd(list.filter((p) => paymentState(p) === state).map((p) => p.amount));
    const contract = Number(
      invoice?.issue_state === "issued"
        ? invoice.total
        : (q.current_contract_amount ?? q.total ?? 0),
    );
    const collected = amounts("collected");
    const advances = mine.filter((p) => p.payment_type === "deposit");
    const fulfilment = fulfilmentByQuote.get(q.id);
    const customers = q.customers as { name: string } | null;
    return {
      id: q.id,
      number: q.quote_number,
      project: q.project_name || q.project_label || "",
      customer: customers?.name ?? "",
      contract,
      workStatus: q.work_status,
      plannedDate: q.planned_installation_date,
      collected,
      pending: amounts("pending"),
      advanceRequested: Number(
        q.advance_request_amount ??
          advanceRequestAmount({
            mode: (q.advance_request_mode ?? "none") as AdvanceRequestMode,
            value: Number(q.advance_request_value ?? 0),
            totalTtc: Number(q.total ?? 0),
          }),
      ),
      advanceRecorded: sumTnd([amounts("collected", advances), amounts("pending", advances)]),
      fulfilment: fulfilment
        ? { kind: fulfilment.kind as FulfilmentKind, date: fulfilment.business_date }
        : null,
      invoice: invoice
        ? {
            id: invoice.id,
            issued: invoice.issue_state === "issued",
            rest: Math.max(0, contract - collected),
          }
        : null,
      openAmendment: openAmendments.has(q.id),
    };
  });
}
