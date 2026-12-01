import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { BDrawer } from "@/shared/components/BDrawer";
import {
  createDeliveryNoteFromInvoice,
  createDeliveryNoteFromQuote,
  fetchDeliveryNote,
} from "./delivery-notes.api";
import { DELIVERY_NOTES_COPY as C } from "./delivery-notes.copy";
import { noteDims, qty } from "./delivery-notes.format";
import { useDeliveryCandidates, useQuoteDeliveryCandidates } from "./delivery-notes.hooks";
import type { DeliveryCandidate } from "./delivery-notes.types";

const EMPTY_CANDIDATES: DeliveryCandidate[] = [];

type Props = {
  source: { type: "invoice"; id: string } | { type: "quote"; id: string };
  companyId?: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultAddress?: string | null;
};

const available = (line: DeliveryCandidate) =>
  Number(line.remaining_available_quantity ?? line.remaining_quantity ?? 0);

/**
 * Prototype ACT["new-bl"] drawer. D11.3: full-scope notes only, the note lists everything of the
 * current contract still to deliver; no per-line quantities. The user stays on the page.
 */
export function CreateDeliveryNoteDialog({
  source,
  companyId,
  open,
  onOpenChange,
  defaultAddress,
}: Props) {
  const qc = useQueryClient();
  const { can } = useAuth();
  const invoiceCandidates = useDeliveryCandidates(
    source.type === "invoice" ? source.id : "",
    open && source.type === "invoice",
  );
  const quoteCandidates = useQuoteDeliveryCandidates(
    source.type === "quote" ? source.id : "",
    open && source.type === "quote",
  );
  const query = source.type === "invoice" ? invoiceCandidates : quoteCandidates;
  const candidates = query.data ?? EMPTY_CANDIDATES;
  const lines = candidates
    .filter((line) => available(line) > 0)
    .sort((a, b) => a.sort_order - b.sort_order);
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setAddress(defaultAddress ?? "");
    setNotes("");
  }, [open, defaultAddress]);

  const save = async () => {
    setBusy(true);
    try {
      const payload = {
        lines: lines.map((line) => ({
          source_quote_line_id: line.source_quote_line_id,
          quantity: available(line),
        })),
        deliveryAddress: address,
        notes,
      };
      const id =
        source.type === "invoice"
          ? await createDeliveryNoteFromInvoice({ invoiceId: source.id, ...payload })
          : await createDeliveryNoteFromQuote({ quoteId: source.id, ...payload });
      const created = await fetchDeliveryNote(id).catch(() => null);
      toast(created ? C.created(created.delivery_number) : C.createdPlain);
      if (source.type === "invoice") {
        void qc.invalidateQueries({ queryKey: ["invoice", source.id] });
        void qc.invalidateQueries({ queryKey: ["delivery-candidates", source.id] });
      } else {
        void qc.invalidateQueries({ queryKey: ["quote", source.id] });
        void qc.invalidateQueries({ queryKey: ["delivery-candidates", "quote", source.id] });
      }
      void qc.invalidateQueries({ queryKey: ["delivery-notes"] });
      void qc.invalidateQueries({ queryKey: ["dashboard", companyId] });
      void qc.invalidateQueries({ queryKey: ["dashboard-actions", companyId] });
      onOpenChange(false);
    } catch (e: unknown) {
      toast.error(e instanceof Error && e.message ? e.message : C.createError);
    } finally {
      setBusy(false);
    }
  };

  return (
    <BDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={C.createTitle}
      wide
      footer={
        <>
          <button type="button" className="btn" onClick={() => onOpenChange(false)} disabled={busy}>
            {C.cancel}
          </button>
          <button
            type="button"
            className="btn btn-dark"
            onClick={save}
            disabled={busy || query.isLoading || !lines.length || !can("transport.record")}
          >
            {busy ? C.creating : C.createSubmit}
          </button>
        </>
      }
    >
      <p className="muted" style={{ margin: "0 0 12px" }}>
        {C.createLead}
      </p>
      <table className="tbl">
        <thead>
          <tr>
            <th>{C.createCols.line}</th>
            <th className="m-hide">{C.createCols.dims}</th>
            <th className="r">{C.createCols.qty}</th>
          </tr>
        </thead>
        <tbody>
          {query.isLoading ? (
            <tr>
              <td colSpan={3} className="empty">
                {C.loading}
              </td>
            </tr>
          ) : query.error ? (
            <tr>
              <td colSpan={3} className="empty" style={{ color: "var(--late)" }}>
                {C.loadError}
              </td>
            </tr>
          ) : lines.length === 0 ? (
            <tr>
              <td colSpan={3} className="empty">
                {C.createNothing}
              </td>
            </tr>
          ) : (
            lines.map((l) => (
              <tr key={l.source_quote_line_id}>
                <td>{l.description}</td>
                <td className="m-hide doc">{noteDims(l)}</td>
                <td className="r num">{qty(available(l))}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
      <div className="form" style={{ marginTop: 16 }}>
        <div className="field">
          <label htmlFor="bl-address">{C.deliveryAddress}</label>
          <input
            className="inp"
            id="bl-address"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="bl-notes">{C.notes}</label>
          <textarea
            className="inp"
            id="bl-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>
      </div>
    </BDrawer>
  );
}
