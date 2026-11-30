import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { PRODUCT_TYPES, UNITS } from "@/shared/lib/format";
import { toast } from "sonner";
import { createDeliveryNoteFromInvoice, createDeliveryNoteFromQuote } from "./delivery-notes.api";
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

export function CreateDeliveryNoteDialog({
  source,
  companyId,
  open,
  onOpenChange,
  defaultAddress,
}: Props) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const invoiceCandidates = useDeliveryCandidates(
    source.type === "invoice" ? source.id : "",
    open && source.type === "invoice",
  );
  const quoteCandidates = useQuoteDeliveryCandidates(
    source.type === "quote" ? source.id : "",
    open && source.type === "quote",
  );
  const candidates =
    (source.type === "invoice" ? invoiceCandidates.data : quoteCandidates.data) ?? EMPTY_CANDIDATES;
  const isLoading =
    source.type === "invoice" ? invoiceCandidates.isLoading : quoteCandidates.isLoading;
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const nextSelected: Record<string, boolean> = {};
    const nextQuantities: Record<string, number> = {};
    for (const line of candidates) {
      const remaining = availableQuantity(line);
      nextSelected[line.source_quote_line_id] = remaining > 0;
      nextQuantities[line.source_quote_line_id] = remaining;
    }
    setSelected(nextSelected);
    setQuantities(nextQuantities);
    setDeliveryAddress(defaultAddress ?? "");
    setNotes("");
  }, [open, candidates, defaultAddress]);

  const lines = useMemo(
    () =>
      candidates
        .filter((line) => selected[line.source_quote_line_id])
        .map((line) => ({
          source_quote_line_id: line.source_quote_line_id,
          quantity: Number(quantities[line.source_quote_line_id] || 0),
          remaining: availableQuantity(line),
        })),
    [candidates, quantities, selected],
  );

  const error = useMemo(() => {
    if (!lines.length) return "Selectionnez au moins une ligne a livrer.";
    const invalid = lines.find((line) => line.quantity <= 0 || line.quantity > line.remaining);
    if (invalid) return "Chaque quantité doit être positive et inférieure au disponible.";
    return null;
  }, [lines]);

  const save = async () => {
    if (error) {
      toast.error(error);
      return;
    }
    setBusy(true);
    try {
      const payload = {
        lines: lines.map(({ source_quote_line_id, quantity }) => ({
          source_quote_line_id,
          quantity,
        })),
        deliveryAddress,
        notes,
      };
      const id =
        source.type === "invoice"
          ? await createDeliveryNoteFromInvoice({ invoiceId: source.id, ...payload })
          : await createDeliveryNoteFromQuote({ quoteId: source.id, ...payload });
      toast.success("Bon de livraison créé");
      if (source.type === "invoice") {
        qc.invalidateQueries({ queryKey: ["invoice", source.id] });
        qc.invalidateQueries({ queryKey: ["delivery-notes", "invoice", source.id] });
        qc.invalidateQueries({ queryKey: ["delivery-candidates", source.id] });
      } else {
        qc.invalidateQueries({ queryKey: ["quote", source.id] });
        qc.invalidateQueries({ queryKey: ["delivery-notes", "quote", source.id] });
        qc.invalidateQueries({ queryKey: ["delivery-candidates", "quote", source.id] });
      }
      qc.invalidateQueries({ queryKey: ["delivery-notes"] });
      qc.invalidateQueries({ queryKey: ["dashboard", companyId] });
      qc.invalidateQueries({ queryKey: ["dashboard-actions", companyId] });
      onOpenChange(false);
      nav({ to: "/delivery-notes/$id", params: { id } });
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Impossible de créer le bon de livraison");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>Créer un bon de livraison / pose</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="create-delivery-note-adresse-de-livraison">
                Adresse de livraison
              </Label>
              <Input
                id="create-delivery-note-adresse-de-livraison"
                value={deliveryAddress}
                onChange={(e) => setDeliveryAddress(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="create-delivery-note-notes">Notes</Label>
              <Textarea
                id="create-delivery-note-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={1}
              />
            </div>
          </div>

          <div className="border rounded-md overflow-x-auto">
            <div className="min-w-[760px]">
              <div className="grid grid-cols-[36px_minmax(0,1fr)_80px_80px_80px_80px_110px] gap-2 bg-muted/40 px-3 py-2 text-xs font-medium text-muted-foreground">
                <span />
                <span>Ligne</span>
                <span className="text-end">Commande</span>
                <span className="text-end">Déjà livré</span>
                <span className="text-end">Reserve</span>
                <span className="text-end">Disponible</span>
                <span className="text-end">Dans ce bon</span>
              </div>
              {isLoading ? (
                <div className="p-6 text-sm text-muted-foreground">Chargement...</div>
              ) : candidates.length === 0 ? (
                <div className="p-6 text-sm text-muted-foreground">Aucune ligne a livrer.</div>
              ) : (
                candidates.map((line) => {
                  const remaining = availableQuantity(line);
                  const draftReserved = Number(line.draft_reserved_quantity || 0);
                  const disabled = remaining <= 0;
                  return (
                    <div
                      key={line.source_quote_line_id}
                      className="grid grid-cols-[36px_minmax(0,1fr)_80px_80px_80px_80px_110px] gap-2 border-t px-3 py-2 text-sm items-center"
                    >
                      <Checkbox
                        checked={!!selected[line.source_quote_line_id]}
                        disabled={disabled}
                        onCheckedChange={(checked) =>
                          setSelected((current) => ({
                            ...current,
                            [line.source_quote_line_id]: checked === true,
                          }))
                        }
                      />
                      <div className="min-w-0">
                        <div className="font-medium truncate">{line.description}</div>
                        <div className="text-xs text-muted-foreground">
                          {line.product_type
                            ? (PRODUCT_TYPES[line.product_type] ?? line.product_type)
                            : "-"}{" "}
                          {line.width || line.height
                            ? `- ${line.width ?? "-"} x ${line.height ?? "-"}`
                            : ""}
                        </div>
                      </div>
                      <div className="text-end">{formatQty(line.ordered_quantity)}</div>
                      <div className="text-end">
                        {formatQty(
                          line.confirmed_delivered_quantity ?? line.already_delivered_quantity,
                        )}
                      </div>
                      <div className="text-end">
                        {draftReserved > 0 ? formatQty(draftReserved) : "-"}
                      </div>
                      <div className="text-end">{formatQty(remaining)}</div>
                      <Input
                        className="text-end"
                        type="number"
                        min={0}
                        max={remaining}
                        step="0.001"
                        disabled={disabled || !selected[line.source_quote_line_id]}
                        value={quantities[line.source_quote_line_id] ?? 0}
                        onChange={(e) =>
                          setQuantities((current) => ({
                            ...current,
                            [line.source_quote_line_id]: Number(e.target.value),
                          }))
                        }
                      />
                      <div className="col-start-2 col-span-6 text-xs text-muted-foreground">
                        Unite: {line.unit ? (UNITS[line.unit] ?? line.unit) : "-"} - Prix masques
                        sur le bon de livraison.
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
          {error && <div className="text-xs text-destructive">{error}</div>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Annuler
          </Button>
          <Button onClick={save} disabled={busy || !!error}>
            {busy ? "Création…" : "Créer un bon de livraison / pose"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function availableQuantity(line: DeliveryCandidate) {
  return Number(line.remaining_available_quantity ?? line.remaining_quantity ?? 0);
}

function formatQty(value: number | null | undefined) {
  return Number(value || 0).toLocaleString("fr-FR", { maximumFractionDigits: 3 });
}
