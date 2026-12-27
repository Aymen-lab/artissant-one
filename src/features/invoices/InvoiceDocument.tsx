import { useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { tnd, UNITS } from "@/shared/lib/format";
import { a4Props, type DocSettings } from "@/shared/documents/doc-settings";
import { DocBrand, DocFooter, DocStamp } from "@/shared/documents/DocParts";
import { amountWords } from "./amount-words";
import type { InvoiceDocLine, InvoiceDocModel } from "./invoice-doc-model";
import { INVOICES_COPY } from "./invoices.copy";

const C = INVOICES_COPY.doc;

const ddate = (d: string | null | undefined) =>
  d ? d.slice(0, 10).split("-").reverse().join("/") : "—";
const unitLabel = (l: InvoiceDocLine) =>
  (UNITS[l.unit] ?? l.unit) +
  (l.quantity > 1 && (l.unit === "piece" || l.unit === "forfait") ? "s" : "");

/** The prototype A4 invoice (docs.js docHTML) with the company letterhead settings. */
export function InvoiceDocument({
  model: m,
  heading = 1,
  settings,
}: {
  model: InvoiceDocModel;
  heading?: 1 | 2;
  /** Overrides the model's letterhead (settings page preview). */
  settings?: DocSettings;
}) {
  const co = m.company;
  const t = m.totals;
  const s = settings ?? m.doc;
  const minor: [string, number, boolean?][] = [
    [C.gross, t.gross],
    ...(t.discount ? ([[C.discount, -t.discount]] as [string, number][]) : []),
    ...(t.transport ? ([[C.transport, t.transport]] as [string, number][]) : []),
    ...(t.pose ? ([[C.pose, t.pose]] as [string, number][]) : []),
    [C.ht, t.ht, true],
    ...(t.fodec ? ([[C.fodec(t.fodecRate), t.fodec]] as [string, number][]) : []),
    [C.vat(t.vatRate), t.vat],
  ];
  return (
    <article {...a4Props(s)}>
      {m.draft && (
        <div className="d-wm" aria-hidden="true">
          {C.watermark}
        </div>
      )}
      <header className="d-hd">
        <DocBrand settings={s} party={co} />
        <div className="d-title">
          {/* One h1 per page: the on-screen preview demotes the document title. */}
          <h1 aria-level={heading}>{C.title}</h1>
          <dl className="d-meta">
            <dt>{C.no}</dt>
            <dd>
              <b>{m.no || C.notIssued}</b>
            </dd>
            <dt>{C.date}</dt>
            <dd>{ddate(m.date)}</dd>
            <dt>{C.due}</dt>
            <dd>{ddate(m.due)}</dd>
            {m.ref && (
              <>
                <dt>{C.ref}</dt>
                <dd>{m.ref}</dd>
              </>
            )}
          </dl>
        </div>
      </header>
      <section className="d-parties">
        <div>
          <span className="d-lab">{C.billedTo}</span>
          <b>{m.customer.legal || m.customer.name}</b>
          <br />
          {m.customer.address}
          {m.customer.mf && (
            <>
              <br />
              {C.mf(m.customer.mf)}
            </>
          )}
          <br />
          {C.tel(m.customer.phone ?? "")}
        </div>
        <div>
          <span className="d-lab">{C.site}</span>
          <b>{m.site.project}</b>
          <br />
          {m.site.address}
        </div>
      </section>
      <table className="d-tbl">
        <thead>
          <tr>
            <th className="d-n">{C.cols.n}</th>
            <th>{C.cols.designation}</th>
            <th>{C.cols.dims}</th>
            <th className="r">{C.cols.qty}</th>
            <th className="r">{C.cols.pu}</th>
            <th className="r">{C.cols.total}</th>
          </tr>
        </thead>
        <tbody>
          {m.lines.map((l, i) => (
            <tr key={l.id}>
              <td className="d-n">{i + 1}</td>
              <td>
                <b>{l.designation}</b>
              </td>
              <td>{l.dims}</td>
              <td className="r">
                {l.quantity} {unitLabel(l)}
              </td>
              <td className="r">{tnd(l.unitPrice)}</td>
              <td className="r">{tnd(l.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="d-sum">
        <div className="d-words">
          {s.words && (
            <>
              <span className="d-lab">{C.lead}</span>
              {amountWords(t.ttc)} {C.words}
            </>
          )}
        </div>
        <div>
          <table className="d-tot">
            <tbody>
              {minor.map(([k, v, strong]) => (
                <tr key={k} className={strong ? "d-strong" : undefined}>
                  <td>{k}</td>
                  <td className="r">{v < 0 ? `− ${tnd(-v)}` : tnd(v)}</td>
                </tr>
              ))}
              {m.advances ? (
                <>
                  <tr className="d-strong">
                    <td>{C.ttc}</td>
                    <td className="r">{tnd(t.ttc)}</td>
                  </tr>
                  <tr>
                    <td>{C.advances}</td>
                    <td className="r">− {tnd(m.advances)}</td>
                  </tr>
                  <tr className="d-final">
                    <td>{C.net}</td>
                    <td className="r">{tnd(m.net)} TND</td>
                  </tr>
                </>
              ) : (
                <tr className="d-final">
                  <td>{C.ttc}</td>
                  <td className="r">{tnd(t.ttc)} TND</td>
                </tr>
              )}
            </tbody>
          </table>
          <p className="d-due">{C.dueLine(ddate(m.due))}</p>
        </div>
      </div>
      {(co.terms || m.notes) && (
        <div className="d-terms">
          <span className="d-lab">{C.terms}</span>
          {m.notes ? `${m.notes} ` : ""}
          {co.terms}
        </div>
      )}
      <div className="d-sign">
        <span />
        <DocStamp settings={s} />
      </div>
      <DocFooter settings={s} party={co} />
    </article>
  );
}

/** Prototype `.sheet-wrap` + fitSheets(): the A4 page scaled down to the available width. */
export function DocSheet({ children }: { children: ReactNode }) {
  const wrap = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const w = wrap.current;
    const a = w?.firstElementChild as HTMLElement | null;
    if (!w || !a) return;
    const fit = () => {
      a.style.transform = "";
      const k = Math.min(1, w.clientWidth / a.offsetWidth);
      a.style.transform = `scale(${k})`;
      w.style.height = `${a.offsetHeight * k}px`;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(w);
    return () => ro.disconnect();
  }, [children]);
  return (
    <div className="sheet-wrap" ref={wrap}>
      {children}
    </div>
  );
}

/** Prototype `#printArea`: the only body child printed (bplus.css @media print). */
export function PrintArea({ children }: { children: ReactNode }) {
  if (typeof document === "undefined") return null;
  return createPortal(<div id="printArea">{children}</div>, document.body);
}
