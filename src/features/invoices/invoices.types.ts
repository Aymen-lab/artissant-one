import type { Database } from "@/integrations/supabase/types";

type InvoiceRow = Database["public"]["Tables"]["invoices"]["Row"];

/** Invoice list row with the embedded customer summary used by the list page. */
export type InvoiceListItem = InvoiceRow & {
  customers: { name: string | null; phone: string | null } | null;
};
