import { z } from "zod";
import { PRODUCT_UNITS, type ProductDraft } from "./products.types";

export const productSchema = z.object({
  name: z.string().trim().min(1, "La désignation est obligatoire").max(140),
  product_type: z.string().trim().min(1, "Le type de produit est obligatoire").max(80),
  unit: z.enum(PRODUCT_UNITS),
  base_price: z.coerce.number().min(0, "Le prix doit être positif"),
  is_active: z.boolean(),
});

export function validateProductDraft(value: ProductDraft) {
  const parsed = productSchema.safeParse(value);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Produit invalide" };
  }
  return { ok: true as const, data: parsed.data };
}
