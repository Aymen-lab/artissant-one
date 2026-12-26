// Settlement of one accepted root quote, independent of its fiscal invoice (FR-039).
// Money owed is the contract (accepted amendments included); every payment of the root counts,
// advances and invoice payments alike. The invoice only says whether the fiscal document exists.
import { subtractTnd } from "@/shared/lib/money";
import { summarizeMoney, type MoneySummary, type PaymentLike } from "./payment-states";

export type SettlementPayment = PaymentLike & {
  id?: string | null;
  payment_type?: string | null;
  invoice_id?: string | null;
  quote_id?: string | null;
};

export type FiscalStatus = "none" | "draft" | "issued";

export type SettlementInvoice = {
  id: string;
  issue_state?: string | null;
  cancelled_at?: string | null;
  due_date?: string | null;
  total?: number | string | null;
};

export type QuoteSettlement = MoneySummary & {
  advanceRequested: number;
  /** Collected money counted toward the requested advance. */
  advanceCollected: number;
  /** Pending cheques/traites counted toward the advance: "en attente d'encaissement". */
  advancePending: number;
  /** requested − collected − pending, never negative. */
  advanceMissing: number;
  settled: boolean;
  fiscal: FiscalStatus;
  /** Active (non-cancelled) invoice id, draft or issued. */
  invoiceId: string | null;
  /** Accepted root with a contract that still needs its issued fiscal invoice. */
  invoiceRequired: boolean;
};

export function fiscalStatus(invoice: SettlementInvoice | null | undefined): FiscalStatus {
  if (!invoice || invoice.cancelled_at) return "none";
  return invoice.issue_state === "draft" ? "draft" : "issued";
}

/** Payment rows of a root may be loaded twice (by quote_id and by invoice_id): keep each once. */
function uniquePayments(payments: SettlementPayment[]) {
  const seen = new Set<string>();
  return payments.filter((p) => {
    if (!p.id) return true;
    if (seen.has(p.id)) return false;
    seen.add(p.id);
    return true;
  });
}

export function quoteSettlement(input: {
  /** current_contract_amount ?? total. */
  contract: number;
  status?: string | null;
  quoteType?: string | null;
  advanceRequested?: number | string | null;
  /** All payments of the root quote (deposits and invoice payments), any state. */
  payments: SettlementPayment[];
  refundsCompleted?: number;
  invoice?: SettlementInvoice | null;
}): QuoteSettlement {
  const fiscal = fiscalStatus(input.invoice);
  // An issued invoice freezes the amount owed (amendments are refused after it).
  const contract =
    fiscal === "issued" && input.invoice?.total != null
      ? Number(input.invoice.total)
      : Number(input.contract || 0);
  const requested = Number(input.advanceRequested || 0);
  const money = summarizeMoney({
    contract,
    payments: uniquePayments(input.payments),
    refundsCompleted: input.refundsCompleted,
    requested: requested || null,
  });
  const advanceCollected = Math.min(money.collected, requested);
  const advancePending = Math.min(
    money.pending,
    Math.max(subtractTnd(requested, advanceCollected), 0),
  );
  const advanceMissing = Math.max(subtractTnd(requested, money.collected, money.pending), 0);
  const accepted = (input.status ?? "accepted") === "accepted";
  const root = input.quoteType !== "amendment";
  return {
    ...money,
    advanceRequested: requested,
    advanceCollected,
    advancePending,
    advanceMissing,
    settled:
      money.contract > 0 &&
      money.uncovered === 0 &&
      money.pending === 0 &&
      money.collected >= money.contract,
    fiscal,
    invoiceId: fiscal === "none" ? null : (input.invoice?.id ?? null),
    invoiceRequired: accepted && root && money.contract > 0 && fiscal !== "issued",
  };
}

export type ObligationKind = "advance" | "promise" | "balance";

export type QuoteObligation = {
  kind: ObligationKind;
  /** Amount still to obtain from the customer (pending cheques/traites excluded). */
  due: number;
  /** Pending instruments already covering this obligation. */
  pending: number;
  overdue: boolean;
  /** Applicable deadline (ISO date), if any. */
  deadline: string | null;
};

/**
 * One financial obligation per accepted root quote (Home, Actions, quote detail):
 * - "promise": the latest follow-up promised a payment before today and money is still uncovered;
 * - "advance": the requested advance is missing before the work is realised (overdue only after
 *   advance_due_date);
 * - "balance": once realised (or invoiced), the uncovered rest (overdue only after
 *   balance_due_date, or the issued invoice's due_date).
 * Without an applicable deadline an obligation is "to collect", never overdue.
 */
export function quoteObligation(
  s: QuoteSettlement,
  ctx: {
    today: string;
    workStatus?: string | null;
    fulfilled?: boolean;
    advanceDueDate?: string | null;
    balanceDueDate?: string | null;
    invoiceDueDate?: string | null;
    promisedDate?: string | null;
  },
): QuoteObligation | null {
  if (s.uncovered <= 0) return null;
  const realised = ctx.workStatus === "completed" || !!ctx.fulfilled;
  if (ctx.workStatus === "cancelled") return null;
  if (ctx.promisedDate && ctx.promisedDate < ctx.today) {
    return {
      kind: "promise",
      due: s.uncovered,
      pending: s.pending,
      overdue: true,
      deadline: ctx.promisedDate,
    };
  }
  if (realised || s.fiscal === "issued") {
    const deadline =
      s.fiscal === "issued"
        ? (ctx.invoiceDueDate ?? ctx.balanceDueDate ?? null)
        : (ctx.balanceDueDate ?? null);
    return {
      kind: "balance",
      due: s.uncovered,
      pending: s.pending,
      overdue: !!deadline && deadline < ctx.today,
      deadline,
    };
  }
  if (s.advanceMissing > 0) {
    const deadline = ctx.advanceDueDate ?? null;
    return {
      kind: "advance",
      due: s.advanceMissing,
      pending: s.advancePending,
      overdue: !!deadline && deadline < ctx.today,
      deadline,
    };
  }
  return null;
}
