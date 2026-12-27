import type { Database } from "@/integrations/supabase/types";

export type CustomerType = "particulier" | "entreprise";

/** Customer row as used across the customers feature (string status/risk for UI maps). */
export type Customer = {
  id: string;
  name: string;
  phone: string | null;
  whatsapp: string | null;
  address: string | null;
  notes: string | null;
  status: string;
  risk_level: string;
  /** Null for historical customers until the type is confirmed (D01.3.1). */
  customer_type?: CustomerType | null;
  legal_name?: string | null;
  tax_id?: string | null;
  billing_address?: string | null;
  contact_person?: string | null;
  email?: string | null;
  archived_at?: string | null;
};

/**
 * Payload for create_customer / update_customer. On update, a key left out keeps the stored value;
 * an empty string clears it. status and risk_level are no longer part of registration (FR-003).
 */
export type CustomerFormValues = {
  name: string;
  phone: string;
  whatsapp: string;
  address: string;
  notes: string;
  status?: string;
  risk_level?: string;
  customer_type?: CustomerType;
  legal_name?: string;
  tax_id?: string;
  billing_address?: string;
  contact_person?: string;
  email?: string;
};

/** A likely duplicate returned by create_customer / update_customer (FR-005). */
export type CustomerDuplicate = {
  id: string;
  name: string;
  customer_type: CustomerType | null;
  phone: string | null;
  tax_id: string | null;
  archived: boolean;
  matched_on: ("phone" | "tax_id")[];
};

export type SaveCustomerResult =
  | { status: "saved"; id: string }
  | { status: "duplicates"; duplicates: CustomerDuplicate[] };

type QuoteRow = Database["public"]["Tables"]["quotes"]["Row"];
type InvoiceRow = Database["public"]["Tables"]["invoices"]["Row"];
type PaymentRow = Database["public"]["Tables"]["payments"]["Row"];

export type CustomerPayment = PaymentRow & {
  invoices: { invoice_number: string | null } | null;
  quotes: { quote_number: string | null } | null;
};

export type CustomerWorkspace = {
  customer: Customer | null;
  /** Root quotes and their amendments (archived excluded). */
  quotes: QuoteRow[];
  invoices: InvoiceRow[];
  /** Every payment of the customer, whatever its state (the tab shows rejected and corrected too). */
  payments: CustomerPayment[];
  /** Refunds paid back to the customer (I2); completed ones reduce "Total encaissé". */
  refunds: { root_quote_id: string; amount: number; status: string }[];
};

/** Quote fields used for the list figures (prototype custQuotes / custMoney). */
export type CustomerQuoteFigures = Pick<
  QuoteRow,
  | "id"
  | "customer_id"
  | "status"
  | "total"
  | "current_contract_amount"
  | "parent_quote_id"
  | "quote_type"
  | "work_status"
  | "advance_request_amount"
> & {
  // Not yet in the generated DB types (set_quote_payment_deadlines).
  advance_due_date?: string | null;
  balance_due_date?: string | null;
};

/** Invoice fields used for the list figures. */
export type CustomerInvoiceFigures = Pick<
  InvoiceRow,
  | "id"
  | "quote_id"
  | "customer_id"
  | "status"
  | "total"
  | "paid"
  | "balance"
  | "due_date"
  | "cancelled_at"
  | "created_at"
  | "issue_state"
>;

/** Payment fields used for the list figures (settlement per root quote). */
export type CustomerPaymentFigures = Pick<
  PaymentRow,
  "customer_id" | "quote_id" | "invoice_id" | "amount" | "status" | "voided_at" | "payment_type"
>;

/** Per-customer figures of the Clients list: root quote count, balance and late balance. */
export type CustomerListFigures = { quotes: number; rest: number; late: number };
