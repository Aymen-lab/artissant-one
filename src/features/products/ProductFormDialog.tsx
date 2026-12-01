import { useEffect, useState } from "react";
import { BDrawer } from "@/shared/components/BDrawer";
import { UNITS } from "@/shared/lib/format";
import { PRODUCTS_COPY as C } from "./products.copy";
import type { Product, ProductDraft } from "./products.types";
import { PRODUCT_TYPE_SUGGESTIONS, PRODUCT_UNITS } from "./products.types";

const EMPTY_PRODUCT: ProductDraft = {
  name: "",
  product_type: "Fenêtre",
  unit: "m2",
  base_price: 0,
  is_active: true,
};

/** Prototype productForm() drawer. D11.4: `forfait` is offered only to products already using it. */
export function ProductFormDialog({
  open,
  product,
  saving,
  onOpenChange,
  onSave,
}: {
  open: boolean;
  product?: Product | null;
  saving: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (product: ProductDraft) => void;
}) {
  const [draft, setDraft] = useState<ProductDraft>(EMPTY_PRODUCT);
  const [price, setPrice] = useState("");
  const [nameErr, setNameErr] = useState(false);

  useEffect(() => {
    if (!open) return;
    const next = product
      ? {
          name: product.name,
          product_type: product.product_type,
          unit: product.unit,
          base_price: Number(product.base_price || 0),
          is_active: product.is_active,
        }
      : EMPTY_PRODUCT;
    setDraft(next);
    setPrice(String(next.base_price).replace(".", ","));
    setNameErr(false);
  }, [open, product]);

  const types: string[] = [...PRODUCT_TYPE_SUGGESTIONS];
  if (draft.product_type && !types.includes(draft.product_type)) types.push(draft.product_type);
  const units = PRODUCT_UNITS.filter((u) => u !== "forfait" || product?.unit === "forfait");

  const submit = () => {
    if (!draft.name.trim()) {
      setNameErr(true);
      return;
    }
    onSave({
      ...draft,
      name: draft.name.trim(),
      base_price: parseFloat(price.replace(",", ".")) || 0,
    });
  };

  return (
    <BDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={product ? C.editTitle : C.newProduct}
      footer={
        <>
          <button
            type="button"
            className="btn"
            onClick={() => onOpenChange(false)}
            disabled={saving}
          >
            {C.cancel}
          </button>
          <button type="button" className="btn btn-dark" onClick={submit} disabled={saving}>
            {C.save}
          </button>
        </>
      }
    >
      <div className="form">
        <div className="field">
          <label htmlFor="pn">{C.name}</label>
          <input
            className="inp"
            id="pn"
            data-autofocus
            value={draft.name}
            aria-invalid={nameErr || undefined}
            aria-describedby={nameErr ? "pnErr" : undefined}
            onChange={(e) => {
              setDraft({ ...draft, name: e.target.value });
              if (nameErr && e.target.value.trim()) setNameErr(false);
            }}
          />
          <span className="err" id="pnErr" hidden={!nameErr}>
            {C.nameRequired}
          </span>
        </div>
        <div className="field">
          <label htmlFor="pt">{C.type}</label>
          <select
            className="inp"
            id="pt"
            value={draft.product_type}
            onChange={(e) => setDraft({ ...draft, product_type: e.target.value })}
          >
            {types.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <span className="flabel" id="pu-l">
            {C.unit}
          </span>
          <div className="segc" role="group" aria-labelledby="pu-l">
            {units.map((u) => (
              <button
                key={u}
                type="button"
                aria-pressed={draft.unit === u}
                onClick={() => setDraft({ ...draft, unit: u })}
              >
                {UNITS[u] ?? u}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <label htmlFor="pp">{C.price}</label>
          <input
            className="inp"
            id="pp"
            inputMode="decimal"
            value={price}
            aria-describedby="pp-h"
            onChange={(e) => setPrice(e.target.value)}
          />
          <span className="hint" id="pp-h">
            {C.priceHint}
          </span>
        </div>
        <label className="check">
          <input
            type="checkbox"
            checked={draft.is_active}
            onChange={(e) => setDraft({ ...draft, is_active: e.target.checked })}
          />
          <span>{C.active}</span>
        </label>
      </div>
    </BDrawer>
  );
}
