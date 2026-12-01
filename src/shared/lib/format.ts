// Display formatting shared by every screen (prototype design/full-ui/data.js helpers).

const FMT = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const MONTHS = [
  "janv.",
  "févr.",
  "mars",
  "avr.",
  "mai",
  "juin",
  "juil.",
  "août",
  "sept.",
  "oct.",
  "nov.",
  "déc.",
];

/** "12 345,678" (prototype D.tnd). */
export const tnd = (v: number | string | null | undefined) =>
  FMT.format(Math.round(Number(v ?? 0) * 1000) / 1000);

/** Integer and decimal parts for the large Home figure (prototype D.tndParts). */
export function tndParts(v: number) {
  const s = tnd(v);
  const i = s.lastIndexOf(",");
  return { int: s.slice(0, i), dec: s.slice(i + 1) };
}

/** "1 déc." or "1 déc. 2025" outside the current year (prototype D.dfmt). */
export function dfmt(d: string | null | undefined) {
  if (!d) return "—";
  const [y, m, j] = d.slice(0, 10).split("-").map(Number);
  return `${j} ${MONTHS[m - 1]}${y !== new Date().getFullYear() ? ` ${y}` : ""}`;
}

/** Local ISO date (YYYY-MM-DD) for "today" comparisons. */
export function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Days from `a` to `b` (default today), as in prototype D.days. */
export function days(a: string, b = todayIso()) {
  return Math.round((new Date(b).getTime() - new Date(a.slice(0, 10)).getTime()) / 864e5);
}

export function initials(name: string) {
  return name
    .replace(/^(Société|Hôtel|Clinique)\s+/, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

/** "12 345,678 TND" for plain text (WhatsApp and e-mail bodies). */
export function formatTND(n: number | null | undefined) {
  return `${tnd(n)} TND`;
}

export function formatDate(d: string | Date | null | undefined) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export const PRODUCT_TYPES: Record<string, string> = {
  fenetres: "Fenêtres",
  portes: "Portes",
  baies_vitrees: "Baies vitrées",
  volet_roulant: "Volet roulant",
  garde_corps: "Garde-corps",
  brise_soleil: "Brise soleil",
  mur_rideau: "Mur rideau",
  autre: "Autre",
};

export const UNITS: Record<string, string> = {
  m2: "m²",
  ml: "ml",
  piece: "pièce",
  forfait: "forfait",
};
