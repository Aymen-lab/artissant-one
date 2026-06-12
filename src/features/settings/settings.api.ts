import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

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
  default_tax: number;
  payment_terms?: string;
};

/** Persist editable company profile fields. */
export async function updateCompany(companyId: string, values: CompanyProfileUpdate) {
  const { error } = await supabase.from("companies").update(values).eq("id", companyId);
  if (error) throw error;
}
