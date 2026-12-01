import type { Company } from "@/features/settings/settings.api";
import {
  a4Props,
  fromCompany,
  fromSnapshot,
  partyFromCompany,
  partyFromSnapshot,
} from "@/shared/documents/doc-settings";
import { DocBrand, DocFooter, DocStamp } from "@/shared/documents/DocParts";
import { DELIVERY_NOTES_COPY as C } from "./delivery-notes.copy";
import { ddate, noteDims, qty, unitLabel } from "./delivery-notes.format";
import type { DeliveryNote } from "./delivery-notes.types";

/**
 * Printable A4 delivery note, on the prototype document template (docs.js `docHTML`, `.a4`
 * classes) without prices: the note only proves what was delivered or installed. A delivered note
 * prints the letterhead frozen at delivery (layout_snapshot; the defaults for older notes), a draft
 * the current company settings.
 */
export function DeliveryNoteDocument({
  note,
  company,
}: {
  note: DeliveryNote & { layout_snapshot?: unknown };
  company?: Company | null;
}) {
  const frozen = note.status === "delivered" ? (note.layout_snapshot ?? null) : null;
  const s = note.status === "delivered" ? fromSnapshot(frozen) : fromCompany(company);
  const party = (frozen && partyFromSnapshot(frozen)) || partyFromCompany(company);
  const lines = [...(note.delivery_note_lines ?? [])].sort((a, b) => a.sort_order - b.sort_order);
  const customer = note.customers;

  return (
    <article {...a4Props(s)}>
      <header className="d-hd">
        <DocBrand settings={s} party={party} />
        <div className="d-title">
          <h1>{C.doc.title}</h1>
          <dl className="d-meta">
            <dt>{C.doc.no}</dt>
            <dd>
              <b>{note.delivery_number}</b>
            </dd>
            <dt>{C.doc.date}</dt>
            <dd>{ddate(note.delivery_date)}</dd>
            {note.quotes?.quote_number && (
              <>
                <dt>{C.doc.quote}</dt>
                <dd>{note.quotes.quote_number}</dd>
              </>
            )}
            {note.invoices?.invoice_number && (
              <>
                <dt>{C.doc.invoice}</dt>
                <dd>{note.invoices.invoice_number}</dd>
              </>
            )}
          </dl>
        </div>
      </header>
      <section className="d-parties">
        <div>
          <span className="d-lab">{C.doc.client}</span>
          <b>{customer?.name}</b>
          {customer?.address && (
            <>
              <br />
              {customer.address}
            </>
          )}
          {customer?.phone && (
            <>
              <br />
              {C.doc.phone} {customer.phone}
            </>
          )}
        </div>
        <div>
          <span className="d-lab">{C.doc.address}</span>
          {note.delivery_address || customer?.address || "—"}
        </div>
      </section>
      <table className="d-tbl">
        <thead>
          <tr>
            <th className="d-n">{C.doc.cols.n}</th>
            <th>{C.doc.cols.desc}</th>
            <th>{C.doc.cols.dims}</th>
            <th className="r">{C.doc.cols.qty}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={l.id}>
              <td className="d-n">{i + 1}</td>
              <td>
                <b>{l.description}</b>
              </td>
              <td>{noteDims(l)}</td>
              <td className="r">
                {qty(l.quantity)} {unitLabel(l.unit)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="d-terms">
        {note.notes && (
          <>
            <span className="d-lab">{C.doc.notes}</span>
            <span style={{ whiteSpace: "pre-wrap" }}>{note.notes}</span>
            <br />
          </>
        )}
        {C.doc.mention}
      </div>
      <div className="d-sign">
        <div>
          <span className="d-lab">{C.doc.receiver}</span>
          {note.received_by}
        </div>
        <DocStamp settings={s} />
      </div>
      <DocFooter settings={s} party={party} />
    </article>
  );
}
