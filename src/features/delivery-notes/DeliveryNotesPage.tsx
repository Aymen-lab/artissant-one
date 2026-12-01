import { useNavigate } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";
import { StateChip } from "@/components/ui/state-chip";
import { usePageHeader } from "@/shared/components/PageHeader";
import { CustCell } from "@/shared/bplus";
import { dfmt } from "@/shared/lib/format";
import { DELIVERY_NOTE_STATE, stateToken } from "@/shared/lib/state-tokens";
import { DELIVERY_NOTES_COPY as C } from "./delivery-notes.copy";
import { useDeliveryNotes } from "./delivery-notes.hooks";

/** Bons de livraison (prototype finance.js `#/livraisons`), ported 1:1 on real notes. */
export function DeliveryNotesPage() {
  const { profile } = useAuth();
  const nav = useNavigate();
  const { data: notes = [], isLoading, error } = useDeliveryNotes(profile?.company_id);
  // Prototype bar: crumb + defaultActions (Paiement / Client / Nouveau devis).
  usePageHeader({ title: C.title, ownHead: true, actions: undefined });

  const open = (id: string) => nav({ to: "/delivery-notes/$id", params: { id } });

  return (
    <>
      <div className="head">
        <div>
          <h1>{C.title}</h1>
          <p className="sub">{C.sub}</p>
        </div>
      </div>
      <table className="tbl" style={{ marginTop: 22 }}>
        <thead>
          <tr>
            <th>{C.cols.note}</th>
            <th className="m-hide">{C.cols.quote}</th>
            <th className="m-hide">{C.cols.date}</th>
            <th>{C.cols.state}</th>
          </tr>
        </thead>
        <tbody>
          {isLoading ? (
            <tr>
              <td colSpan={4} className="empty">
                {C.loading}
              </td>
            </tr>
          ) : error ? (
            <tr>
              <td colSpan={4} className="empty" style={{ color: "var(--late)" }}>
                {C.loadError}
              </td>
            </tr>
          ) : notes.length === 0 ? (
            <tr>
              <td colSpan={4} className="empty">
                {C.empty}
              </td>
            </tr>
          ) : (
            notes.map((b) => (
              <tr
                key={b.id}
                className="row"
                tabIndex={0}
                onClick={() => open(b.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") open(b.id);
                }}
              >
                <td>
                  <CustCell name={b.customers?.name || C.client} sub={b.delivery_number} />
                </td>
                <td className="m-hide doc">
                  {[b.quotes?.quote_number, b.invoices?.invoice_number]
                    .filter(Boolean)
                    .join(" · ") || "—"}
                </td>
                <td className="m-hide doc">{dfmt(b.delivery_date)}</td>
                <td>
                  <StateChip state={stateToken(DELIVERY_NOTE_STATE, b.status)} />
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </>
  );
}
