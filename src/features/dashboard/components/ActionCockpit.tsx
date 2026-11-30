import { Link } from "@tanstack/react-router";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatTND } from "@/shared/lib/format";
import { ArrowRight, Zap } from "lucide-react";
import type { DashboardActions } from "../dashboard.types";

export function ActionCockpit({ actions }: { actions: DashboardActions | undefined }) {
  const overdueInvoices = actions?.overdueInvoices ?? [];
  const acceptedQuotes = actions?.acceptedQuotes ?? [];
  const pendingQuotes = actions?.pendingQuotes ?? [];
  const undeliveredInvoices = actions?.undeliveredInvoices ?? [];
  const partiallyDeliveredInvoices = actions?.partiallyDeliveredInvoices ?? [];
  const draftDeliveryNotes = actions?.draftDeliveryNotes ?? [];
  const totalActions =
    overdueInvoices.length +
    acceptedQuotes.length +
    pendingQuotes.length +
    undeliveredInvoices.length +
    partiallyDeliveredInvoices.length +
    draftDeliveryNotes.length;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <Zap className="size-4 text-primary" />
          <CardTitle className="text-base">À traiter aujourd'hui</CardTitle>
          {totalActions > 0 && (
            <Badge variant="destructive" className="text-xs">
              {totalActions}
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="p-0">
        {totalActions === 0 && (
          <p className="px-5 pb-5 text-sm text-muted-foreground">
            Aucune action urgente. Tout est à jour. 👌
          </p>
        )}

        {/* Overdue invoices */}
        {overdueInvoices.length > 0 && (
          <div>
            <div className="px-5 py-2 text-xs font-semibold uppercase text-destructive tracking-wide border-b">
              Factures en retard
            </div>
            {overdueInvoices.map((f) => (
              <Link
                key={f.id}
                to="/invoices/$id"
                params={{ id: f.id }}
                className="flex items-center justify-between px-5 py-3 hover:bg-muted/40 border-b last:border-0"
              >
                <div>
                  <div className="font-medium text-sm">{f.customers?.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {f.invoice_number} • Échéance{" "}
                    {f.due_date ? new Date(f.due_date).toLocaleDateString("fr-FR") : "—"}
                  </div>
                </div>
                <div className="text-right flex items-center gap-3">
                  <div>
                    <div className="font-semibold text-destructive text-sm">
                      {formatTND(f.balance)}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {f.customers?.whatsapp || f.customers?.phone}
                    </div>
                  </div>
                  <ArrowRight className="size-4 text-muted-foreground" />
                </div>
              </Link>
            ))}
          </div>
        )}

        {/* Accepted quotes not yet invoiced */}
        {acceptedQuotes.length > 0 && (
          <div>
            <div className="px-5 py-2 text-xs font-semibold uppercase text-success tracking-wide border-b">
              Devis acceptes - a suivre
            </div>
            {acceptedQuotes.map((q) => (
              <Link
                key={q.id}
                to="/quotes/$id"
                params={{ id: q.id }}
                className="flex items-center justify-between px-5 py-3 hover:bg-muted/40 border-b last:border-0"
              >
                <div>
                  <div className="font-medium text-sm">{q.customers?.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {q.quote_number} {q.project_name ? `• ${q.project_name}` : ""}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="font-semibold text-sm">{formatTND(q.total)}</div>
                  <ArrowRight className="size-4 text-muted-foreground" />
                </div>
              </Link>
            ))}
          </div>
        )}

        {/* Pending quotes (sent/follow_up) */}
        {pendingQuotes.length > 0 && (
          <div>
            <div className="px-5 py-2 text-xs font-semibold uppercase text-warning tracking-wide border-b">
              Devis en attente de réponse
            </div>
            {pendingQuotes.map((q) => (
              <Link
                key={q.id}
                to="/quotes/$id"
                params={{ id: q.id }}
                className="flex items-center justify-between px-5 py-3 hover:bg-muted/40 border-b last:border-0"
              >
                <div>
                  <div className="font-medium text-sm">{q.customers?.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {q.quote_number} {q.project_name ? `• ${q.project_name}` : ""}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="font-semibold text-sm">{formatTND(q.total)}</div>
                  <ArrowRight className="size-4 text-muted-foreground" />
                </div>
              </Link>
            ))}
          </div>
        )}

        {undeliveredInvoices.length > 0 && (
          <DeliveryInvoiceGroup
            title="Factures sans bon de livraison"
            items={undeliveredInvoices}
          />
        )}

        {partiallyDeliveredInvoices.length > 0 && (
          <DeliveryInvoiceGroup
            title="Factures partiellement livrees"
            items={partiallyDeliveredInvoices}
          />
        )}

        {draftDeliveryNotes.length > 0 && (
          <div>
            <div className="px-5 py-2 text-xs font-semibold uppercase text-primary tracking-wide border-b">
              Bons de livraison brouillon
            </div>
            {draftDeliveryNotes.map((note) => (
              <Link
                key={note.id}
                to="/delivery-notes/$id"
                params={{ id: note.id }}
                className="flex items-center justify-between px-5 py-3 hover:bg-muted/40 border-b last:border-0"
              >
                <div>
                  <div className="font-medium text-sm">{note.customers?.name}</div>
                  <div className="text-xs text-muted-foreground">{note.delivery_number}</div>
                </div>
                <ArrowRight className="size-4 text-muted-foreground" />
              </Link>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function DeliveryInvoiceGroup({
  title,
  items,
}: {
  title: string;
  items: { id: string; invoice_number: string; customers: { name: string | null } | null }[];
}) {
  return (
    <div>
      <div className="px-5 py-2 text-xs font-semibold uppercase text-primary tracking-wide border-b">
        {title}
      </div>
      {items.map((invoice) => (
        <Link
          key={invoice.id}
          to="/invoices/$id"
          params={{ id: invoice.id }}
          className="flex items-center justify-between px-5 py-3 hover:bg-muted/40 border-b last:border-0"
        >
          <div>
            <div className="font-medium text-sm">{invoice.customers?.name}</div>
            <div className="text-xs text-muted-foreground">{invoice.invoice_number}</div>
          </div>
          <ArrowRight className="size-4 text-muted-foreground" />
        </Link>
      ))}
    </div>
  );
}
