import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { sqlNull } from "@/integrations/supabase/rpc-args";
import { throwRpcError } from "@/shared/lib/rpc-errors";

/** Cheque and traite details (FR-037, D01.2). Required when the method starts pending. */
export type InstrumentDetails = {
  reference?: string;
  bank_name?: string;
  expected_collection_date?: string;
};

export type PaymentInput = InstrumentDetails & {
  invoiceId: string;
  amount: number;
  paid_at: string;
  method: string;
  notes: string;
  /** One id per user submission: a retried request returns the payment already recorded. */
  requestId?: string;
};

export type PaymentUpdateInput = Omit<
  PaymentInput,
  "invoiceId" | "requestId" | keyof InstrumentDetails
> & {
  id: string;
};

export type QuoteDepositInput = InstrumentDetails & {
  quoteId: string;
  amount: number;
  paid_at: string;
  method: string;
  notes: string;
  requestId?: string;
};

const instrumentArgs = (input: InstrumentDetails) => ({
  p_reference: input.reference?.trim() || undefined,
  p_bank_name: input.bank_name?.trim() || undefined,
  p_expected_collection_date: input.expected_collection_date || undefined,
});

/** Record an advance on accepted work. Cheques and traites start pending (Phase 3, T064). */
export async function recordQuoteDeposit(input: QuoteDepositInput) {
  const { data, error } = await supabase.rpc("record_quote_deposit", {
    p_quote_id: input.quoteId,
    p_amount: input.amount,
    p_paid_at: input.paid_at,
    p_method: sqlNull(input.method || null),
    p_notes: input.notes || undefined,
    ...instrumentArgs(input),
    p_request_id: input.requestId,
  });
  if (error) throwRpcError(error);
  if (!data) throw new Error("Impossible d'enregistrer l'acompte");
  return data;
}

