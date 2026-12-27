import { metresToMm } from "@/shared/lib/money";
import { fromCompany, fromSnapshot, type DocSettings } from "@/shared/documents/doc-settings";
import type { InvoiceDetail } from "./invoices.api";
import type { InvoiceMoney } from "./invoice-domain";
import { INVOICES_COPY } from "./invoices.copy";

const C = INVOICES_COPY.doc;

type Party = {
  name: string;
  legal?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  mf?: string | null;
};

export type InvoiceDocLine = {
  id: string;
  designation: string;
  dims: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  total: number;
};

/** Everything the A4 template prints (prototype docs.js docModel("f")). */
export type InvoiceDocModel = {
  draft: boolean;
  no: string | null;
  date: string | null;
  due: string | null;
  ref: string | null;
  company: Party & { terms?: string | null };
  /** Letterhead: frozen at issue (issuer_snapshot.doc), current settings for a draft. */
  doc: DocSettings;
  customer: Party;
  site: { project: string; address: string };
  lines: InvoiceDocLine[];
  totals: {
    gross: number;
    discount: number;
    transport: number;
    pose: number;
    ht: number;
    fodecRate: number;
    fodec: number;
    vatRate: number;
    vat: number;
    ttc: number;
  };
  advances: number;
  net: number;
  notes?: string | null;
};

type Snapshot = Record<string, string | null | undefined> | null;
const snap = (v: unknown) => (v && typeof v === "object" ? (v as Snapshot) : null);

const dims = (l: {
  unit: string;
  width: number | null;
  height: number | null;
  width_mm: number | null;
  height_mm: number | null;
  length_mm: number | null;
}) => {
  const w = l.width_mm ?? metresToMm(l.width ?? 0);
  const h = l.height_mm ?? metresToMm(l.height ?? 0);
  if (l.unit === "m2") return `${w} × ${h} mm`;
  if (l.unit === "ml") return `${l.length_mm ?? w} mm`;
  return "—";
};

/**
 * Build the document from the invoice detail. Issued invoices print their frozen snapshots and
 * invoice_lines (FR-083); a draft previews the current agreed scope and live parties.
 */
export function invoiceDocModel(d: InvoiceDetail, m: InvoiceMoney): InvoiceDocModel {
  const inv = d.inv;
  const issued = inv.issue_state === "issued";
  const company = d.company;
  const cust = inv.customers;
  const issuer = issued ? snap(inv.issuer_snapshot) : null;
  const billed = issued ? snap(inv.customer_snapshot) : null;
  const site = issued ? snap(inv.chantier_snapshot) : null;
  const scope = d.scope;
  const lines: InvoiceDocLine[] =
    issued && d.invoiceLines.length
      ? d.invoiceLines.map((l) => ({
          id: l.id,
          designation: l.designation,
          dims: l.dimensions || "—",
          quantity: Number(l.quantity),
          unit: l.unit,
          unitPrice: Number(l.unit_price),
          total: Number(l.line_total),
        }))
      : d.scopeLines.map((l) => ({
          id: l.id,
          designation: l.description || l.product_type,
          dims: dims(l),
          quantity: Number(l.quantity),
          unit: l.unit,
          unitPrice: Number(l.unit_price),
          total: Number(l.total),
        }));
  const gross = Number(scope?.subtotal ?? 0);
  const discount = Number(scope?.discount ?? 0);
  const transport = Number(scope?.transport ?? 0);
  const pose = Number(scope?.installation ?? 0);
  return {
    draft: !issued,
    no: inv.invoice_number,
    date: (inv.issued_at ?? inv.created_at)?.slice(0, 10) ?? null,
    due: inv.due_date,
    ref: inv.quotes?.quote_number ? C.quoteRef(inv.quotes.quote_number) : null,
    company: {
      name: issuer?.name ?? company?.name ?? "",
      legal: issuer?.legal_name ?? company?.legal_name,
      address: issuer?.address ?? company?.address,
      phone: issuer?.phone ?? company?.phone,
      email: issuer?.email ?? company?.email,
      mf: issuer?.tax_id ?? company?.tax_id,
      terms: company?.payment_terms,
    },
    // Invoices issued before the layout settings have no `doc`: the defaults, never today's settings.
    doc: issued
      ? fromSnapshot((inv.issuer_snapshot as { doc?: unknown } | null)?.doc)
      : fromCompany(company),
    customer: {
      name: billed?.name ?? cust?.name ?? "",
      legal: billed?.legal_name ?? cust?.legal_name,
      address: billed?.address ?? cust?.billing_address ?? cust?.address,
      phone: billed?.phone ?? cust?.phone,
      mf: billed?.tax_id ?? cust?.tax_id,
    },
    site: {
      project:
        site?.project_label ??
        scope?.project_label ??
        scope?.project_name ??
        inv.quotes?.project_name ??
        "",
      address: site?.installation_address ?? scope?.installation_address ?? "",
    },
    lines,
    totals: {
      gross,
      discount,
      transport,
      pose,
      ht: Number(scope?.tax_base ?? gross - discount + transport + pose),
      fodecRate: Number(scope?.fodec_rate ?? 0),
      fodec: Number(scope?.fodec_amount ?? 0),
      vatRate: Number(scope?.tax_rate ?? 0),
      vat: Number(scope?.tax_amount ?? 0),
      ttc: m.total,
    },
    // An issued invoice prints the advances deducted when it was issued, whatever happens to the payments
    // afterwards (its payment status moves; its document does not). Drafts preview the live deduction.
    advances: d.issuedAdvances ?? m.advances,
    net: Math.max(0, m.total - (d.issuedAdvances ?? m.advances)),
    notes: scope?.customer_notes,
  };
}
