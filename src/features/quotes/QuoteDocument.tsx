import { useEffect, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { tnd, UNITS } from "@/shared/lib/format";
import {
  a4Props,
  fromCompany,
  fromSnapshot,
  partyFromCompany,
  partyFromSnapshot,
  type DocSettings,
} from "@/shared/documents/doc-settings";
import { DocBrand, DocFooter, DocStamp } from "@/shared/documents/DocParts";
import { amountWords } from "./amount-words";
import { lineDims, lineLabel } from "./quote-line-format";
import { fetchRevisionLayout } from "./quote-revisions.api";

// The A4 quote (prototype docs.js docModel("q") + docHTML), on the stored quote, lines and company.
// A quote whose current revision was offered or accepted prints that revision's frozen letterhead;
// a draft prints the current company settings.

type Row = Record<string, any>;

export type QuoteDocumentProps = {
  quote: Row;
  lines: Row[];
  company: Row | null | undefined;
  /** Revision shown after the number ("· R2"); omitted for the first version. */
  revisionNo?: number | null;
  /** Root quote number for an amendment ("Avenant au devis …"). */
  parentNumber?: string | null;
  /** Overrides the letterhead (settings page preview). */
  settings?: DocSettings;
  /** One h1 per page: an on-screen preview demotes the document title. */
  heading?: 1 | 2;
};

/** Letterhead and issuer: the current revision's snapshot once offered/accepted, else current. */
function useQuoteLayout(q: Row, company: Row | null | undefined, override?: DocSettings) {
  const revisionId: string | null = override ? null : (q.current_revision_id ?? null);
  const { data: rev } = useQuery({
    queryKey: ["quote-revision-layout", revisionId],
    enabled: !!revisionId,
    queryFn: () => fetchRevisionLayout(revisionId!),
  });
  const frozen =
    rev && ["offered", "accepted"].includes(rev.status) && rev.layout_snapshot
      ? rev.layout_snapshot
      : null;
  return {
    s: override ?? (frozen ? fromSnapshot(frozen) : fromCompany(company)),
    party: (frozen && partyFromSnapshot(frozen)) || partyFromCompany(company),
  };
}

const ddate = (d: string | null | undefined) =>
  d ? d.slice(0, 10).split("-").reverse().join("/") : "—";

const qty = (v: unknown) => Number(v ?? 0).toLocaleString("fr-FR", { maximumFractionDigits: 3 });

export function QuoteDocument({
  quote: q,
  lines,
  company,
  revisionNo,
  parentNumber,
  settings,
  heading = 1,
}: QuoteDocumentProps) {
  const { s, party: C } = useQuoteLayout(q, company, settings);
  const c = q.customers ?? {};
  const amendment = q.quote_type === "amendment";
  const no = `${q.quote_number}${revisionNo && revisionNo > 1 ? ` · R${revisionNo}` : ""}`;
  const discount = Number(q.discount || 0);
  const transport = Number(q.transport || 0);
  const pose = Number(q.installation || 0);
  const sub = Number(q.subtotal || 0);
  const ht = q.tax_base != null ? Number(q.tax_base) : sub - discount + transport + pose;
  const ttc = Number(q.total || 0);
  const advReq = Number(q.advance_request_amount || 0);
  const unit = (l: Row) =>
    (UNITS[l.unit] ?? l.unit) +
    (Number(l.quantity) > 1 && (l.unit === "piece" || l.unit === "forfait") ? "s" : "");
  const minor: [string, number][] = [
    ["Total brut HT", sub],
    ...(discount ? [["Remise", -discount] as [string, number]] : []),
    ...(transport ? [["Transport", transport] as [string, number]] : []),
    ...(pose ? [["Pose", pose] as [string, number]] : []),
    ["Total HT", ht],
    // FODEC (D18), part of the TVA base; printed only when charged.
    ...(Number(q.fodec_amount || 0)
      ? [[`FODEC ${Number(q.fodec_rate)} %`, Number(q.fodec_amount)] as [string, number]]
      : []),
    [`TVA ${Number(q.tax_rate ?? 0)} %`, Number(q.tax_amount || 0)],
  ];
  const terms = [q.customer_notes, q.conditions || C.terms].filter(Boolean).join(" ");

  return (
    <article {...a4Props(s)}>
      {q.status === "draft" && (
        <div className="d-wm" aria-hidden="true">
          BROUILLON
        </div>
      )}
      <header className="d-hd">
        <DocBrand settings={s} party={C} />
        <div className="d-title">
          <h1 aria-level={heading}>{amendment ? "Avenant" : "Devis"}</h1>
          <dl className="d-meta">
            <dt>N°</dt>
            <dd>
              <b>{no}</b>
            </dd>
            <dt>Date</dt>
            <dd>{ddate(q.created_at)}</dd>
            <dt>Valable jusqu'au</dt>
            <dd>{ddate(q.valid_until)}</dd>
            {amendment && parentNumber && (
              <>
                <dt>Référence</dt>
                <dd>Avenant au devis {parentNumber}</dd>
              </>
            )}
          </dl>
        </div>
      </header>
      <section className="d-parties">
        <div>
          <span className="d-lab">Client</span>
          <b>{c.legal_name || c.name}</b>
          <br />
          {c.address}
          {c.tax_id && (
            <>
              <br />
              MF {c.tax_id}
            </>
          )}
          <br />
          Tél. {c.phone}
        </div>
        <div>
          <span className="d-lab">Chantier</span>
          <b>{q.project_name}</b>
          <br />
          {q.installation_address || ""}
        </div>
      </section>
      <table className="d-tbl">
        <thead>
          <tr>
            <th className="d-n">N°</th>
            <th>Désignation</th>
            <th>Dimensions</th>
            <th className="r">Quantité</th>
            <th className="r">P.U. HT</th>
            <th className="r">Total HT</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={l.id ?? i}>
              <td className="d-n">{i + 1}</td>
              <td>
                <b>{lineLabel(l)}</b>
              </td>
              <td>{lineDims(l)}</td>
              <td className="r">
                {qty(l.quantity)} {unit(l)}
              </td>
              <td className="r">{tnd(l.unit_price)}</td>
              <td className="r">{tnd(l.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="d-sum">
        <div className="d-words">
          {s.words && (
            <>
              <span className="d-lab">Arrêté le présent devis à la somme de</span>
              {amountWords(ttc)} toutes taxes comprises.
            </>
          )}
        </div>
        <div>
          <table className="d-tot">
            <tbody>
              {minor.map(([k, v]) => (
                <tr key={k} className={k === "Total HT" ? "d-strong" : undefined}>
                  <td>{k}</td>
                  <td className="r">{v < 0 ? `− ${tnd(-v)}` : tnd(v)}</td>
                </tr>
              ))}
              <tr className="d-final">
                <td>Total TTC</td>
                <td className="r">{tnd(ttc)} TND</td>
              </tr>
              {advReq > 0 && (
                <tr>
                  <td>
                    Acompte demandé
                    {q.advance_request_mode === "percent"
                      ? ` (${Number(q.advance_request_value ?? 0)} %)`
                      : ""}
                  </td>
                  <td className="r">{tnd(advReq)}</td>
                </tr>
              )}
            </tbody>
          </table>
          <p className="d-due">Offre valable jusqu'au {ddate(q.valid_until)}</p>
        </div>
      </div>
      {terms && (
        <div className="d-terms">
          <span className="d-lab">Conditions</span>
          {terms}
        </div>
      )}
      <div className="d-sign">
        <DocStamp settings={s} />
        <div>
          <span className="d-lab">Bon pour accord · date et signature du client</span>
        </div>
      </div>
      <DocFooter settings={s} party={C} />
    </article>
  );
}

/** Prototype docSheet() + fitSheets(): the A4 scaled down to the available width. */
export function DocSheet(props: QuoteDocumentProps) {
  const wrap = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const w = wrap.current;
    if (!w) return;
    const fit = () => {
      const a = w.firstElementChild as HTMLElement | null;
      if (!a) return;
      a.style.transform = "";
      const k = Math.min(1, w.clientWidth / a.offsetWidth);
      a.style.transform = `scale(${k})`;
      w.style.height = `${a.offsetHeight * k}px`;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(w);
    return () => ro.disconnect();
  });
  return (
    <div className="sheet-wrap" ref={wrap}>
      <QuoteDocument {...props} />
    </div>
  );
}

/**
 * Prototype printDoc(): while `open`, the A4 alone in #printArea and the browser print dialog;
 * `onDone` runs after printing.
 */
export function QuotePrintArea({
  open,
  onDone,
  ...props
}: QuoteDocumentProps & { open: boolean; onDone: () => void }) {
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (!open) return;
    const after = () => done.current();
    window.addEventListener("afterprint", after);
    const timer = setTimeout(() => window.print(), 50);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("afterprint", after);
    };
  }, [open]);
  if (!open) return null;
  return createPortal(
    <div id="printArea" className="print-area">
      <QuoteDocument {...props} />
    </div>,
    document.body,
  );
}
