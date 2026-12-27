import { supabase } from "@/integrations/supabase/client";
import type { Database, Json } from "@/integrations/supabase/types";
import { throwRpcError } from "@/shared/lib/rpc-errors";
import { DOC_ASSETS_BUCKET } from "@/shared/documents/doc-settings";

export type Company = Database["public"]["Tables"]["companies"]["Row"];

/** Load the company profile for the settings form. */
export async function fetchCompany(companyId: string) {
  const { data, error } = await supabase.from("companies").select("*").eq("id", companyId).single();
  if (error) throw error;
  return data;
}

export type CompanyProfileUpdate = {
  name?: string;
  phone?: string;
  address?: string;
  email?: string;
  tax_id?: string;
  currency?: string;
  default_tax?: number;
  default_fodec_rate?: number;
  payment_terms?: string;
  legal_name?: string;
  default_quote_validity_days?: number;
};

/** Persist editable company profile fields (Owner/Admin, update_company_profile RPC). */
export async function updateCompany(_companyId: string, values: CompanyProfileUpdate) {
  const { error } = await supabase.rpc("update_company_profile", {
    p_payload: values as unknown as Json,
  });
  if (error) throwRpcError(error);
}

/** Keys of update_document_settings: only the keys present are written (Owner/Admin). */
export type DocumentSettingsUpdate = {
  doc_template?: string;
  doc_accent?: string;
  doc_logo_path?: string | null;
  doc_stamp_path?: string | null;
  doc_rc?: string | null;
  doc_bank_name?: string | null;
  doc_rib?: string | null;
  doc_preprinted?: boolean;
  doc_margin_top_mm?: number;
  doc_margin_bottom_mm?: number;
  doc_amount_in_words?: boolean;
};

export async function updateDocumentSettings(values: DocumentSettingsUpdate) {
  const { error } = await supabase.rpc("update_document_settings", {
    p_payload: values as unknown as Json,
  });
  if (error) throwRpcError(error);
}

const EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/svg+xml": "svg",
};

/**
 * Upload a logo or stamp under a new unique name (never overwritten: issued documents keep
 * pointing at their file) and return the path to save in the settings.
 */
export async function uploadDocAsset(companyId: string, kind: "logo" | "stamp", file: File) {
  const path = `${companyId}/${kind}/${crypto.randomUUID()}.${EXT[file.type] ?? "png"}`;
  const { error } = await supabase.storage
    .from(DOC_ASSETS_BUCKET)
    .upload(path, file, { contentType: file.type, upsert: false });
  if (error) throwRpcError(error);
  return path;
}

/** Ids of the latest invoice and quote, for the layout preview on real data. */
export async function fetchPreviewDocumentIds(companyId: string) {
  const [invoiceRes, quoteRes] = await Promise.all([
    supabase
      .from("invoices")
      .select("id")
      .eq("company_id", companyId)
      .is("cancelled_at", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("quotes")
      .select("id")
      .eq("company_id", companyId)
      .neq("quote_type", "amendment")
      .is("archived_at", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (invoiceRes.error) throw invoiceRes.error;
  if (quoteRes.error) throw quoteRes.error;
  return { invoiceId: invoiceRes.data?.id ?? null, quoteId: quoteRes.data?.id ?? null };
}
