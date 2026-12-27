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

const TN_DATE = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Africa/Tunis",
  day: "numeric",
  month: "long",
  year: "numeric",
});
const TN_DATE_TIME = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Africa/Tunis",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** A UTC timestamp shown as a Tunisian calendar date: "2 décembre 2026". */
export function tnDate(iso: string | null | undefined) {
  return iso ? TN_DATE.format(new Date(iso)) : "—";
}

/** A UTC timestamp with its Tunisian local time: "2 déc. 2026, 14:05". */
export function tnDateTime(iso: string | null | undefined) {
  return iso ? TN_DATE_TIME.format(new Date(iso)) : "—";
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

/** Elapsed days in words: "aujourd'hui", "hier", "il y a 3 jours" (never "il y a 0 jours"). */
export const ago = (days: number) =>
  days <= 0 ? "aujourd'hui" : days === 1 ? "hier" : `il y a ${days} jours`;

/** A quote revision in words: nothing for the first version, "révision 2" afterwards (no "R1", I5). */
export const revisionLabel = (no: number | null | undefined) =>
  no && no > 1 ? `révision ${no}` : "";
