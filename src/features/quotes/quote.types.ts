export type QuoteType = "initial" | "amendment" | "duplicate";

export type QuoteLineDraft = {
  product_id?: string | null;
  category: string;
  product_type: string;
  description: string;
  width: number;
  height: number;
  quantity: number;
  unit: string;
  unit_price: number;
};

export type QuoteTotals = {
  lineTotals: number[];
  subtotal: number;
  base: number;
  taxAmount: number;
  total: number;
};

export type QuoteCustomerOption = {
  id: string;
  name: string;
};

export type QuoteFormInitialValues = {
  id: string;
  customerId: string;
  project: string;
  notes: string;
  conditions: string;
  discount: number;
  transport: number;
  installation: number;
  taxRate: number;
  status: string;
  quoteType: QuoteType;
  parentQuoteId: string | null;
  archivedAt: string | null;
  lines: QuoteLineDraft[];
  hasInvoice: boolean;
};

export type QuoteFormValues = {
  customerId: string;
  project: string;
  notes: string;
  conditions: string;
  discount: number;
  transport: number;
  installation: number;
  taxRate: number;
  lines: QuoteLineDraft[];
  totals: QuoteTotals;
};

/** Lightweight quote reference used for parent/child display. */
export type QuoteRef = {
  id: string;
  quote_number: string;
  quote_type: QuoteType;
  status: string;
  total: number;
  created_at: string;
};
