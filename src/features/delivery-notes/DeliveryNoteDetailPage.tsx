import { useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Printer, Truck } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { StateChip } from "@/components/ui/state-chip";
import { BDrawer } from "@/shared/components/BDrawer";
import { usePageHeader } from "@/shared/components/PageHeader";
import { Logo } from "@/shared/bplus";
import { dfmt } from "@/shared/lib/format";
import { DELIVERY_NOTE_STATE, stateToken } from "@/shared/lib/state-tokens";
import { fetchCompany } from "@/features/settings/settings.api";
import { cancelDeliveryNote, markDeliveryNoteDelivered } from "./delivery-notes.api";
import { DELIVERY_NOTES_COPY as C } from "./delivery-notes.copy";
import { noteDims, qty, unitLabel } from "./delivery-notes.format";
import { useDeliveryNote } from "./delivery-notes.hooks";
import { DeliveryNoteDocument } from "./DeliveryNoteDocument";

/** Bon de livraison (prototype finance.js `#/livraisons/:id`) with the A4 print document. */
export function DeliveryNoteDetailPage({ id }: { id: string }) {
  const { profile, can } = useAuth();
  const cid = profile?.company_id;
  const qc = useQueryClient();
  const { data: note, error, isLoading } = useDeliveryNote(id);
  const { data: company } = useQuery({
    queryKey: ["company", cid],
    enabled: !!cid,
    queryFn: () => fetchCompany(cid!),
  });
  const [drawer, setDrawer] = useState<"deliver" | "cancel" | null>(null);
  const [text, setText] = useState("");

  usePageHeader({
    title: note?.delivery_number ?? C.noteTitle,
    ownHead: true,
    crumbs: [
      { label: C.title, to: "/delivery-notes" },
      { label: note?.delivery_number ?? C.noteTitle },
    ],
    actions: note
      ? [{ label: C.print, icon: Printer, onClick: () => setTimeout(() => window.print(), 50) }]
      : [],
  });

  const refresh = () => {
    if (!note) return;
    void qc.invalidateQueries({ queryKey: ["delivery-note", id] });
    void qc.invalidateQueries({ queryKey: ["delivery-notes"] });
    void qc.invalidateQueries({ queryKey: ["quote", note.quote_id] });
    void qc.invalidateQueries({ queryKey: ["dashboard-actions", note.company_id] });
    void qc.invalidateQueries({ queryKey: ["dashboard", note.company_id] });
    // A delivery completing the scope records the realisation server-side (I4).
    void qc.invalidateQueries({ queryKey: ["quote-fulfilment"] });
    void qc.invalidateQueries({ queryKey: ["quotes"] });
    void qc.invalidateQueries({ queryKey: ["home-data", note.company_id] });
  };

  const act = useMutation({
    mutationFn: (kind: "deliver" | "cancel") =>
      kind === "deliver" ? markDeliveryNoteDelivered(id, text) : cancelDeliveryNote(id, text),
    onSuccess: (_, kind) => {
      toast(kind === "deliver" ? C.delivered : C.cancelled);
      setDrawer(null);
      refresh();
    },
    onError: (e: Error, kind) =>
      toast.error(e.message || (kind === "deliver" ? C.deliverError : C.cancelError)),
  });

  if (isLoading || (!note && !error))
    return (
      <p className="muted" role="status">
        {C.loading}
      </p>
    );
  if (!note)
    return (
      <div className="banner fault" role="alert">
        <div className="grow">
          <b>{C.detailLoadError}</b>
        </div>
      </div>
    );

  const customer = note.customers?.name || C.client;
  const lines = [...(note.delivery_note_lines ?? [])].sort((a, b) => a.sort_order - b.sort_order);
  const openDrawer = (kind: "deliver" | "cancel") => {
    setText("");
    setDrawer(kind);
  };

  return (
    <>
      <div className="dhead">
        <div className="dtitle">
          <Logo name={customer} lg />
          <div>
            <h1>{note.delivery_number}</h1>
            <div className="meta">
              <StateChip state={stateToken(DELIVERY_NOTE_STATE, note.status)} />
              {note.quote_id && note.quotes?.quote_number && (
                <Link className="link" to="/quotes/$id" params={{ id: note.quote_id }}>
                  {note.quotes.quote_number}
                </Link>
              )}
              <span>·</span>
              {customer}
            </div>
          </div>
        </div>
        <div className="head-actions">
          {note.status === "draft" && can("transport.record") && (
            <>
              <button type="button" className="btn" onClick={() => openDrawer("cancel")}>
                {C.cancelNote}
              </button>
              <button type="button" className="btn btn-dark" onClick={() => openDrawer("deliver")}>
                <Truck className="i" aria-hidden="true" />
                {C.deliver}
              </button>
            </>
          )}
        </div>
      </div>
      <div className="grid-2">
        <div className="paper">
          <div className="paper-h">
            <div>
              <b>{company?.name}</b>
              <div className="muted">{company?.address}</div>
            </div>
            <div style={{ textAlign: "end" }}>
              <b>{C.paperTitle(note.delivery_number)}</b>
              <div className="muted">{dfmt(note.delivery_date)}</div>
            </div>
          </div>
          <div style={{ margin: "18px 0" }}>
            <div className="muted">{C.deliveryAddress}</div>
            <b>{customer}</b>
            <div>{note.delivery_address || note.customers?.address || "—"}</div>
          </div>
          <table className="tbl lines">
            <thead>
              <tr>
                <th>{C.lineCols.desc}</th>
                <th className="m-hide">{C.lineCols.dims}</th>
                <th className="r">{C.lineCols.qty}</th>
                <th className="m-hide">{C.lineCols.unit}</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.id}>
                  <td className="desc">
                    <b>{l.description}</b>
                  </td>
                  <td className="m-hide doc">{noteDims(l)}</td>
                  <td className="r num">{qty(l.quantity)}</td>
                  <td className="m-hide">{unitLabel(l.unit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {note.notes && (
            <p style={{ margin: "18px 0 0", whiteSpace: "pre-wrap" }}>
              <span className="muted">{C.notes} : </span>
              {note.notes}
            </p>
          )}
          {note.status === "delivered" && (
            <p style={{ margin: "18px 0 0" }}>
              {C.receivedBy}
              <b>{note.received_by || "—"}</b>
            </p>
          )}
          {note.status === "cancelled" && note.cancel_reason && (
            <p style={{ margin: "18px 0 0" }}>
              {C.cancelReason}
              <b>{note.cancel_reason}</b>
            </p>
          )}
        </div>
        <div className="mcard card-pad">
          <h2 style={{ marginBottom: 8 }}>{C.links}</h2>
          <dl className="dl">
            <div>
              <dt>{C.quote}</dt>
              <dd>
                {note.quote_id ? (
                  <Link className="link" to="/quotes/$id" params={{ id: note.quote_id }}>
                    {note.quotes?.quote_number || "—"}
                  </Link>
                ) : (
                  "—"
                )}
              </dd>
            </div>
            <div>
              <dt>{C.invoice}</dt>
              <dd>
                {note.invoice_id ? (
                  <Link className="link" to="/invoices/$id" params={{ id: note.invoice_id }}>
                    {note.invoices?.invoice_number || "—"}
                  </Link>
                ) : (
                  "—"
                )}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      <BDrawer
        open={drawer !== null}
        onOpenChange={(o) => !o && setDrawer(null)}
        title={drawer === "cancel" ? C.cancelNote : C.deliver}
        footer={
          <>
            <button
              type="button"
              className="btn"
              onClick={() => setDrawer(null)}
              disabled={act.isPending}
            >
              {drawer === "cancel" ? C.keep : C.cancel}
            </button>
            <button
              type="button"
              className="btn btn-dark"
              disabled={act.isPending}
              onClick={() => drawer && act.mutate(drawer)}
            >
              {drawer === "cancel" ? C.cancelNote : C.deliver}
            </button>
          </>
        }
      >
        <div className="field">
          <label htmlFor="bl-text">{drawer === "cancel" ? C.reasonLabel : C.receivedByLabel}</label>
          <input
            className="inp"
            id="bl-text"
            data-autofocus
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
      </BDrawer>

      {/* Print target (bplus.css `#printArea`): hidden on screen, the only thing printed. */}
      {typeof document !== "undefined" &&
        createPortal(
          <div id="printArea" className="print-area">
            <DeliveryNoteDocument note={note} company={company} />
          </div>,
          document.body,
        )}
    </>
  );
}
