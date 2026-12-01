import { PRODUCT_TYPES } from "@/shared/lib/format";

type Row = Record<string, any>;

const mm = (l: Row, k: "width" | "height") =>
  l[`${k}_mm`] ?? (l[k] != null ? Math.round(Number(l[k]) * 1000) : null);

/** "1200 × 1350 mm", "2400 mm" or "—" (prototype D.dims). */
export function lineDims(l: Row) {
  if (l.unit === "m2") return `${mm(l, "width") ?? "—"} × ${mm(l, "height") ?? "—"} mm`;
  if (l.unit === "ml") return `${l.length_mm ?? mm(l, "width") ?? "—"} mm`;
  return "—";
}

/** The line's designation: its description, else the product type. */
export const lineLabel = (l: Row) =>
  l.description?.trim() || PRODUCT_TYPES[l.product_type] || l.product_type || "Ligne";
