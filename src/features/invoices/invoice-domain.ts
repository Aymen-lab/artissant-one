import type { InvoiceListItem } from "./invoices.types";
import { paymentState } from "@/features/payments/payment-states";
import { roundTnd, subtractTnd, sumTnd } from "@/shared/lib/money";

export type InvoicePaymentLike = {
  amount: number | string | null;
  paid_at?: string | null;
  payment_type?: string | null;
  voided_at?: string | null;
  status?: string | null;
};

export type InvoiceLike = Pick<
  InvoiceListItem,
  "status" | "total" | "paid" | "balance" | "due_date" | "cancelled_at" | "created_at"
> & {
  invoice_number?: string | null;
};

export type InvoiceFinancialSummary = {
  invoiceTotal: number;
  appliedDepositTotal: number;
  paymentTotal: number;
  paidTotal: number;
  /** Cheques and traites not yet collected: they cover the balance but are not cash. */
  pendingTotal: number;
  remainingBalance: number;
  isPaid: boolean;
  isPartiallyPaid: boolean;
  isOverdue: boolean;
};

export type InvoiceDisplayStatus =
  | "draft"
  | "issued"
  | "sent"
  | "partially_paid"
  | "paid"
  | "overdue"
  | "cancelled";

export type InvoiceRecommendedAction =
  | "continue"
  | "mark_sent"
  | "collect"
  | "relance"
  | "open"
  | "none";

export const INVOICE_STATUS_META: Record<
  InvoiceDisplayStatus,
  { label: string; badgeClass: string; rowClass: string }
> = {
  draft: {
    label: "Brouillon",
    badgeClass: "border-slate-300 bg-slate-100 text-slate-700",
    rowClass: "text-slate-700",
  },
  issued: {
    label: "Emise",
    badgeClass: "border-blue-200 bg-blue-50 text-blue-700",
    rowClass: "text-blue-700",
  },
  sent: {
    label: "Envoyee",
    badgeClass: "border-primary/25 bg-primary/10 text-primary",
    rowClass: "text-primary",
  },
  partially_paid: {
    label: "Partiellement payee",
    badgeClass: "border-warning/30 bg-warning/15 text-warning",
    rowClass: "text-warning",
  },
  paid: {
    label: "Payee",
    badgeClass: "border-success/30 bg-success/15 text-success",
    rowClass: "text-success",
  },
  overdue: {
    label: "En retard",
    badgeClass: "border-destructive/30 bg-destructive/10 text-destructive",
    rowClass: "text-destructive",
  },
  cancelled: {
    label: "Annulee",
    badgeClass: "border-muted bg-muted text-muted-foreground",
    rowClass: "text-muted-foreground",
  },
};

/** Money of one invoice (prototype data.js invMoney): collected advances count as paid. */
export type InvoiceMoney = {
  total: number;
  paid: number;
  /** Cheques and traites not yet collected (advances and invoice payments). */
  pending: number;
  advances: number;
  rest: number;
  uncovered: number;
};

export function invoiceMoney({
  total,
  payments = [],
  deposits = [],
}: {
  total: number;
  payments?: InvoicePaymentLike[];
  deposits?: InvoicePaymentLike[];
}): InvoiceMoney {
  // Deposits are counted from the quote; ignore them if they also carry the invoice id.
  const own = payments.filter((p) => p.payment_type !== "deposit");
  const amount = (items: InvoicePaymentLike[], state: string) =>
    sumTnd(items.filter((p) => paymentState(p) === state).map((p) => p.amount ?? 0));
  const advances = amount(deposits, "collected");
  const paid = sumTnd([advances, amount(own, "collected")]);
  const pending = sumTnd([amount(deposits, "pending"), amount(own, "pending")]);
  const t = roundTnd(total);
  return {
    total: t,
    paid,
    pending,
    advances,
    rest: Math.max(0, subtractTnd(t, paid)),
    uncovered: Math.max(0, subtractTnd(t, paid, pending)),
  };
}

/** A draft shows the contract it will be issued for; an issued invoice its frozen total. */
export function invoiceTotal(inv: {
  issue_state?: string | null;
  total?: number | null;
  quotes?: { total?: number | null; current_contract_amount?: number | null } | null;
}) {
  if (inv.issue_state === "issued") return Number(inv.total || 0);
  return Number(inv.quotes?.current_contract_amount ?? inv.quotes?.total ?? inv.total ?? 0);
}

/** Company fields `check_fiscal_readiness` requires to issue (completed in Paramètres). */
export function companyMissing(
  company: {
    name?: string | null;
    legal_name?: string | null;
    tax_id?: string | null;
    address?: string | null;
    default_tax?: number | null;
  } | null,
) {
  const blank = (v: string | null | undefined) => !v || !v.trim();
  const missing: string[] = [];
  if (blank(company?.legal_name) && blank(company?.name)) missing.push("company.legal_name");
  if (blank(company?.tax_id)) missing.push("company.tax_id");
  if (blank(company?.address)) missing.push("company.address");
  if (company?.default_tax == null) missing.push("company.default_tax");
  return missing;
}

export type InvoiceStatusKey =
  | "draft"
  | "cancelled"
  | "paid"
  | "overdue"
  | "partially_paid"
  | "sent";

