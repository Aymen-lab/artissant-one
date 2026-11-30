import type { Product, ProductFilter } from "./products.types";
import type { QuoteLineDraft } from "@/features/quotes/quote.types";

export function filterProducts(products: Product[], search: string, filter: ProductFilter) {
  const needle = search.trim().toLocaleLowerCase("fr-FR");
  return products.filter((product) => {
    if (filter === "active" && !product.is_active) return false;
    if (filter === "inactive" && product.is_active) return false;
    if (!needle) return true;
    return `${product.name} ${product.product_type}`.toLocaleLowerCase("fr-FR").includes(needle);
  });
}

export function summarizeProducts(products: Product[]) {
  const active = products.filter((product) => product.is_active).length;
  const inactive = products.length - active;
  const typeCounts = new Map<string, number>();
  let latest: Product | null = null;

  for (const product of products) {
    typeCounts.set(product.product_type, (typeCounts.get(product.product_type) ?? 0) + 1);
    if (!latest || new Date(product.updated_at) > new Date(latest.updated_at)) latest = product;
  }

  const [mainType = "-"] = [...typeCounts.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];

  return { active, inactive, mainType, latest };
}

export function productToQuoteLine(product: Product): QuoteLineDraft {
  return {
    product_id: product.id,
    category: "Cuisine",
    product_type: "autre",
    description: product.name,
    width: 0,
    height: 0,
    quantity: 1,
    unit: product.unit,
    unit_price: Number(product.base_price || 0),
  };
}
