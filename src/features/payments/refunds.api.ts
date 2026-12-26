import { supabase } from "@/integrations/supabase/client";
import { throwRpcError } from "@/shared/lib/rpc-errors";
import type { SettlementRefund } from "./quote-settlement";

/** customer_refunds row (I2, D06.5): money paid back to the customer, separate from payments. */
export type RefundRow = SettlementRefund & {
  id: string;
  amount: number;
  status: "pending" | "completed" | "cancelled";
  reason: "overpayment" | "cancellation";
  method: string;
  reference: string | null;
  notes: string | null;
  completed_on: string | null;
  recorded_at: string;
  cancel_reason: string | null;
};

/** Server position of one job (refund_position): what can still be paid back. */
export type RefundPosition = {
  collected: number;
  pending: number;
  basis: number;
  refunded: number;
  refundable: number;
};

export async function fetchQuoteRefunds(rootQuoteId: string): Promise<RefundRow[]> {
  const { data, error } = await supabase
    .from("customer_refunds")
    .select(
      "id, amount, status, reason, method, reference, notes, completed_on, recorded_at, cancel_reason",
    )
    .eq("root_quote_id", rootQuoteId)
    .order("recorded_at", { ascending: true });
  if (error) throwRpcError(error);
  return (data ?? []) as RefundRow[];
}

export async function fetchRefundPosition(rootQuoteId: string): Promise<RefundPosition> {
  const { data, error } = await supabase.rpc("refund_position", { p_root_quote_id: rootQuoteId });
  if (error) throwRpcError(error);
  const row = (Array.isArray(data) ? data[0] : data) ?? {};
  const n = (k: keyof RefundPosition) => Number((row as Record<string, unknown>)[k] ?? 0);
  return {
    collected: n("collected"),
    pending: n("pending"),
    basis: n("basis"),
    refunded: n("refunded"),
    refundable: n("refundable"),
  };
}

export type RefundInput = {
  quoteId: string;
  amount: number;
  method: string;
  reference?: string;
  notes?: string;
  /** Set when the money has already been paid back; otherwise the refund stays pending. */
  completedOn?: string | null;
  requestId?: string;
};

export async function recordRefund(input: RefundInput) {
  const { data, error } = await supabase.rpc("record_refund", {
    p_root_quote_id: input.quoteId,
    p_amount: input.amount,
    p_method: input.method,
    p_reference: input.reference?.trim() || undefined,
    p_notes: input.notes?.trim() || undefined,
    p_completed_on: input.completedOn || undefined,
    p_request_id: input.requestId,
  });
  if (error) throwRpcError(error);
  return data;
}

export async function completeRefund(id: string, completedOn: string) {
  const { error } = await supabase.rpc("complete_refund", {
    p_refund_id: id,
    p_completed_on: completedOn,
  });
  if (error) throwRpcError(error);
}

export async function cancelRefund(id: string, reason: string) {
  const { error } = await supabase.rpc("cancel_refund", { p_refund_id: id, p_reason: reason });
  if (error) throwRpcError(error);
}

export async function cancelJob(input: {
  quoteId: string;
  reason: string;
  retained: number;
  date: string;
}) {
  const { error } = await supabase.rpc("cancel_job", {
    p_root_quote_id: input.quoteId,
    p_reason: input.reason,
    p_retained_amount: input.retained,
    p_cancellation_date: input.date,
  });
  if (error) throwRpcError(error);
}
