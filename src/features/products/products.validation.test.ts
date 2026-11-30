import { describe, expect, it } from "vitest";
import { validateProductDraft } from "./products.validation";

const valid = {
  name: "Fenêtre aluminium",
  product_type: "Fenêtre",
  unit: "m2" as const,
  base_price: 1000,
  is_active: true,
};

describe("product validation", () => {
  it("rejects an empty name", () => {
    expect(validateProductDraft({ ...valid, name: " " }).ok).toBe(false);
  });

  it("rejects an empty product type", () => {
    expect(validateProductDraft({ ...valid, product_type: "" }).ok).toBe(false);
  });

  it("accepts suggested and custom product types", () => {
    expect(validateProductDraft({ ...valid, product_type: "Fenêtre" }).ok).toBe(true);
    expect(validateProductDraft({ ...valid, product_type: "Pergola aluminium" }).ok).toBe(true);
  });

  it("rejects unsupported units and negative prices", () => {
    expect(validateProductDraft({ ...valid, unit: "kg" as any }).ok).toBe(false);
    expect(validateProductDraft({ ...valid, base_price: -1 }).ok).toBe(false);
  });
});
