import type { Database } from "@/integrations/supabase/types";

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
};

export type CustomerFormValues = {
  name: string;
  phone: string;
  whatsapp: string;
  address: string;
  notes: string;
  status: string;
  risk_level: string;
};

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
