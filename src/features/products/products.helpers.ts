import type { Product, ProductFilter } from "./products.types";
import type { QuoteLineDraft } from "@/features/quotes/quote.types";

const productNameOrder = new Intl.Collator("fr-FR", { numeric: true, sensitivity: "base" });

function normalizeSearch(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("fr-FR")
    .trim()
    .replace(/\s+/g, " ");
}

function matchRank(name: string, type: string, query: string) {
  if (name === query) return 0;
  if (name.startsWith(query)) return 1;
  if (type === query) return 2;
  if (type.startsWith(query)) return 3;
  return 4;
}

export function filterProducts(products: Product[], search: string, filter: ProductFilter) {
  const visible = products.filter((product) => {
    if (filter === "active" && !product.is_active) return false;
    if (filter === "inactive" && product.is_active) return false;
    return true;
  });
  const query = normalizeSearch(search);
  if (!query) return visible;

  const words = query.split(" ");
  return visible
    .flatMap((product) => {
      const name = normalizeSearch(product.name);
      const type = normalizeSearch(product.product_type);
      if (!words.every((word) => name.includes(word) || type.includes(word))) return [];
      return [{ product, rank: matchRank(name, type, query) }];
    })
    .sort((a, b) => a.rank - b.rank || productNameOrder.compare(a.product.name, b.product.name))
    .map(({ product }) => product);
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
