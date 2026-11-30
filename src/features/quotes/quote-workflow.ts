import { paymentState } from "@/features/payments/payment-states";
export const QUOTE_WORK_STATUSES = [
  "not_started",
  "materials_purchase",
  "in_production",
  "ready",
  "installation_scheduled",
  "completed",
  "cancelled",
] as const;

export type QuoteWorkStatus = (typeof QUOTE_WORK_STATUSES)[number];

export const QUOTE_WORK_STATUS_LABELS: Record<QuoteWorkStatus, string> = {
  not_started: "A demarrer",
  materials_purchase: "Achat des materiaux",
  in_production: "En production",
  ready: "Pret pour pose",
  installation_scheduled: "Pose planifiee",
  completed: "Termine",
  cancelled: "Annule",
};

export const ACTIVE_QUOTE_WORK_STATUSES = QUOTE_WORK_STATUSES.filter(
  (status) => status !== "completed" && status !== "cancelled",
);

export type WorkflowMilestoneState = "pending" | "active" | "partial" | "complete" | "skipped";

export type WorkflowMilestoneKey = "quote" | "deposit" | "work" | "delivery" | "invoice" | "paid";

export type WorkflowMilestone = {
  key: WorkflowMilestoneKey;
  label: string;
  state: WorkflowMilestoneState;
  description?: string;
};

export type QuoteWorkflowInput = {
  quoteStatus: string;
  workStatus?: string | null;
  plannedInstallationDate?: string | null;
  quoteLines: { id: string; quantity: number | string | null }[];
  deposits: { amount: number | string | null; voided_at?: string | null; status?: string | null }[];
  deliveryNotes: {
    status: string;
    delivery_note_lines?: {
      source_quote_line_id?: string | null;
      quantity: number | string | null;
    }[];
  }[];
  invoice?: {
    id?: string | null;
    status?: string | null;
    paid?: number | string | null;
    balance?: number | string | null;
    cancelled_at?: string | null;
  } | null;
};

export type QuoteWorkflow = {
  milestones: WorkflowMilestone[];
  depositTotal: number;
  orderedQuantity: number;
  reservedQuantity: number;
  confirmedDeliveredQuantity: number;
  remainingQuantity: number;
  deliveryStatus: "none" | "reserved" | "partial" | "delivered";
  paymentStatus: "not_invoiced" | "unpaid" | "partial" | "paid";
  invoiceBalance: number;
  recommendedAction: string;
};

export function deriveQuoteWorkflow(input: QuoteWorkflowInput): QuoteWorkflow {
  const activeDeposits = input.deposits.filter((payment) => paymentState(payment) === "collected");
  const depositTotal = sum(activeDeposits.map((payment) => Number(payment.amount || 0)));
  const workStatus = normalizeWorkStatus(input.workStatus);
  const activeInvoice = input.invoice && !input.invoice.cancelled_at ? input.invoice : null;
  const orderedByLine = new Map(
    input.quoteLines.map((line) => [line.id, Number(line.quantity || 0)] as const),
  );
  const orderedQuantity = sum([...orderedByLine.values()]);
  const { reservedQuantity, confirmedDeliveredQuantity } = summarizeDelivery(input.deliveryNotes);
  const isFullyDelivered = orderedQuantity > 0 && confirmedDeliveredQuantity >= orderedQuantity;
  const remainingQuantity = Math.max(orderedQuantity - confirmedDeliveredQuantity, 0);
  const laterActivityStarted =
    workStatus !== "not_started" || input.deliveryNotes.length > 0 || !!activeInvoice;
  const invoiceBalance = activeInvoice ? Number(activeInvoice.balance || 0) : 0;
  const paid = activeInvoice ? Number(activeInvoice.paid || 0) : 0;
  const paymentStatus = !activeInvoice
    ? "not_invoiced"
    : invoiceBalance <= 0
      ? "paid"
      : paid > 0
        ? "partial"
        : "unpaid";
  const deliveryStatus =
    confirmedDeliveredQuantity > 0
      ? isFullyDelivered
        ? "delivered"
        : "partial"
      : reservedQuantity > 0
        ? "reserved"
        : "none";

  const milestones: WorkflowMilestone[] = [
    {
      key: "quote",
      label: "Devis",
      state: input.quoteStatus === "accepted" ? "complete" : "active",
    },
    {
      key: "deposit",
      label: "Acompte",
      state:
        depositTotal > 0
          ? "complete"
          : laterActivityStarted
            ? "skipped"
            : input.quoteStatus === "accepted"
              ? "pending"
              : "pending",
    },
    {
      key: "work",
      label: "Production",
      state:
        workStatus === "completed" || isFullyDelivered
          ? "complete"
          : workStatus === "cancelled"
            ? "skipped"
            : workStatus === "not_started"
              ? "pending"
              : "active",
      description: workDescription(workStatus, input.plannedInstallationDate),
    },
    {
      key: "delivery",
      label: "Livre / Pose",
      state:
        confirmedDeliveredQuantity <= 0
          ? "pending"
          : orderedQuantity > 0 && confirmedDeliveredQuantity >= orderedQuantity
            ? "complete"
            : "partial",
      description:
        confirmedDeliveredQuantity > 0 || orderedQuantity > 0
          ? `${formatQuantity(confirmedDeliveredQuantity)} sur ${formatQuantity(orderedQuantity)}`
          : undefined,
    },
    {
      key: "invoice",
      label: "Facture",
      state: activeInvoice ? "complete" : "pending",
    },
    {
      key: "paid",
      label: "Paye",
      state: !activeInvoice
        ? "pending"
        : invoiceBalance <= 0
          ? "complete"
          : paid > 0
            ? "partial"
            : "pending",
    },
  ];

  return {
    milestones,
    depositTotal,
    orderedQuantity,
    reservedQuantity,
    confirmedDeliveredQuantity,
    remainingQuantity,
    deliveryStatus,
    paymentStatus,
    invoiceBalance,
    recommendedAction: getRecommendedAction({
      quoteStatus: input.quoteStatus,
      workStatus,
      depositTotal,
      deliveryStatus,
      activeInvoice: !!activeInvoice,
      paymentStatus,
    }),
  };
}

