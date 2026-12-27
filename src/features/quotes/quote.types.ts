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
  /** Avenant line: the agreed line it was copied from (null for an added line). */
  source_line_id?: string | null;
  /** In the FODEC base (goods made by the workshop). Absent: true. Services: false. */
  fodec_applicable?: boolean;
  /** Read-only: how the stored dimensions were entered. */
  dimension_source?: "mm_entry" | "migrated_from_m" | "legacy_m";
};

export type QuoteTotals = {
  lineTotals: number[];
  subtotal: number;
  base: number;
  fodecBase: number;
  fodecAmount: number;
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
  /**
   * Optional advance request (FR-021, D01.1), off by default. The RPC computes
   * advance_request_amount: percent of the total TTC (recalculated with the draft), or the fixed TND
   * amount (refused above the total). It is a payment condition, never a payment (FR-023).
   */
  advance_request_mode?: AdvanceRequestMode;
  advance_request_value?: number | null;
  /** FODEC rate, 0 or 1 % (D18). Prefilled from companies.default_fodec_rate on a new devis. */
  fodec_rate?: number;
};

export type AdvanceRequestMode = "none" | "fixed" | "percent";

/** How an offer was communicated (FR-027). Recorded only by the explicit "Avez-vous envoyé ?" step. */
export type CommunicationMethod =
  | "whatsapp"
  | "email"
  | "in_person"
  | "printed"
  | "phone"
  | "other";

/** How the customer accepted (D06.3). Stored rows may also read `legacy` (backfilled before Phase 3). */
export type AcceptanceMethod = "signed_paper" | "in_person" | "whatsapp" | "email" | "phone";

export type QuoteRevisionStatus = "offered" | "accepted" | "rejected" | "superseded" | "withdrawn";

/** Customer-visible content frozen when an offer is communicated. Never contains internal notes. */
export type QuoteRevisionSnapshot = {
  schema_version: 1;
  quote_id: string;
  quote_number: string;
  quote_type: QuoteType;
  rounding_contract_version: string | null;
  /** True for R1 rows created from existing data in Phase 3: not what was communicated at the time. */
  backfilled?: boolean;
  snapshot_taken_at?: string;
  issuer: {
    company_id: string;
    name: string;
    legal_name: string | null;
    tax_id: string | null;
    address: string | null;
    phone: string | null;
    email: string | null;
    /** Only in snapshots taken before companies.logo_url was retired; the logo lives in layout_snapshot. */
    logo_url?: string | null;
    currency: string;
    vat_status: string | null;
  };
  customer: {
    customer_id: string;
    customer_type: "particulier" | "entreprise" | null;
    name: string;
    legal_name: string | null;
    tax_id: string | null;
    phone: string | null;
    whatsapp: string | null;
    email: string | null;
    address: string | null;
    billing_address: string | null;
    contact_person: string | null;
  };
  terms: {
    customer_id: string;
    chantier: {
      project_label: string | null;
      installation_address: string | null;
      site_contact_name: string | null;
      site_contact_phone: string | null;
    };
    lines: {
      position: number;
      description: string | null;
      product_type: string;
      category: string | null;
      location_label: string | null;
      unit: string;
      width_mm: number | null;
      height_mm: number | null;
      length_mm: number | null;
      width: number | null;
      height: number | null;
      dimension_source: "mm_entry" | "migrated_from_m" | "legacy_m";
      quantity: number;
      unit_price: number;
      total: number;
    }[];
    totals: {
      subtotal: number;
      discount: number;
      transport: number;
      installation: number;
      tax_rate: number;
      tax_base: number | null;
      tax_amount: number;
      total: number;
    };
    advance_request: { mode: AdvanceRequestMode; value: number | null; amount: number | null };
    customer_notes: string | null;
    conditions: string | null;
    valid_until: string | null;
  };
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
