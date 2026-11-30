// Payment instrument states and the single money summary (data-model §4, FR-035–FR-043, FR-064).
// Pure mirror of the database meaning (`v_payment_effects`): only collected money reduces balances;
// pending instruments cover an obligation without being cash; rejected, voided and reversed have no effect.
import { calcAdvanceRequest, roundTnd, subtractTnd, sumTnd } from "@/shared/lib/money";

export type PaymentMethod = "cash" | "cheque" | "transfer" | "traite" | "card" | "other";
export type PaymentState = "pending" | "collected" | "rejected" | "voided" | "reversed";

export type PaymentLike = {
  amount: number | string | null;
  status?: string | null;
  voided_at?: string | null;
};

const PENDING_METHODS: readonly PaymentMethod[] = ["cheque", "traite"];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: "Espèces",
  cheque: "Chèque",
  transfer: "Virement",
  traite: "Traite",
  card: "Carte",
  other: "Autre",
};

export const PAYMENT_STATE_LABELS: Record<PaymentState, string> = {
  pending: "En attente",
  collected: "Encaissé",
  rejected: "Rejeté",
  voided: "Annulé",
  reversed: "Corrigé",
};

export function methodLabel(method: string | null | undefined) {
  return PAYMENT_METHOD_LABELS[normalizeMethod(method)];
}

export function isPendingMethod(method: string | null | undefined) {
  return PENDING_METHODS.includes(normalizeMethod(method));
}

/** Maps the current free-text methods (and the planned codes) to the launch method set (FR-036). */
export function normalizeMethod(method: string | null | undefined): PaymentMethod {
  const text = (method ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
  if (!text) return "other";
  if (/^(cash|esp)/.test(text)) return "cash";
  if (/^(cheque|chq|chk)/.test(text)) return "cheque";
  if (/^(transfer|vir)/.test(text)) return "transfer";
  if (/^(traite|lettre de change)/.test(text)) return "traite";
  if (/^(card|carte|cb)/.test(text)) return "card";
  return "other";
}

/** FR-037: immediate methods are collected; cheque and traite begin pending. */
export function initialPaymentStatus(method: string | null | undefined): "pending" | "collected" {
  return PENDING_METHODS.includes(normalizeMethod(method)) ? "pending" : "collected";
}

export function paymentState(payment: PaymentLike): PaymentState {
  switch (payment.status) {
    case "pending":
    case "collected":
    case "rejected":
    case "voided":
    case "reversed":
      return payment.status;
    default:
      // Rows written before payment states existed: voided or collected.
      return payment.voided_at ? "voided" : "collected";
  }
}

const amountsIn = (payments: PaymentLike[], state: PaymentState) =>
  payments
    .filter((payment) => paymentState(payment) === state)
    .map((payment) => payment.amount ?? 0);

export type MoneySummary = {
  contract: number;
  collected: number;
  pending: number;
  /** Informational: rejected amounts are already inside `uncovered`, never a separate share. */
  rejected: number;
  uncovered: number;
  overpayment: number;
  requested: number | null;
  requestedCovered: boolean | null;
  requestedMissing: number;
};

/**
 * One money summary for the quote workspace, invoice, customer, Home and reminders (FR-039).
 * contract = collected + pending + uncovered whenever there is no overpayment.
 */
export function summarizeMoney(input: {
  contract: number;
  payments: PaymentLike[];
  refundsCompleted?: number;
  requested?: number | null;
}): MoneySummary {
  const contract = roundTnd(input.contract);
  const collected = subtractTnd(
    sumTnd(amountsIn(input.payments, "collected")),
    input.refundsCompleted ?? 0,
  );
  const pending = sumTnd(amountsIn(input.payments, "pending"));
  const rejected = sumTnd(amountsIn(input.payments, "rejected"));
  const uncovered = Math.max(subtractTnd(contract, collected, pending), 0);
  const overpayment = Math.max(subtractTnd(collected, contract), 0);
  const requested = input.requested ?? null;
  const requestedMissing = requested ? Math.max(subtractTnd(requested, collected), 0) : 0;
  return {
    contract,
    collected,
    pending,
    rejected,
    uncovered,
    overpayment,
    requested,
    requestedCovered: requested ? requestedMissing === 0 : null,
    requestedMissing,
  };
}

export type AdvanceRequestMode = "none" | "fixed" | "percent";

/** FR-021/FR-022: an optional advance request, off by default; never a payment by itself. */
export function advanceRequestAmount(input: {
  mode: AdvanceRequestMode;
  value: number;
  totalTtc: number;
}): number {
  if (input.mode === "fixed") return roundTnd(input.value);
  if (input.mode === "percent") return calcAdvanceRequest(input.totalTtc, input.value);
  return 0;
}
