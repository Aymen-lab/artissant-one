import type { ContactCustomer, FollowUpRow } from "@/features/follow-ups/follow-ups.types";
import type { SettlementPayment, SettlementRefund } from "@/features/payments/quote-settlement";

export type OverdueInvoiceItem = {
  id: string;
  invoice_number: string;
  balance: number;
  due_date: string | null;
  customers: { name: string | null; phone: string | null; whatsapp: string | null } | null;
};

export type QuoteActionItem = {
  id: string;
  quote_number: string;
  total: number;
  project_name: string | null;
  customers: { name: string | null } | null;
};

export type DeliveryInvoiceActionItem = {
  id: string;
  invoice_number: string | null;
  customers: { name: string | null } | null;
};

export type DeliveryNoteActionItem = {
  id: string;
  delivery_number: string;
  customers: { name: string | null } | null;
};

export type PendingInstrumentItem = {
  id: string;
  amount: number;
  method: string;
  reference: string | null;
  expected_collection_date: string | null;
  invoice_id: string | null;
  quote_id: string | null;
  customers: { name: string } | null;
};

/** Legacy cockpit shape, still read by the shell sidebar count (Home and Actions use useHomeData). */
export type DashboardActions = {
  overdueInvoices: OverdueInvoiceItem[];
  acceptedQuotes: QuoteActionItem[];
  pendingQuotes: QuoteActionItem[];
  undeliveredInvoices: DeliveryInvoiceActionItem[];
  partiallyDeliveredInvoices: DeliveryInvoiceActionItem[];
  draftDeliveryNotes: DeliveryNoteActionItem[];
  pendingInstruments?: PendingInstrumentItem[];
};

// ---- Home and Actions (prototype D.money() / D.actions()) -------------------------------

export type HomeCustomer = ContactCustomer;

export type HomeInvoice = {
  id: string;
  number: string | null;
  quoteId: string | null;
  quoteNumber: string | null;
  customer: HomeCustomer | null;
  total: number;
  /** Remaining amount: total minus collected money only (FR-037). */
  balance: number;
  dueDate: string | null;
  issueState: string;
  issuedAt: string | null;
};

export type HomePayment = {
  id: string;
  amount: number;
  method: string | null;
  status: string;
  paymentType: string | null;
  paidAt: string | null;
  expectedAt: string | null;
  reference: string | null;
  bank: string | null;
  rejectionReason: string | null;
  /** The "rejet" action was closed ("Marquer comme traité"); the debt stays open. */
  handledAt: string | null;
  invoiceId: string | null;
  quoteId: string | null;
  customer: HomeCustomer | null;
  /** A later payment was recorded as the replacement of this rejected instrument. */
  replaced: boolean;
};

export type HomeQuote = {
  id: string;
  number: string;
  status: string;
  type: string;
  parentId: string | null;
  total: number;
  contract: number;
  workStatus: string;
  createdAt: string;
  customer: HomeCustomer | null;
  /** Latest offered revision (when and how it was sent). */
  revision: { no: number; on: string | null; method: string | null } | null;
  /** Latest recorded fulfilment (Retiré / Livré / Posé). */
  fulfilment: { kind: string; date: string } | null;
  /** A non-cancelled invoice (draft or issued) exists for this quote. */
  invoiced: boolean;
  /** Collected money on this quote (advances and invoice payments). */
  collected: number;
  /** Accepted roots: requested advance and payment deadlines (quotes.advance_due_date, …). */
  advanceRequested?: number;
  advanceDueDate?: string | null;
  balanceDueDate?: string | null;
  /** Accepted roots: every payment of the root quote, any state (settlement input). */
  payments?: SettlementPayment[];
  /** Accepted roots: customer refunds of the root quote, any state (I2). */
  refunds?: SettlementRefund[];
  /** Cancelled job (cancel_job): the retained amount, else null. */
  retained?: number | null;
  /** Accepted roots: the active (non-cancelled) invoice, draft or issued. */
  invoice?: {
    id: string;
    number: string | null;
    issueState: string;
    dueDate: string | null;
    total: number;
    issuedAt: string | null;
  } | null;
};

export type HomeData = {
  invoices: HomeInvoice[];
  /** Pending and rejected instruments. */
  payments: HomePayment[];
  /** Collected money of the last six months, dated by collection. */
  collected: { amount: number; at: string }[];
  /** Completed refunds of the last six months, dated by completion: they reduce cash (D06.5). */
  refunded?: { amount: number; at: string }[];
  quotes: HomeQuote[];
  followUps: FollowUpRow[];
};
