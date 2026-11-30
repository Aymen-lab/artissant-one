export const PRODUCT_TYPE_SUGGESTIONS = [
  "Fenêtre",
  "Porte",
  "Porte-fenêtre",
  "Volet",
  "Moustiquaire",
  "Accessoire",
  "Pose",
  "Transport",
] as const;

export const PRODUCT_UNITS = ["m2", "ml", "piece", "forfait"] as const;

export type ProductUnit = (typeof PRODUCT_UNITS)[number];

export type Product = {
  id: string;
  company_id: string;
  name: string;
  product_type: string;
  unit: ProductUnit;
  base_price: number;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type ProductDraft = {
  name: string;
  product_type: string;
  unit: ProductUnit;
  base_price: number;
  is_active: boolean;
};

export type ProductFilter = "all" | "active" | "inactive";
