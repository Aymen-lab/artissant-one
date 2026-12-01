import { UNITS } from "@/shared/lib/format";

type Sized = { width: number | null; height: number | null; unit: string | null };

/** Prototype D.dims: "w x h" for surfaces, the length for linear units, "-" otherwise. */
export function noteDims(l: Sized) {
  if (l.unit === "m2" && (l.width || l.height)) return `${l.width ?? "-"} x ${l.height ?? "-"}`;
  if (l.unit === "ml" && l.width) return `${l.width}`;
  return "-";
}

/** Unit label; legacy `forfait` lines read as pieces (D11.4). */
export const unitLabel = (unit: string | null) =>
  unit ? (UNITS[unit === "forfait" ? "piece" : unit] ?? unit) : "-";

export const qty = (v: number | string | null | undefined) =>
  Number(v || 0).toLocaleString("fr-FR", { maximumFractionDigits: 3 });

/** Documents carry the full date (prototype ddate). */
export const ddate = (d: string | null | undefined) =>
  d ? d.slice(0, 10).split("-").reverse().join("/") : "—";
