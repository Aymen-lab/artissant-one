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

/** Money of one invoice (prototype data.js invMoney): collected advances count as paid. */
export type InvoiceMoney = {
  total: number;
  /** Amount applied to the invoice: collected money, capped at the total. */
  paid: number;
  /** All collected money of the case (advances and invoice payments). */
  collected: number;
  /** Collected beyond the total: a customer liability (trop-perçu), not revenue. */
  overpayment: number;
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
  const collected = sumTnd([advances, amount(own, "collected")]);
  const pending = sumTnd([amount(deposits, "pending"), amount(own, "pending")]);
  const t = roundTnd(total);
  // Applied to the invoice is capped at its total; the excess is a trop-perçu owed to the customer.
  const paid = Math.min(collected, t);
  return {
    total: t,
    paid,
    collected,
    overpayment: Math.max(0, subtractTnd(collected, t)),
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

function todayDateOnly(now = new Date()) {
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

function getInvoiceRecommendedAction(status: InvoiceDisplayStatus): {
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

const addIsoDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/**
 * Default due date of a final invoice (I5), always editable in the drawer:
 * the job's agreed balance deadline when it is still ahead; else the days stated in the company's
 * payment terms ("à 30 jours", "sous 15 jours"); else today when the terms ask for payment at
 * delivery or receipt; else 30 days. Payment terms are free text: anything else keeps 30 days.
 */
export function defaultInvoiceDue(input: {
  today: string;
  balanceDueDate?: string | null;
  paymentTerms?: string | null;
}): string {
  const { today, balanceDueDate } = input;
  if (balanceDueDate && balanceDueDate >= today) return balanceDueDate;
  const terms = (input.paymentTerms ?? "").toLowerCase();
  const days = /(\d{1,3})\s*jours?/.exec(terms);
  if (days) return addIsoDays(today, Number(days[1]));
  if (/(à|a) la (livraison|réception|reception|pose)|comptant/.test(terms)) return today;
  return addIsoDays(today, 30);
}
