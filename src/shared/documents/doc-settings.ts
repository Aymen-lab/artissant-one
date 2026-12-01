import type { CSSProperties } from "react";

// Letterhead settings of the A4 documents (prototype docs.js `D.company.doc`, route
// "#/parametres/documents"). Drafts render the current company settings; issued invoices,
// delivered notes and offered/accepted quote revisions render the snapshot frozen by the database.

export const DOC_TEMPLATES = ["classique", "moderne", "compact"] as const;
export type DocTemplate = (typeof DOC_TEMPLATES)[number];

export type DocSettings = {
  template: DocTemplate;
  accent: string;
  logoPath: string | null;
  stampPath: string | null;
  rc: string | null;
  bank: string | null;
  rib: string | null;
  preprinted: boolean;
  /** Reserved top / bottom margins of pre-printed paper, in mm. */
  mt: number;
  mb: number;
  words: boolean;
};

export const DEFAULT_DOC_SETTINGS: DocSettings = {
  template: "classique",
  accent: "#0F1F3D",
  logoPath: null,
  stampPath: null,
  rc: null,
  bank: null,
  rib: null,
  preprinted: false,
  mt: 40,
  mb: 25,
  words: true,
};

export const DOC_ASSETS_BUCKET = "company-assets";

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw | null =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : null;
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);
const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
const mm = (v: unknown, d: number) => {
  const n = typeof v === "number" ? v : Number.parseInt(String(v ?? ""), 10);
  return Number.isFinite(n) ? Math.min(120, Math.max(0, Math.round(n))) : d;
};
const template = (v: unknown): DocTemplate =>
  DOC_TEMPLATES.includes(v as DocTemplate) ? (v as DocTemplate) : DEFAULT_DOC_SETTINGS.template;
const accent = (v: unknown) =>
  typeof v === "string" && /^#[0-9A-Fa-f]{6}$/.test(v) ? v : DEFAULT_DOC_SETTINGS.accent;

/** Current settings from a `companies` row (doc_* columns). */
export function fromCompany(row: unknown): DocSettings {
  const r = obj(row);
  if (!r) return DEFAULT_DOC_SETTINGS;
  const d = DEFAULT_DOC_SETTINGS;
  return {
    template: template(r.doc_template),
    accent: accent(r.doc_accent),
    logoPath: str(r.doc_logo_path),
    stampPath: str(r.doc_stamp_path),
    rc: str(r.doc_rc),
    bank: str(r.doc_bank_name),
    rib: str(r.doc_rib),
    preprinted: bool(r.doc_preprinted, d.preprinted),
    mt: mm(r.doc_margin_top_mm, d.mt),
    mb: mm(r.doc_margin_bottom_mm, d.mb),
    words: bool(r.doc_amount_in_words, d.words),
  };
}

/** Frozen settings (company_doc_snapshot() JSON); the defaults when there is none. */
export function fromSnapshot(json: unknown): DocSettings {
  const r = obj(json);
  if (!r) return DEFAULT_DOC_SETTINGS;
  const d = DEFAULT_DOC_SETTINGS;
  return {
    template: template(r.template),
    accent: accent(r.accent),
    logoPath: str(r.logo_path),
    stampPath: str(r.stamp_path),
    rc: str(r.rc),
    bank: str(r.bank_name),
    rib: str(r.rib),
    preprinted: bool(r.preprinted, d.preprinted),
    mt: mm(r.margin_top_mm, d.mt),
    mb: mm(r.margin_bottom_mm, d.mb),
    words: bool(r.amount_in_words, d.words),
  };
}

/** The issuer printed on a document. */
export type DocParty = {
  name: string;
  legal?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  mf?: string | null;
  terms?: string | null;
};

/** Issuer from a companies row. */
export function partyFromCompany(row: unknown): DocParty {
  const r = obj(row) ?? {};
  return {
    name: str(r.name) ?? "",
    legal: str(r.legal_name),
    address: str(r.address),
    phone: str(r.phone),
    email: str(r.email),
    mf: str(r.tax_id),
    terms: str(r.payment_terms),
  };
}

/** Issuer frozen in a layout snapshot; null when the snapshot has no identity. */
export function partyFromSnapshot(json: unknown): DocParty | null {
  const r = obj(json);
  if (!r || !("name" in r)) return null;
  return partyFromCompany(r);
}

/** Prototype docHTML: `<article class="a4 t-… pre" style="--acc;--mt;--mb">`. */
export function a4Props(s: DocSettings): { className: string; style: CSSProperties } {
  return {
    className: `a4 t-${s.template}${s.preprinted ? " pre" : ""}`,
    style: s.preprinted
      ? ({ "--acc": s.accent, "--mt": `${s.mt}mm`, "--mb": `${s.mb}mm` } as CSSProperties)
      : ({ "--acc": s.accent } as CSSProperties),
  };
}