/** Prototype invStatus(): Brouillon, Annulée, Payée, En retard, Paiement partiel, Envoyée. */
export function invoiceStatus(
  invoice: { issue_state?: string | null; cancelled_at?: string | null; due_date?: string | null },
  money: InvoiceMoney,
  today: string,
): InvoiceStatusKey {
  if (invoice.cancelled_at) return "cancelled";
  if (invoice.issue_state === "draft") return "draft";
  if (money.rest <= 0.0005) return "paid";
  if (invoice.due_date && invoice.due_date.slice(0, 10) < today) return "overdue";
  if (money.paid > 0) return "partially_paid";
  return "sent";
}

export function todayDateOnly(now = new Date()) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export function calculateInvoiceFinancialSummary({
  invoice,
  payments = [],
  deposits = [],
  today = new Date(),
}: {
  invoice: InvoiceLike;
  payments?: InvoicePaymentLike[];
  deposits?: InvoicePaymentLike[];
  today?: Date;
}): InvoiceFinancialSummary {
  const invoiceTotal = Number(invoice.total || 0);
  // Only collected money is paid; pending, rejected, voided and reversed entries are not (FR-037).
  const amountIn = (items: InvoicePaymentLike[], state = "collected") =>
    sumTnd(items.filter((payment) => paymentState(payment) === state).map((p) => p.amount ?? 0));
  const activeAmount = (items: InvoicePaymentLike[]) => amountIn(items);
  const pendingTotal = amountIn([...deposits, ...payments], "pending");
  const appliedDepositTotal = activeAmount(deposits);
  const paymentTotal = activeAmount(payments);
  const fallbackPaid = Number(invoice.paid || 0);
  const paidTotal = Math.max(appliedDepositTotal + paymentTotal, fallbackPaid);
  const remainingBalance = Math.max(0, Math.min(invoiceTotal, invoiceTotal - paidTotal));
  const isPaid = invoiceTotal > 0 && remainingBalance <= 0.0001;
  const isPartiallyPaid = !isPaid && paidTotal > 0;
  const dueDate = invoice.due_date ? new Date(invoice.due_date) : null;
  const isOverdue =
    !invoice.cancelled_at &&
    !isPaid &&
    remainingBalance > 0.0001 &&
    !!dueDate &&
    dueDate < todayDateOnly(today);

  return {
    invoiceTotal,
    appliedDepositTotal,
    paymentTotal,
    paidTotal,
    pendingTotal,
    remainingBalance,
    isPaid,
    isPartiallyPaid,
    isOverdue,
  };
}

export function getInvoiceDisplayStatus(
  invoice: InvoiceLike,
  financialSummary: InvoiceFinancialSummary,
): InvoiceDisplayStatus {
  if (invoice.cancelled_at) return "cancelled";
  if ((invoice as { issue_state?: string | null }).issue_state === "draft") return "draft";
  if (financialSummary.isPaid || invoice.status === "paid") return "paid";
  if (financialSummary.isOverdue || invoice.status === "overdue") return "overdue";
  if (financialSummary.isPartiallyPaid || invoice.status === "partial") return "partially_paid";
  if (invoice.status === "unpaid") return "sent";
  return "draft";
}

export function getInvoiceRecommendedAction(status: InvoiceDisplayStatus): {
  action: InvoiceRecommendedAction;
  label: string;
  buttonLabel?: string;
} {
  if (status === "draft") {
    return { action: "continue", label: "Finaliser la facture", buttonLabel: "Continuer" };
  }
  if (status === "issued") {
    return {
      action: "mark_sent",
      label: "Envoyer la facture au client",
      buttonLabel: "Marquer comme envoyee",
    };
  }
  if (status === "sent") {
    return { action: "collect", label: "Enregistrer un paiement", buttonLabel: "Encaisser" };
  }
  if (status === "partially_paid") {
    return {
      action: "collect",
      label: "Enregistrer le prochain paiement",
      buttonLabel: "Encaisser",
    };
  }
  if (status === "overdue") {
    return {
      action: "relance",
      label: "Relancer le client pour le reglement",
      buttonLabel: "Relancer sur WhatsApp",
    };
  }
  if (status === "cancelled") {
    return { action: "none", label: "Facture annulee" };
  }
  return { action: "none", label: "Aucune action requise" };
}

export function getInvoicePrimaryAction(status: InvoiceDisplayStatus): {
  action: InvoiceRecommendedAction;
  label: string;
} {
  const recommended = getInvoiceRecommendedAction(status);
  if (status === "paid") return { action: "open", label: "Ouvrir" };
  return { action: recommended.action, label: recommended.buttonLabel ?? "Ouvrir" };
}

export function getOverdueDays(dueDate: string | null | undefined, today = new Date()) {
  if (!dueDate) return 0;
  const diff = todayDateOnly(today).getTime() - todayDateOnly(new Date(dueDate)).getTime();
  return Math.max(0, Math.floor(diff / 86400000));
}

export function canRelanceInvoice({
  invoice,
  financialSummary,
  customer,
}: {
  invoice: InvoiceLike;
  financialSummary: InvoiceFinancialSummary;
  customer?: { phone?: string | null; whatsapp?: string | null } | null;
}) {
  return (
    !invoice.cancelled_at &&
    financialSummary.remainingBalance > 0 &&
    financialSummary.isOverdue &&
    Boolean(customer?.whatsapp || customer?.phone)
  );
}
