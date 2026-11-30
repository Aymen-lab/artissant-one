import { paymentState } from "@/features/payments/payment-states";
import { normalizeWorkStatus, summarizeDelivery, type QuoteWorkflowInput } from "./quote-workflow";

export type QuoteLifecycleStageState =
  | "completed"
  | "current"
  | "pending"
  | "rejected"
  | "inactive";

export type QuoteLifecycleStageKey =
  | "draft"
  | "sent"
  | "decision"
  | "deposit"
  | "production"
  | "delivery"
  | "invoice"
  | "paid";

export type QuoteLifecycleStage = {
  key: QuoteLifecycleStageKey;
  label: string;
  state: QuoteLifecycleStageState;
};

export function deriveQuoteLifecycle(input: QuoteWorkflowInput): QuoteLifecycleStage[] {
  const quoteStatus = input.quoteStatus;

  if (quoteStatus === "draft") {
    return createStages("Décision client", {
      draft: "current",
      sent: "pending",
      decision: "pending",
      deposit: "pending",
      production: "pending",
      delivery: "pending",
      invoice: "pending",
      paid: "pending",
    });
  }

  if (quoteStatus === "sent" || quoteStatus === "follow_up") {
    return createStages("Décision client", {
      draft: "completed",
      sent: "completed",
      decision: "current",
      deposit: "pending",
      production: "pending",
      delivery: "pending",
      invoice: "pending",
      paid: "pending",
    });
  }

  if (quoteStatus === "rejected") {
    return createStages("Refusé", {
      draft: "completed",
      sent: "completed",
      decision: "rejected",
      deposit: "inactive",
      production: "inactive",
      delivery: "inactive",
      invoice: "inactive",
      paid: "inactive",
    });
  }

  if (quoteStatus !== "accepted") {
    return createStages("Décision client", {
      draft: "current",
      sent: "pending",
      decision: "pending",
      deposit: "pending",
      production: "pending",
      delivery: "pending",
      invoice: "pending",
      paid: "pending",
    });
  }

  const activeInvoice = input.invoice && !input.invoice.cancelled_at ? input.invoice : null;
  const depositTotal = input.deposits
    .filter((payment) => paymentState(payment) === "collected")
    .reduce((total, payment) => total + Number(payment.amount || 0), 0);
  const orderedQuantity = input.quoteLines.reduce(
    (total, line) => total + Number(line.quantity || 0),
    0,
  );
  const { confirmedDeliveredQuantity } = summarizeDelivery(input.deliveryNotes);
  const workStatus = normalizeWorkStatus(input.workStatus);
  const hasDeposit = depositTotal > 0;
  const hasInvoice = Boolean(activeInvoice);
  const paid = hasInvoice && Number(activeInvoice?.balance || 0) <= 0;
  const deliveredByNotes = orderedQuantity > 0 && confirmedDeliveredQuantity >= orderedQuantity;
  const productionComplete =
    workStatus === "ready" ||
    workStatus === "installation_scheduled" ||
    workStatus === "completed" ||
    deliveredByNotes;
  const deliveryComplete = workStatus === "completed" || deliveredByNotes;
  const productionStarted = workStatus !== "not_started" && workStatus !== "cancelled";

  const currentKey = getAcceptedCurrentKey({
    hasDeposit,
    productionStarted,
    productionComplete,
    deliveryComplete,
    hasInvoice,
    paid,
  });

  return createStages("Accepté", {
    draft: "completed",
    sent: "completed",
    decision: "completed",
    deposit: hasDeposit ? "completed" : currentKey === "deposit" ? "current" : "pending",
    production: productionComplete
      ? "completed"
      : currentKey === "production"
        ? "current"
        : "pending",
    delivery: deliveryComplete ? "completed" : currentKey === "delivery" ? "current" : "pending",
    invoice: hasInvoice ? "completed" : currentKey === "invoice" ? "current" : "pending",
    paid: paid ? "completed" : currentKey === "paid" ? "current" : "pending",
  });
}

function createStages(
  decisionLabel: string,
  states: Record<QuoteLifecycleStageKey, QuoteLifecycleStageState>,
): QuoteLifecycleStage[] {
  return [
    { key: "draft", label: "Brouillon", state: states.draft },
    { key: "sent", label: "Envoyé", state: states.sent },
    { key: "decision", label: decisionLabel, state: states.decision },
    { key: "deposit", label: "Acompte", state: states.deposit },
    { key: "production", label: "Production", state: states.production },
    { key: "delivery", label: "Livraison/Pose", state: states.delivery },
    { key: "invoice", label: "Facture", state: states.invoice },
    { key: "paid", label: "Payé", state: states.paid },
  ];
}

function getAcceptedCurrentKey({
  hasDeposit,
  productionStarted,
  productionComplete,
  deliveryComplete,
  hasInvoice,
  paid,
}: {
  hasDeposit: boolean;
  productionStarted: boolean;
  productionComplete: boolean;
  deliveryComplete: boolean;
  hasInvoice: boolean;
  paid: boolean;
}): QuoteLifecycleStageKey | null {
  if (!hasDeposit && !productionStarted && !hasInvoice) return "deposit";
  if (!productionComplete) return "production";
  if (!deliveryComplete) return "delivery";
  if (!hasInvoice) return "invoice";
  if (!paid) return "paid";
  return null;
}