export async function fetchQuoteDeposits(quoteId: string) {
  const { data, error } = await supabase
    .from("payments")
    .select("*")
    .eq("quote_id", quoteId)
    .eq("payment_type", "deposit")
    .order("paid_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

/** Record a payment on an invoice. Cheques and traites start pending. */
export async function createPayment(input: PaymentInput) {
  const { error } = await supabase.rpc("create_payment", {
    p_invoice_id: input.invoiceId,
    p_amount: input.amount,
    p_paid_at: input.paid_at,
    p_method: input.method || undefined,
    p_notes: input.notes || undefined,
    ...instrumentArgs(input),
    p_request_id: input.requestId,
  });
  if (error) throwRpcError(error);
}

/** Edit a pending cheque or traite. Collected payments are corrected with reversePayment(). */
export async function updatePayment(input: PaymentUpdateInput) {
  const { error } = await supabase.rpc("update_payment", {
    p_payment_id: input.id,
    p_amount: input.amount,
    p_paid_at: input.paid_at,
    p_method: input.method || undefined,
    p_notes: input.notes || undefined,
  });
  if (error) throwRpcError(error);
}

export async function confirmPaymentCollection(paymentId: string, collectedAt?: string) {
  const { data, error } = await supabase.rpc("confirm_payment_collection", {
    p_payment_id: paymentId,
    p_collected_at: collectedAt || undefined,
  });
  if (error) throwRpcError(error);
  return data;
}

export async function rejectPayment(paymentId: string, reason?: string, rejectedAt?: string) {
  const { data, error } = await supabase.rpc("reject_payment", {
    p_payment_id: paymentId,
    p_rejected_at: rejectedAt || undefined,
    p_reason: reason?.trim() || undefined,
  });
  if (error) throwRpcError(error);
  return data;
}

/**
 * Undo an incorrect collection confirmation of a cheque or traite: it goes back to pending.
 * Not a refund and not a correction (reversePayment); the database refuses allocated or corrected
 * entries.
 */
export async function revertPaymentCollection(paymentId: string, reason: string) {
  const { data, error } = await supabase.rpc("revert_payment_collection", {
    p_payment_id: paymentId,
    p_reason: reason.trim(),
  });
  if (error) throwRpcError(error);
  return data;
}

/** Close the "rejet" action of a rejected cheque or traite; the debt itself stays open. */
export async function markRejectedPaymentHandled(paymentId: string, note?: string) {
  const { data, error } = await supabase.rpc("mark_rejected_payment_handled", {
    p_payment_id: paymentId,
    p_note: note?.trim() || undefined,
  });
  if (error) throwRpcError(error);
  return data;
}

/** Collected advances among `paymentIds` already allocated to an issued invoice. */
export async function fetchIssuedAllocations(paymentIds: string[]): Promise<Set<string>> {
  const { data, error } = await supabase
    .from("invoice_advance_allocations")
    .select("payment_id, invoices!inner(issue_state, cancelled_at)")
    .in("payment_id", paymentIds)
    .eq("invoices.issue_state", "issued")
    .is("invoices.cancelled_at", null);
  if (error) throw error;
  return new Set((data ?? []).map((r) => r.payment_id));
}

/** Void a pending entry recorded by mistake (FR-058). */
export async function voidPayment(paymentId: string, reason?: string) {
  const { data, error } = await supabase.rpc("void_payment", {
    p_payment_id: paymentId,
    p_reason: reason?.trim() || undefined,
  });
  if (error) throwRpcError(error);
  if (!data) throw new Error("Impossible d'annuler le paiement");
  return data;
}

export type PaymentReplacement = InstrumentDetails & {
  amount: number;
  method?: string;
  paid_at?: string;
  notes?: string;
};

/** Correct a collected entry: linked reversal plus optional replacement. Never a refund (FR-057). */
export async function reversePayment(
  paymentId: string,
  reason: string,
  replacement?: PaymentReplacement,
) {
  const { data, error } = await supabase.rpc("reverse_payment", {
    p_payment_id: paymentId,
    p_reason: reason.trim(),
    p_replacement: replacement ? (replacement as unknown as Json) : undefined,
  });
  if (error) throwRpcError(error);
  return data;
}

/** The replacement entry `reverse_payment` linked to a corrected payment, if any. */
export async function fetchReplacementPayment(paymentId: string) {
  const { data, error } = await supabase
    .from("payments")
    .select("id, status")
    .eq("replacement_of_payment_id", paymentId)
    .order("recorded_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** Header of the payment drawer (customer and document number) when the caller does not pass it. */
export async function fetchPaymentTarget(
  target: { kind: "invoice"; id: string } | { kind: "quote"; id: string },
): Promise<{ customer: string; doc: string | null; total: number | null }> {
  if (target.kind === "invoice") {
    const { data, error } = await supabase
      .from("invoices")
      .select("invoice_number, total, customers(name)")
      .eq("id", target.id)
      .maybeSingle();
    if (error) throw error;
    const row = data as unknown as {
      invoice_number: string | null;
      total: number | null;
      customers: { name: string } | null;
    } | null;
    return {
      customer: row?.customers?.name ?? "",
      doc: row?.invoice_number ?? null,
      total: row?.total ?? null,
    };
  }
  const { data, error } = await supabase
    .from("quotes")
    .select("quote_number, total, current_contract_amount, customers(name)")
    .eq("id", target.id)
    .maybeSingle();
  if (error) throw error;
  const row = data as unknown as {
    quote_number: string;
    total: number | null;
    current_contract_amount: number | null;
    customers: { name: string } | null;
  } | null;
  return {
    customer: row?.customers?.name ?? "",
    doc: row?.quote_number ?? null,
    total: row ? Number(row.current_contract_amount ?? row.total ?? 0) : null,
  };
}

/** @deprecated Payments are never deleted: void a pending entry or reverse a collected one. */
export async function deletePayment(_paymentId: string): Promise<never> {
  throw new Error("Use voidPayment() or reversePayment(): payments are never deleted");
}
