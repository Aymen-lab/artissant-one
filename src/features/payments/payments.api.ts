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
};

export type PaymentUpdateInput = Omit<PaymentInput, "invoiceId" | keyof InstrumentDetails> & {
  id: string;
};

export type QuoteDepositInput = InstrumentDetails & {
  quoteId: string;
  amount: number;
  paid_at: string;
  method: string;
  notes: string;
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

/** @deprecated Payments are never deleted: void a pending entry or reverse a collected one. */
export async function deletePayment(_paymentId: string): Promise<never> {
  throw new Error("Use voidPayment() or reversePayment(): payments are never deleted");
}
