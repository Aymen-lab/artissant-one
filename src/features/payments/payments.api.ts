import { supabase } from "@/integrations/supabase/client";

export type PaymentInput = {
  invoiceId: string;
  amount: number;
  paid_at: string;
  method: string;
  notes: string;
};

export type PaymentUpdateInput = Omit<PaymentInput, "invoiceId"> & {
  id: string;
};

/** Create a payment for an invoice (calls RPC to trigger recalculation). */
export async function createPayment(input: PaymentInput) {
  const { error } = await supabase.rpc("create_payment", {
    p_invoice_id: input.invoiceId,
    p_amount: input.amount,
    p_paid_at: input.paid_at,
    p_method: input.method || null,
    p_notes: input.notes || null,
  });
  if (error) throw error;
}

/** Update a payment (NOT voided). Voiding must use voidPayment() RPC. */
export async function updatePayment(input: PaymentUpdateInput) {
  const { error } = await supabase.rpc("update_payment", {
    p_payment_id: input.id,
    p_amount: input.amount,
    p_paid_at: input.paid_at,
    p_method: input.method || null,
    p_notes: input.notes || null,
  });
  if (error) throw error;
}

/** Void a payment instead of deleting it. */
export async function voidPayment(paymentId: string, reason?: string) {
  const { data, error } = await (supabase as any).rpc("void_payment", {
    p_payment_id: paymentId,
    p_reason: reason?.trim() || null,
  });
  if (error) throw error;
  if (!data) throw new Error("Failed to void payment");
  return data;
}

/** @deprecated Use voidPayment() instead. */
export async function deletePayment(paymentId: string) {
  throw new Error("Use voidPayment() to void a payment instead of deleting it");
}
