import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { ArrowLeft, Ban, Plus, Printer, MessageCircle } from "lucide-react";
import { formatTND } from "@/shared/lib/format";
import { format } from "date-fns";
import { toast } from "sonner";
import { PaymentDialog, type PaymentRecord } from "@/features/payments/PaymentDialog";
import { InvoiceDocument } from "@/features/invoices/InvoiceDocument";
import { PaymentHistory } from "@/features/payments/PaymentHistory";
import { useInvoicePayments } from "@/features/payments/useInvoicePayments";
import { cancelInvoice } from "./invoices.api";
import { useInvoiceDetail } from "./invoices.hooks";

const STATUS: Record<string, { label: string; cls: string }> = {
  unpaid: { label: "Non payée", cls: "bg-muted text-muted-foreground" },
  partial: { label: "Partiellement payée", cls: "bg-warning/15 text-warning" },
  paid: { label: "Payée", cls: "bg-success/15 text-success" },
  overdue: { label: "En retard", cls: "bg-destructive/15 text-destructive" },
  cancelled: { label: "Annulee", cls: "bg-muted text-muted-foreground" },
};

const fmtD = (d: string | null | undefined) => (d ? format(new Date(d), "dd/MM/yyyy") : "—");

export function InvoiceDetailPage({ id }: { id: string }) {
  const { profile } = useAuth();
  const cid = profile?.company_id;
  const nav = useNavigate();
  const qc = useQueryClient();
  const { deletePayment: deletePaymentById } = useInvoicePayments(id);
  const [payOpen, setPayOpen] = useState(false);
  const [editPayment, setEditPayment] = useState<PaymentRecord | null>(null);
  const [deletePayment, setDeletePayment] = useState<PaymentRecord | null>(null);
  const [voidPaymentReason, setVoidPaymentReason] = useState("");
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);

  const { data } = useInvoiceDetail(id, cid);

  if (!data?.inv) return <div className="text-muted-foreground p-4">Chargement…</div>;
  const inv = data.inv as any;
  const company = data.company as any;
  const overdue =
    inv.status !== "paid" &&
    inv.due_date &&
    new Date(inv.due_date) < new Date(new Date().toDateString());
  const isCancelled = !!inv.cancelled_at;
  const effectiveStatus = isCancelled ? "cancelled" : overdue ? "overdue" : inv.status;
  const remaining = Number(inv.balance);
  const isFullyPaid = remaining <= 0;
  const hasPhone = !!(inv.customers?.whatsapp || inv.customers?.phone);
  const hasPayments = (data.payments?.length ?? 0) > 0;
  const canCancel =
    !isCancelled && inv.status === "unpaid" && Number(inv.paid || 0) === 0 && !hasPayments;

  const confirmDelete = async () => {
    if (!deletePayment) return;
    const deleted = await deletePaymentById(deletePayment.id, voidPaymentReason);
    if (deleted) {
      setDeletePayment(null);
      setVoidPaymentReason("");
    }
  };

  const sendReminderWhatsApp = () => {
    if (!hasPhone || isCancelled) return;
    const msg =
      `Bonjour ${inv.customers?.name},\n\n` +
      `Nous vous rappelons que la facture *${inv.invoice_number}* ` +
      `d'un montant de *${formatTND(remaining)}* reste à régler.\n\n` +
      `Échéance : ${fmtD(inv.due_date)}.\n\nMerci pour votre règlement.\n${company?.name ?? ""}`;
    const phone = (inv.customers?.whatsapp || inv.customers?.phone || "").replace(/\D/g, "");
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`, "_blank");
  };

  const handleCancelInvoice = async () => {
    setCancelling(true);
    try {
      await cancelInvoice(id, cancelReason);
      toast.success("Facture annulee");
      setCancelOpen(false);
      setCancelReason("");
      qc.invalidateQueries({ queryKey: ["invoice", id] });
      qc.invalidateQueries({ queryKey: ["invoices"] });
      qc.invalidateQueries({ queryKey: ["dashboard", cid] });
      qc.invalidateQueries({ queryKey: ["dashboard-actions", cid] });
      qc.invalidateQueries({ queryKey: ["follow_ups"] });
    } catch (e: any) {
      toast.error(e.message ?? "Impossible d'annuler la facture");
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="space-y-5 max-w-5xl">
      {/* Toolbar */}
      <div className="flex items-center justify-between gap-3 flex-wrap no-print">
        <div className="flex items-center gap-3">
          <Link
            to="/invoices"
            className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-4 mr-1" />
            Factures
          </Link>
          <h1 className="text-lg font-display font-semibold">{inv.invoice_number}</h1>
          <Badge className={STATUS[effectiveStatus]?.cls}>{STATUS[effectiveStatus]?.label}</Badge>
        </div>
        <div className="flex gap-2 flex-wrap">
          {!isCancelled && !isFullyPaid && hasPhone && (
            <Button variant="outline" size="sm" onClick={sendReminderWhatsApp}>
              <MessageCircle className="size-4 mr-2" />
              Relance WhatsApp
            </Button>
          )}
          {!isCancelled && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCancelOpen(true)}
              disabled={!canCancel || cancelling}
              title={
                canCancel
                  ? "Annuler cette facture"
                  : "Seules les factures impayees sans paiement peuvent etre annulees"
              }
            >
              <Ban className="size-4 mr-2" />
              Annuler la facture
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="size-4 mr-2" />
            Imprimer / PDF
          </Button>
          {!isCancelled && !isFullyPaid && (
            <Button
              size="sm"
              onClick={() => {
                setEditPayment(null);
                setPayOpen(true);
              }}
            >
              <Plus className="size-4 mr-2" />
              Enregistrer un paiement
            </Button>
          )}
          {!isCancelled && isFullyPaid && (
            <Badge className="bg-success/15 text-success px-3 py-1.5 text-sm font-semibold">
              ✓ Facture soldée
            </Badge>
          )}
        </div>
      </div>

      {isCancelled && (
        <Card className="no-print border-muted bg-muted/30">
          <CardContent className="p-4 text-sm">
            <div className="font-semibold">Facture annulee</div>
            <div className="text-muted-foreground mt-1">
              Cette facture reste conservee avec son numero et elle est masquee des vues courantes.
              {inv.cancellation_reason ? ` Motif : ${inv.cancellation_reason}` : ""}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 no-print">
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Total TTC</div>
            <div className="text-lg font-semibold mt-1">{formatTND(inv.total)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Montant payé</div>
            <div className="text-lg font-semibold mt-1 text-success">{formatTND(inv.paid)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Reste à payer</div>
            <div
              className={`text-lg font-semibold mt-1 ${
                remaining === 0 ? "text-success" : overdue ? "text-destructive" : "text-warning"
              }`}
            >
              {formatTND(remaining)}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Date d'échéance</div>
            <div className={`text-lg font-semibold mt-1 ${overdue ? "text-destructive" : ""}`}>
              {fmtD(inv.due_date)}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Quick info */}
      <Card className="no-print">
        <CardContent className="p-5 text-sm">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <span className="text-muted-foreground">Client : </span>
              <Link
                to="/customers/$id"
                params={{ id: inv.customer_id }}
                className="font-medium hover:underline text-primary"
              >
                {inv.customers?.name}
              </Link>
            </div>
            <div>
              <span className="text-muted-foreground">Date de facturation : </span>
              {fmtD(inv.created_at)}
            </div>
            <div>
              <span className="text-muted-foreground">Date d'échéance : </span>
              <span className={overdue ? "text-destructive font-medium" : ""}>
                {fmtD(inv.due_date)}
              </span>
            </div>
            <div>
              <span className="text-muted-foreground">Devis source : </span>
              {inv.quote_id ? (
                <Link
                  to="/quotes/$id"
                  params={{ id: inv.quote_id }}
                  className="text-primary hover:underline"
                >
                  {inv.quotes?.quote_number ?? "Voir"}
                </Link>
              ) : (
                "—"
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Printable invoice document */}
      <Card className="print-area">
        <InvoiceDocument
          invoice={{
            ...inv,
            quotes: inv.quotes
              ? {
                  ...inv.quotes,
                  quote_lines: inv.quotes.quote_lines ?? [],
                }
              : null,
          }}
          company={company}
          payments={(data.payments ?? []).filter((payment: PaymentRecord) => !payment.voided_at)}
        />
      </Card>
      <PaymentHistory
        payments={data.payments as PaymentRecord[]}
        followups={data.followups}
        invoicePaid={Number(inv.paid)}
        remaining={remaining}
        isFullyPaid={isFullyPaid}
        readOnly={isCancelled}
        onAddPayment={() => {
          setEditPayment(null);
          setPayOpen(true);
        }}
        onEditPayment={(payment) => {
          setEditPayment(payment);
          setPayOpen(true);
        }}
        onDeletePayment={setDeletePayment}
      />
      {/* Payment dialog */}
      {!isCancelled && (
        <PaymentDialog
          invoice={{ id: inv.id, total: Number(inv.total), paid: Number(inv.paid) }}
          payment={editPayment ?? undefined}
          open={payOpen}
          onOpenChange={(o) => {
            setPayOpen(o);
            if (!o) setEditPayment(null);
          }}
        />
      )}

      <AlertDialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Annuler la facture</AlertDialogTitle>
            <AlertDialogDescription>
              La facture sera conservee avec son numero, mais elle sera masquee des listes courantes
              et exclue des totaux actifs.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Textarea
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Motif optionnel"
          />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={cancelling}>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={handleCancelInvoice} disabled={cancelling}>
              {cancelling ? "Annulation..." : "Annuler la facture"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Void payment confirm */}
      <AlertDialog
        open={!!deletePayment}
        onOpenChange={(o) => {
          if (!o) {
            setDeletePayment(null);
            setVoidPaymentReason("");
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Annuler ce paiement ?</AlertDialogTitle>
            <AlertDialogDescription>
              Le paiement restera dans l'historique, mais il ne comptera plus comme montant paye. Le
              solde de la facture sera recalcule automatiquement.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Textarea
            value={voidPaymentReason}
            onChange={(e) => setVoidPaymentReason(e.target.value)}
            placeholder="Motif optionnel"
          />
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Annuler le paiement
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
