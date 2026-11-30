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
  invoices: { customer_id: string; invoice_number: string } | null;
};

export type CustomerWorkspace = {
  customer: Customer | null;
  quotes: QuoteRow[];
  invoices: InvoiceRow[];
  payments: CustomerPayment[];
  deliveryNotes: any[];
};
