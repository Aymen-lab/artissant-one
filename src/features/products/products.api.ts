import { supabase } from "@/integrations/supabase/client";
import type { Product, ProductDraft, ProductFilter } from "./products.types";

function normalizeProductDraft(product: ProductDraft) {
  return {
    name: product.name.trim(),
    product_type: product.product_type.trim(),
    unit: product.unit,
    base_price: Number(product.base_price || 0),
    is_active: product.is_active,
  };
}

export async function fetchProducts(companyId: string, filter: ProductFilter = "all") {
  let query = supabase
    .from("products")
    .select("*")
    .eq("company_id", companyId)
    .order("updated_at", { ascending: false });

  if (filter === "active") query = query.eq("is_active", true);
  if (filter === "inactive") query = query.eq("is_active", false);

  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as Product[];
}

export async function fetchActiveProducts(companyId: string) {
  const { data, error } = await supabase
    .from("products")
    .select("*")
    .eq("company_id", companyId)
    .eq("is_active", true)
    .order("name");

  if (error) throw error;
  return (data ?? []) as Product[];
}

export async function createProduct({
  companyId,
  createdBy,
  product,
}: {
  companyId: string;
  createdBy?: string | null;
  product: ProductDraft;
}) {
  const { data, error } = await supabase
    .from("products")
    .insert({
      ...normalizeProductDraft(product),
      company_id: companyId,
      created_by: createdBy ?? null,
    })
    .select("*")
    .single();

  if (error) throw error;
  return data as Product;
}

export async function updateProduct(productId: string, product: ProductDraft) {
  const { data, error } = await supabase
    .from("products")
    .update(normalizeProductDraft(product))
    .eq("id", productId)
    .select("*")
    .single();

  if (error) throw error;
  return data as Product;
}

export async function setProductActive(productId: string, isActive: boolean) {
  const { data, error } = await supabase
    .from("products")
    .update({ is_active: isActive })
    .eq("id", productId)
    .select("*")
    .single();

  if (error) throw error;
  return data as Product;
}
