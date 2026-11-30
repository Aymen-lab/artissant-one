import { supabase } from "@/integrations/supabase/client";
import type { Database, Json } from "@/integrations/supabase/types";
import { throwRpcError } from "@/shared/lib/rpc-errors";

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
