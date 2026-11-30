import type { Database } from "@/integrations/supabase/types";

type InvoiceRow = Database["public"]["Tables"]["invoices"]["Row"];

/** Invoice list row with the embedded customer summary used by the list page. */
export type InvoiceListItem = InvoiceRow & {
  customers: {
    id: string;
    name: string | null;
    phone: string | null;
    whatsapp?: string | null;
  } | null;
  quotes?: { id: string; quote_number: string | null; project_name?: string | null } | null;
};

export type InvoiceLineSnapshot = {
  id: string;
  invoice_id: string;
  designation: string;
  product_type: string | null;
  category: string | null;
  dimensions: string | null;
  quantity: number;
  unit: string;
  unit_price: number;
  line_total: number;
  position: number;
};
