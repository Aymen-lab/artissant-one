import { Link, useNavigate } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatTND } from "@/shared/lib/format";
import {
  Phone,
  MessageCircle,
  FileText,
  Receipt,
  Wallet,
  AlertCircle,
  TrendingUp,
  Plus,
  ChevronRight,
} from "lucide-react";
import { format } from "date-fns";
import { useCustomerWorkspace } from "./customers.hooks";
import { StateChip } from "@/components/ui/state-chip";
import { usePageHeader } from "@/shared/components";
import {
  CUSTOMER_RISK_STATE,
  CUSTOMER_STATE,
  INVOICE_STATE,
  QUOTE_STATE,
  stateToken,
} from "@/shared/lib/state-tokens";

const fmtD = (d: string | null | undefined) => (d ? format(new Date(d), "dd/MM/yyyy") : "—");

export function CustomerDetailPage({ id }: { id: string }) {
  const { profile } = useAuth();
  const cid = profile?.company_id;
  const nav = useNavigate();

  const { data, isLoading } = useCustomerWorkspace(id, !!cid);
  usePageHeader({
    title: data?.customer?.name ?? "Client",
    back: { to: "/customers", label: "Clients" },
    action: { label: "Nouveau devis", icon: Plus, to: "/quotes/new" },
  });

  if (isLoading)
    return (
      <div role="status" className="text-muted-foreground">
        Chargement…
      </div>
    );
  if (!data?.customer) return <div className="text-muted-foreground">Client introuvable.</div>;

  const { customer, quotes, invoices, payments, deliveryNotes } = data;

  const totalQuoted = quotes.reduce((s: number, q: any) => s + Number(q.total || 0), 0);
  const totalInvoiced = invoices.reduce((s: number, i: any) => s + Number(i.total || 0), 0);
  const totalPaid = invoices.reduce((s: number, i: any) => s + Number(i.paid || 0), 0);
  const totalBalance = invoices.reduce((s: number, i: any) => s + Number(i.balance || 0), 0);
  const today = new Date(new Date().toDateString());
  const overdueAmount = invoices
    .filter((i: any) => i.status !== "paid" && i.due_date && new Date(i.due_date) < today)
    .reduce((s: number, i: any) => s + Number(i.balance || 0), 0);

  const pendingQuotes = quotes.filter((q: any) => ["sent", "follow_up"].includes(q.status)).length;
  const acceptedNotInvoiced = quotes.filter(
    (q: any) => q.status === "accepted" && !invoices.find((i: any) => i.quote_id === q.id),
  ).length;

  // Recommended next action
  let nextAction: string | null = null;
  if (overdueAmount > 0) nextAction = `Relancer pour ${formatTND(overdueAmount)} en retard`;
  else if (acceptedNotInvoiced > 0) nextAction = `Suivre ${acceptedNotInvoiced} devis accepté(s)`;
  else if (pendingQuotes > 0) nextAction = `Faire un suivi sur ${pendingQuotes} devis en attente`;
  else if (totalBalance > 0) nextAction = `Encaisser le solde de ${formatTND(totalBalance)}`;

  return (
    <div className="space-y-5 max-w-5xl">
      {/* Customer info card */}
      <Card>
        <CardContent className="p-5">
          <div className="flex items-start gap-4 flex-wrap">
            <div className="size-14 rounded-full bg-primary/10 grid place-items-center font-semibold text-primary text-xl shrink-0">
              {customer.name.charAt(0).toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="sr-only">{customer.name}</p>
                <StateChip state={stateToken(CUSTOMER_STATE, customer.status)} />
                <StateChip state={stateToken(CUSTOMER_RISK_STATE, customer.risk_level)} />
              </div>
              {customer.address && (
                <div className="text-sm text-muted-foreground mt-1">{customer.address}</div>
              )}
              {customer.notes && (
                <div className="text-sm text-muted-foreground mt-1 italic">{customer.notes}</div>
              )}
            </div>
            {/* Contact actions */}
            <div className="flex items-center gap-2">
              {customer.phone && (
                <a
                  href={`tel:${customer.phone}`}
                  className="inline-flex h-11 items-center gap-1.5 rounded-sm border-[1.5px] border-ink bg-paper px-3 text-sm font-semibold hover:bg-hover md:h-10"
                >
                  <Phone className="size-4" />
                  {customer.phone}
                </a>
              )}
              {customer.whatsapp && (
                <a
                  href={`https://wa.me/${customer.whatsapp.replace(/\D/g, "")}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 items-center gap-1.5 rounded-sm border-[1.5px] border-ink bg-paper px-3 text-sm font-semibold hover:bg-hover md:h-10"
                >
                  <MessageCircle className="size-4" />
                  WhatsApp
                </a>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* KPI tiles */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
              <FileText className="size-3.5" />
              Total devisé
            </div>
            <div className="text-lg font-semibold">{formatTND(totalQuoted)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
              <Receipt className="size-3.5" />
              Total facturé
            </div>
            <div className="text-lg font-semibold">{formatTND(totalInvoiced)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
              <Wallet className="size-3.5" />
              Total encaissé
            </div>
            <div className="text-lg font-semibold text-success">{formatTND(totalPaid)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
              <TrendingUp className="size-3.5" />
              Solde restant
            </div>
            <div
              className={`text-lg font-semibold ${totalBalance > 0 ? "text-warning" : "text-success"}`}
            >
              {formatTND(totalBalance)}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
              <AlertCircle className="size-3.5" />
              En retard
            </div>
            <div
              className={`text-lg font-semibold ${overdueAmount > 0 ? "text-destructive" : "text-muted-foreground"}`}
            >
              {formatTND(overdueAmount)}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Next action banner */}
      {nextAction && (
        <div className="flex items-center gap-3 bg-primary/5 border border-primary/20 rounded-lg px-4 py-3 text-sm">
          <AlertCircle className="size-4 text-primary shrink-0" />
          <span className="font-medium text-primary">Action recommandée :</span>
          <span>{nextAction}</span>
        </div>
      )}

      {/* Devis */}
      <Card>
        <CardHeader className="pb-2 flex flex-row items-center justify-between">
          <CardTitle className="text-base">Devis ({quotes.length})</CardTitle>
          <Button size="sm" variant="outline" onClick={() => nav({ to: "/quotes/new" })}>
            <Plus className="size-4 me-1" />
            Nouveau devis
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          {quotes.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              Aucun devis pour ce client.
            </div>
          ) : (
            <div className="divide-y">
              {quotes.map((q: any) => {
                const s = stateToken(QUOTE_STATE, q.status);
                return (
                  <Link
                    key={q.id}
                    to="/quotes/$id"
                    params={{ id: q.id }}
                    className="flex items-center gap-3 p-4 hover:bg-muted/30"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium text-sm">{q.quote_number}</span>
                        <StateChip state={s} />
                        {q.project_name && (
                          <span className="text-xs text-muted-foreground">{q.project_name}</span>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground">{fmtD(q.created_at)}</div>
                    </div>
                    <div className="text-end">
                      <div className="font-semibold text-sm">{formatTND(q.total)}</div>
                    </div>
                    <ChevronRight
                      className="rtl-flip size-4 text-muted-foreground shrink-0"
                      aria-hidden="true"
                    />
                  </Link>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Factures */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Factures ({invoices.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {invoices.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              Aucune facture pour ce client.
            </div>
          ) : (
            <div className="divide-y">
              {invoices.map((inv: any) => {
                const overdue =
                  inv.status !== "paid" && inv.due_date && new Date(inv.due_date) < today;
                const effectiveStatus = overdue ? "overdue" : inv.status;
                const s = stateToken(INVOICE_STATE, effectiveStatus);
                return (
                  <Link
                    key={inv.id}
                    to="/invoices/$id"
                    params={{ id: inv.id }}
                    className="flex items-center gap-3 p-4 hover:bg-muted/30"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium text-sm">{inv.invoice_number}</span>
                        <StateChip state={s} />
                      </div>
                      <div className="text-xs text-muted-foreground">
                        Émise {fmtD(inv.created_at)} • Échéance{" "}
                        <span className={overdue ? "text-destructive font-medium" : ""}>
                          {fmtD(inv.due_date)}
                        </span>
                      </div>
                    </div>
                    <div className="text-end text-sm">
                      <div className="font-semibold">{formatTND(inv.total)}</div>
                      <div className="text-xs text-muted-foreground">
                        Reste {formatTND(inv.balance)}
                      </div>
                    </div>
                    <ChevronRight
                      className="rtl-flip size-4 text-muted-foreground shrink-0"
                      aria-hidden="true"
                    />
                  </Link>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Paiements */}
      {payments.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Paiements reçus ({payments.length})</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y">
              {payments.map((p: any) => (
                <div key={p.id} className="flex items-center gap-3 p-4 text-sm">
                  <div className="flex-1 min-w-0">
                    <div className="font-medium">{formatTND(p.amount)}</div>
                    <div className="text-xs text-muted-foreground">
                      {p.method ?? "—"} • {(p.invoices as any)?.invoice_number}
                    </div>
                  </div>
                  <div className="text-xs text-muted-foreground">{fmtD(p.paid_at)}</div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {deliveryNotes.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Bons de livraison ({deliveryNotes.length})</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y">
              {deliveryNotes.map((note: any) => (
                <Link
                  key={note.id}
                  to="/delivery-notes/$id"
                  params={{ id: note.id }}
                  className="flex items-center gap-3 p-4 text-sm hover:bg-muted/30"
                >
                  <div className="flex-1 min-w-0">
                    <div className="font-medium">{note.delivery_number}</div>
                    <div className="text-xs text-muted-foreground">
                      Facture {note.invoices?.invoice_number ?? "-"} • {fmtD(note.delivery_date)}
                    </div>
                  </div>
                  <Badge variant="secondary">{note.status}</Badge>
                </Link>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
