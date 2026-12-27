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

  it("puts exact names, name prefixes and matching types ahead of partial matches", () => {
    const catalogue = [
      { ...products[0], name: "Moteur PANDA 50 pour volet", product_type: "Moteur" },
      { ...products[0], name: "Ensemble roulant", product_type: "Volet roulant" },
      { ...products[0], name: "Volet roulant 10", product_type: "Volet" },
      { ...products[0], name: "Volet roulant 2", product_type: "Volet" },
      { ...products[0], name: "Volet", product_type: "Volet" },
    ];

    expect(filterProducts(catalogue, "volet", "all").map(({ name }) => name)).toEqual([
      "Volet",
      "Volet roulant 2",
      "Volet roulant 10",
      "Ensemble roulant",
      "Moteur PANDA 50 pour volet",
    ]);
    expect(filterProducts(catalogue, "MOTEUR", "all")).toEqual([catalogue[0]]);
    expect(filterProducts(catalogue, "  PANDA   50  ", "all")).toEqual([catalogue[0]]);
  });

  it("matches all words across names and types, ignoring case and accents", () => {
    const catalogue = [
      { ...products[0], name: "Fenêtre 10" },
      { ...products[0], name: "Battant 2", product_type: "Fenêtre" },
      { ...products[0], name: "Fenêtre aluminium 2" },
      { ...products[0], name: "Fenêtre 2" },
      { ...products[1], name: "Fenêtre 2 inactive" },
    ];

    expect(filterProducts(catalogue, "fENETRE 2", "active").map(({ name }) => name)).toEqual([
      "Fenêtre 2",
      "Battant 2",
      "Fenêtre aluminium 2",
    ]);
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
