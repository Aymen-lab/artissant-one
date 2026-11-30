import { Link, useNavigate } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/shared/lib/format";
import { Truck } from "lucide-react";
import { useDeliveryNotes } from "./delivery-notes.hooks";

const STATUS: Record<string, { label: string; cls: string }> = {
  draft: { label: "Brouillon", cls: "bg-muted text-muted-foreground" },
  delivered: { label: "Livre", cls: "bg-success/15 text-success" },
  cancelled: { label: "Annule", cls: "bg-destructive/15 text-destructive" },
};

export function DeliveryNotesPage() {
  const { profile } = useAuth();
  const nav = useNavigate();
  const { data: notes = [], isLoading } = useDeliveryNotes(profile?.company_id);

  if (isLoading) return <div className="text-muted-foreground">Chargement...</div>;

  return (
    <div className="space-y-5 max-w-6xl">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-display font-semibold">Bons de livraison</h1>
          <div className="text-sm text-muted-foreground">
            Livraisons et poses creees depuis un devis accepte ou une facture.
          </div>
        </div>
        <Button variant="outline" onClick={() => nav({ to: "/invoices" })}>
          <Truck className="size-4 me-2" />
          Creer depuis un devis ou une facture
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          {notes.length === 0 ? (
            <div className="p-10 text-center text-sm text-muted-foreground">
              Aucun bon de livraison.
            </div>
          ) : (
            <div className="divide-y">
              {notes.map((note) => {
                const status = STATUS[note.status] ?? STATUS.draft;
                return (
                  <Link
                    key={note.id}
                    to="/delivery-notes/$id"
                    params={{ id: note.id }}
                    className="flex items-center gap-3 p-4 hover:bg-muted/30"
                  >
                    <Truck className="size-4 text-muted-foreground shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium">{note.delivery_number}</span>
                        <Badge className={status.cls}>{status.label}</Badge>
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {note.customers?.name ?? "Client"} • Facture{" "}
                        {note.invoices?.invoice_number ?? "-"} • {formatDate(note.delivery_date)}
                      </div>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      Cree {formatDate(note.created_at)}
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
