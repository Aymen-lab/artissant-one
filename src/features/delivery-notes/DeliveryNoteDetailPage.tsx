import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ArrowLeft, Ban, CheckCircle2, Printer } from "lucide-react";
import { toast } from "sonner";
import { cancelDeliveryNote, markDeliveryNoteDelivered } from "./delivery-notes.api";
import { DeliveryNoteDocument } from "./DeliveryNoteDocument";
import { useDeliveryNote } from "./delivery-notes.hooks";

const STATUS: Record<string, { label: string; cls: string }> = {
  draft: { label: "Brouillon", cls: "bg-muted text-muted-foreground" },
  delivered: { label: "Livre", cls: "bg-success/15 text-success" },
  cancelled: { label: "Annule", cls: "bg-destructive/15 text-destructive" },
};

export function DeliveryNoteDetailPage({ id }: { id: string }) {
  const qc = useQueryClient();
  const { data: note, error } = useDeliveryNote(id);
  const [deliverOpen, setDeliverOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [receivedBy, setReceivedBy] = useState("");
  const [cancelReason, setCancelReason] = useState("");
  const [busy, setBusy] = useState(false);

  if (error) return <div className="text-sm text-destructive">Impossible de charger le bon.</div>;
  if (!note) return <div className="text-muted-foreground">Chargement...</div>;

  const status = STATUS[note.status] ?? STATUS.draft;
  const locked = note.status !== "draft";

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["delivery-note", id] });
    qc.invalidateQueries({ queryKey: ["delivery-notes"] });
    qc.invalidateQueries({ queryKey: ["delivery-notes", "invoice", note.invoice_id] });
    qc.invalidateQueries({ queryKey: ["delivery-notes", "quote", note.quote_id] });
    qc.invalidateQueries({ queryKey: ["quote", note.quote_id] });
    qc.invalidateQueries({ queryKey: ["dashboard-actions", note.company_id] });
    qc.invalidateQueries({ queryKey: ["dashboard", note.company_id] });
  };

  const markDelivered = async () => {
    setBusy(true);
    try {
      await markDeliveryNoteDelivered(id, receivedBy);
      toast.success("Bon marque comme livre");
      setDeliverOpen(false);
      refresh();
    } catch (e: any) {
      toast.error(e?.message ?? "Impossible de marquer le bon comme livre");
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    setBusy(true);
    try {
      await cancelDeliveryNote(id, cancelReason);
      toast.success("Bon annule");
      setCancelOpen(false);
      refresh();
    } catch (e: any) {
      toast.error(e?.message ?? "Impossible d'annuler le bon");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5 max-w-5xl">
      <div className="flex items-center justify-between gap-3 flex-wrap no-print">
        <div className="flex items-center gap-3">
          <Link
            to="/delivery-notes"
            className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-4 me-1" />
            Bons de livraison
          </Link>
          <Badge className={status.cls}>{status.label}</Badge>
        </div>
        <div className="flex gap-2">
          {!locked && (
            <>
              <Button variant="outline" size="sm" onClick={() => setDeliverOpen(true)}>
                <CheckCircle2 className="size-4 me-2" />
                Marquer comme livre
              </Button>
              <Button variant="outline" size="sm" onClick={() => setCancelOpen(true)}>
                <Ban className="size-4 me-2" />
                Annuler le bon
              </Button>
            </>
          )}
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="size-4 me-2" />
            Imprimer
          </Button>
        </div>
      </div>

      {note.status === "cancelled" && (
        <Card className="no-print border-muted bg-muted/30">
          <CardContent className="p-4 text-sm">
            Bon annule{note.cancel_reason ? `: ${note.cancel_reason}` : ""}.
          </CardContent>
        </Card>
      )}

      <Card className="print-area">
        <DeliveryNoteDocument note={note} />
      </Card>

      <AlertDialog open={deliverOpen} onOpenChange={setDeliverOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Marquer comme livre</AlertDialogTitle>
            <AlertDialogDescription>
              Le bon sera verrouille et restera imprimable dans l'historique.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Input
            value={receivedBy}
            onChange={(e) => setReceivedBy(e.target.value)}
            placeholder="Recu par"
          />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={markDelivered} disabled={busy}>
              Confirmer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Annuler le bon</AlertDialogTitle>
            <AlertDialogDescription>
              Le bon restera visible dans l'historique et ne comptera plus dans les quantites
              livrees.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Textarea
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Motif"
          />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Fermer</AlertDialogCancel>
            <AlertDialogAction onClick={cancel} disabled={busy}>
              Annuler le bon
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
