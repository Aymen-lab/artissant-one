import { describe, expect, it } from "vitest";
import { filterProducts, productToQuoteLine } from "./products.helpers";
import type { Product } from "./products.types";

const products: Product[] = [
  {
    id: "1",
    company_id: "c1",
    name: "Fenêtre aluminium",
    product_type: "Fenêtre",
    unit: "m2",
    base_price: 1000,
    is_active: true,
    created_by: null,
    created_at: "2026-01-01",
    updated_at: "2026-01-01",
  },
  {
    id: "2",
    company_id: "c1",
    name: "Transport chantier",
    product_type: "Transport",
    unit: "forfait",
    base_price: 300,
    is_active: false,
    created_by: null,
    created_at: "2026-01-02",
    updated_at: "2026-01-02",
  },
];

describe("filterProducts", () => {
  it("searches by name and product type", () => {
    expect(filterProducts(products, "aluminium", "all")).toHaveLength(1);
    expect(filterProducts(products, "transport", "all")).toHaveLength(1);
  });

  it("filters active and inactive products", () => {
    expect(filterProducts(products, "", "active").map((product) => product.id)).toEqual(["1"]);
    expect(filterProducts(products, "", "inactive").map((product) => product.id)).toEqual(["2"]);
  });

  it("copies product values as a quote-line snapshot", () => {
    const line = productToQuoteLine(products[0]);

    expect(line).toMatchObject({
      product_id: "1",
      description: "Fenêtre aluminium",
      unit: "m2",
      unit_price: 1000,
      product_type: "autre",
    });

    const changed = { ...products[0], name: "Fenêtre renommée", base_price: 1100 };
    expect(line.description).not.toBe(productToQuoteLine(changed).description);
    expect(line.unit_price).toBe(1000);
  });
});
