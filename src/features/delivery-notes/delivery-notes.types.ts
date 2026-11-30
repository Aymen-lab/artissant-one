export type DeliveryNoteStatus = "draft" | "delivered" | "cancelled";

export type DeliveryNoteLine = {
  id: string;
  delivery_note_id: string;
  source_quote_line_id: string | null;
  description: string;
  product_type: string | null;
  width: number | null;
  height: number | null;
  ordered_quantity: number | null;
  already_delivered_quantity: number | null;
  quantity: number;
  unit: string | null;
  sort_order: number;
};

export type DeliveryNote = {
  id: string;
  company_id: string;
  customer_id: string;
  invoice_id: string | null;
  quote_id: string | null;
  delivery_number: string;
  delivery_date: string;
  status: DeliveryNoteStatus;
  delivery_address: string | null;
  notes: string | null;
  received_by: string | null;
  delivered_at: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  created_at: string;
  customers?: { name: string | null; phone?: string | null; address?: string | null } | null;
  invoices?: { invoice_number: string | null } | null;
  quotes?: { quote_number: string | null } | null;
  delivery_note_lines?: DeliveryNoteLine[];
};

export type DeliveryCandidate = {
  source_quote_line_id: string;
  description: string;
  product_type: string | null;
  width: number | null;
  height: number | null;
  ordered_quantity: number;
  already_delivered_quantity: number;
  reserved_quantity: number;
  confirmed_delivered_quantity: number;
  draft_reserved_quantity: number;
  remaining_quantity: number;
  remaining_available_quantity: number;
  unit: string | null;
  sort_order: number;
};

export type DeliveryProgress = {
  ordered: number;
  delivered: number;
  status: "none" | "partial" | "delivered";
};
