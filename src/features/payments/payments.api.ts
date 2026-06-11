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

export async function createPayment(input: PaymentInput) {
  return supabase.from("payments").insert({
    invoice_id: input.invoiceId,
    amount: input.amount,
    paid_at: input.paid_at,
    method: input.method,
    notes: input.notes,
  });
}

export async function updatePayment(input: PaymentUpdateInput) {
  return supabase
    .from("payments")
    .update({
      amount: input.amount,
      paid_at: input.paid_at,
      method: input.method,
      notes: input.notes,
    })
    .eq("id", input.id);
}

export async function deletePayment(paymentId: string) {
  return supabase.from("payments").delete().eq("id", paymentId);
}
