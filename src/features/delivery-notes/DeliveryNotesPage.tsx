import { Link } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";
import { buttonVariants } from "@/components/ui/button";
import { StateChip } from "@/components/ui/state-chip";
import { EmptyState, InlineError, ListSkeleton, usePageHeader } from "@/shared/components";
import { formatDate } from "@/shared/lib/format";
import { DELIVERY_NOTE_STATE, stateToken } from "@/shared/lib/state-tokens";
import { ChevronRight, Truck } from "lucide-react";
import { useDeliveryNotes } from "./delivery-notes.hooks";

export function DeliveryNotesPage() {
  const { profile } = useAuth();
  const {
    data: notes = [],
    isLoading,
    error,
    refetch,
    isRefetching,
  } = useDeliveryNotes(profile?.company_id);
  usePageHeader({ title: "Bons de livraison" });

  return (
    <div className="grid grid-cols-1 gap-4">
      <p className="text-muted-foreground">
        Livraisons et poses créées depuis un devis accepté ou une facture.
      </p>

      {isLoading ? (
        <ListSkeleton rows={4} />
      ) : error ? (
        <InlineError
          title="Les bons de livraison n'ont pas pu être chargés."
          onRetry={() => refetch()}
          retrying={isRefetching}
        />
      ) : notes.length === 0 ? (
        <EmptyState
          title="Aucun bon de livraison"
          description="Un bon se crée depuis un devis accepté ou une facture."
          action={
            <Link to="/invoices" className={buttonVariants({ variant: "outline" })}>
              <Truck aria-hidden="true" />
              Ouvrir les factures
            </Link>
          }
        />
      ) : (
        <section
          aria-label="Liste des bons de livraison"
          className="rounded-sm border border-line bg-paper"
        >
          <ul>
            {notes.map((note) => (
              <li key={note.id} className="border-t border-line first:border-t-0">
                <Link
                  to="/delivery-notes/$id"
                  params={{ id: note.id }}
                  className="flex items-center gap-3 px-4 py-3 hover:bg-row-hover"
                >
                  <Truck className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="money text-[17px]">{note.delivery_number}</span>
                      <StateChip state={stateToken(DELIVERY_NOTE_STATE, note.status)} />
                    </div>
                    <div className="truncate text-[13px] leading-[18px] text-muted-foreground">
                      {note.customers?.name ?? "Client"} · Facture{" "}
                      {note.invoices?.invoice_number ?? "—"} · {formatDate(note.delivery_date)}
                    </div>
                  </div>
                  <span className="hidden text-[13px] text-muted-foreground sm:inline">
                    Créé le {formatDate(note.created_at)}
                  </span>
                  <ChevronRight
                    className="rtl-flip size-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