export function summarizeDelivery(deliveryNotes: QuoteWorkflowInput["deliveryNotes"]): {
  reservedQuantity: number;
  confirmedDeliveredQuantity: number;
} {
  let reservedQuantity = 0;
  let confirmedDeliveredQuantity = 0;

  for (const note of deliveryNotes) {
    if (note.status === "cancelled") continue;
    const quantity = sum(
      (note.delivery_note_lines ?? []).map((line) => Number(line.quantity || 0)),
    );
    reservedQuantity += quantity;
    if (note.status === "delivered") {
      confirmedDeliveredQuantity += quantity;
    }
  }

  return { reservedQuantity, confirmedDeliveredQuantity };
}

export function normalizeWorkStatus(status: string | null | undefined): QuoteWorkStatus {
  return QUOTE_WORK_STATUSES.includes(status as QuoteWorkStatus)
    ? (status as QuoteWorkStatus)
    : "not_started";
}

function workDescription(status: QuoteWorkStatus, plannedInstallationDate?: string | null) {
  if (status === "not_started") return undefined;
  if (status === "completed" || status === "cancelled") return QUOTE_WORK_STATUS_LABELS[status];
  if (status === "installation_scheduled" && plannedInstallationDate) {
    return `${QUOTE_WORK_STATUS_LABELS[status]} le ${formatDateFr(plannedInstallationDate)}`;
  }
  return QUOTE_WORK_STATUS_LABELS[status];
}

function getRecommendedAction({
  quoteStatus,
  workStatus,
  depositTotal,
  deliveryStatus,
  activeInvoice,
  paymentStatus,
}: {
  quoteStatus: string;
  workStatus: QuoteWorkStatus;
  depositTotal: number;
  deliveryStatus: QuoteWorkflow["deliveryStatus"];
  activeInvoice: boolean;
  paymentStatus: QuoteWorkflow["paymentStatus"];
}) {
  if (quoteStatus !== "accepted") return "Finaliser le devis avec le client";
  if (workStatus === "cancelled") return "Consulter l'historique";
  if (workStatus === "completed") {
    if (paymentStatus === "paid") return "Dossier termine";
    return activeInvoice ? "Suivre l'encaissement" : "Creer la facture";
  }
  if (depositTotal <= 0) return "Demander l'acompte";
  if (workStatus === "not_started") return "Demarrer le travail";
  if (workStatus === "materials_purchase") return "Passer en production";
  if (workStatus === "in_production") return "Marquer comme pret";
  if (workStatus === "ready") return "Planifier la pose";
  if (workStatus === "installation_scheduled" && deliveryStatus !== "delivered") {
    return "Confirmer la livraison / pose";
  }
  if (!activeInvoice) return "Creer la facture";
  return "Terminer le travail";
}

function formatDateFr(value: string) {
  const [year, month, day] = value.split("-");
  if (!year || !month || !day) return value;
  return `${day}/${month}/${year}`;
}

function formatQuantity(value: number) {
  return value.toLocaleString("fr-FR", { maximumFractionDigits: 3 });
}

function sum(values: number[]) {
  return values.reduce((total, value) => total + value, 0);
}
