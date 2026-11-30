export type QuoteType = "initial" | "amendment" | "duplicate";

export type QuoteLineDraft = {
  product_id?: string | null;
  category: string;
  product_type: string;
  description: string;
  /** Legacy metres (ml: the length). Still read by the current editor and documents. */
  width: number;
  height: number;
  quantity: number;
  unit: string;
  unit_price: number;
  /**
   * Millimetres (FR-013). When any of them is set the RPC stores the line as `mm_entry` and fills the
   * metre columns itself; otherwise width/height are taken as metres (`legacy_m`).
   */
  width_mm?: number | null;
  height_mm?: number | null;
  length_mm?: number | null;
  /** Optional customer-facing section ("Salon", "Façade"…), replaces the room category in the UI. */
  location_label?: string | null;
  /** Read-only: how the stored dimensions were entered. */
  dimension_source?: "mm_entry" | "migrated_from_m" | "legacy_m";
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

/**
 * Optional quote fields sent as `p_details` (T040). A key that is present is stored as given (an empty
 * string clears it); an absent key defaults from the customer on creation (chantier fields, once,
 * FR-010) or keeps the stored value on update. Internal fields are never customer-facing (FR-012).
 */
export type QuoteDetails = {
  project_label?: string | null;
  installation_address?: string | null;
  site_contact_name?: string | null;
  site_contact_phone?: string | null;
  internal_notes?: string | null;
  internal_site_notes?: string | null;
  customer_notes?: string | null;
  /** ISO date (yyyy-mm-dd). Defaults to today + companies.default_quote_validity_days. */
  valid_until?: string | null;
};

export type QuoteFormInitialValues = {
  id: string;
  customerId: string;
  project: string;
  /** Internal notes (A-02: the former `notes` field). Never printed. */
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
  details: QuoteDetails;
};

export type QuoteFormValues = {
  customerId: string;
  project: string;
  /** Internal notes (A-02). Customer-visible text goes in details.customer_notes. */
  notes: string;
  conditions: string;
  discount: number;
  transport: number;
  installation: number;
  /** null lets the RPC default from companies.default_tax (refused when that is not configured). */
  taxRate: number | null;
  lines: QuoteLineDraft[];
  totals: QuoteTotals;
  details?: QuoteDetails;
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
