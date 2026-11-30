import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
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
import { ArrowLeft, Ban, FileText, MessageCircle, Plus, Printer, Receipt } from "lucide-react";
import { formatTND } from "@/shared/lib/format";
import { format } from "date-fns";
import { toast } from "sonner";
import { PaymentDialog, type PaymentRecord } from "@/features/payments/PaymentDialog";
import { InvoiceDocument } from "@/features/invoices/InvoiceDocument";
import { PaymentHistory } from "@/features/payments/PaymentHistory";
import { useInvoicePayments } from "@/features/payments/useInvoicePayments";
import { WhatsAppRelanceComposer } from "@/features/follow-ups/WhatsAppRelanceComposer";
import { CreateDeliveryNoteDialog } from "@/features/delivery-notes/CreateDeliveryNoteDialog";
import { cancelInvoice } from "./invoices.api";
import {
  calculateInvoiceFinancialSummary,
  canRelanceInvoice,
  getInvoiceDisplayStatus,
  getInvoiceRecommendedAction,
  getOverdueDays,
  INVOICE_STATUS_META,
  type InvoiceDisplayStatus,
} from "./invoice-domain";
import { useInvoiceDetail } from "./invoices.hooks";
import type { InvoiceLineSnapshot } from "./invoices.types";

type TabKey = "overview" | "invoice" | "payments" | "documents";

const TABS: { value: TabKey; label: string }[] = [
  { value: "overview", label: "Apercu" },
  { value: "invoice", label: "Facture" },
  { value: "payments", label: "Paiements" },
  { value: "documents", label: "Documents lies" },
];

const LIFECYCLE = ["Brouillon", "Emise", "Envoyee", "Paiement", "Payee"];

function fmtD(d: string | null | undefined) {
  return d ? format(new Date(d), "dd/MM/yyyy") : "-";
}

export function InvoiceDetailPage({ id }: { id: string }) {
  const { profile } = useAuth();
  const cid = profile?.company_id;
  const nav = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const { deletePayment: deletePaymentById } = useInvoicePayments(id);
  const [payOpen, setPayOpen] = useState(false);
  const [editPayment, setEditPayment] = useState<PaymentRecord | null>(null);
  const [deletePayment, setDeletePayment] = useState<PaymentRecord | null>(null);
  const [voidPaymentReason, setVoidPaymentReason] = useState("");
  const [deliveryOpen, setDeliveryOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [relanceOpen, setRelanceOpen] = useState(false);
  const params = new URLSearchParams(location.searchStr);
  const tab = (params.get("tab") as TabKey) || "overview";
  const fromSearch = params.get("fromSearch") ?? "";
  const fromStatus = params.get("fromStatus") ?? "";

  const { data, isLoading, error } = useInvoiceDetail(id, cid);

  if (isLoading || !data?.inv) {
    return (
      <div className="mx-auto max-w-6xl space-y-4 p-4">
        {error ? (
          <div className="rounded-lg border bg-card p-8 text-sm text-destructive">
            Impossible de charger cette facture. Veuillez reessayer.
          </div>
        ) : (
          <>
            <Skeleton className="h-44 rounded-lg" />
            <Skeleton className="h-96 rounded-lg" />
          </>
        )}
      </div>
    );
  }

  const inv = data.inv as any;
  const company = data.company as any;
  const payments = (data.payments ?? []) as PaymentRecord[];
  const deposits = (data.deposits ?? []) as PaymentRecord[];
  const financial = calculateInvoiceFinancialSummary({ invoice: inv, payments, deposits });
  const displayStatus = getInvoiceDisplayStatus(inv, financial);
  const meta = INVOICE_STATUS_META[displayStatus];
  const recommended = getInvoiceRecommendedAction(displayStatus);
  const activePayments = payments.filter((payment) => !payment.voided_at);
  const isCancelled = displayStatus === "cancelled";
  const hasPayments = payments.length > 0;
  const canCancel =
    !isCancelled && inv.status === "unpaid" && Number(inv.paid || 0) === 0 && !hasPayments;
  const lines = normalizeInvoiceLines(data.invoiceLines, inv.quotes?.quote_lines ?? []);
  const canRelance = canRelanceInvoice({
    invoice: inv,
    financialSummary: financial,
    customer: inv.customers,
  });

  const setTab = (next: TabKey) => {
    nav({
      to: "/invoices/$id",
      params: { id },
      search: { tab: next, fromSearch, fromStatus } as never,
      replace: true,
    });
  };

  const backSearch = {
    ...(fromSearch ? { search: fromSearch } : {}),
    ...(fromStatus ? { status: fromStatus } : {}),
  } as never;

  const confirmDelete = async () => {
    if (!deletePayment) return;
    const deleted = await deletePaymentById(deletePayment.id, voidPaymentReason);
    if (deleted) {
      setDeletePayment(null);
      setVoidPaymentReason("");
    }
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
      qc.invalidateQueries({ queryKey: ["follow_ups", cid] });
    } catch (e: any) {
      toast.error(e.message ?? "Impossible d'annuler la facture");
    } finally {
      setCancelling(false);
    }
  };

  const runRecommended = () => {
    if (recommended.action === "collect") {
      setEditPayment(null);
      setPayOpen(true);
      return;
    }
    if (recommended.action === "relance") {
      if (!inv.customers?.whatsapp && !inv.customers?.phone) {
        toast.error("Numero WhatsApp manquant");
        return;
      }
      setRelanceOpen(true);
    }
  };

  return (
    <div>
      <div className="no-print mx-auto max-w-6xl space-y-5 bg-muted/30 p-3 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/invoices"
            search={backSearch}
            className="inline-flex items-center text-sm font-semibold text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="mr-1 size-4" />
            Factures / {inv.invoice_number}
          </Link>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDeliveryOpen(true)}
              disabled={isCancelled}
            >
              Bon de livraison
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCancelOpen(true)}
              disabled={!canCancel || cancelling}
            >
              <Ban className="mr-2 size-4" />
              Annuler
            </Button>
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="mr-2 size-4" />
              Imprimer / PDF
            </Button>
          </div>
        </div>

        <header className="rounded-lg border bg-card p-5 shadow-sm">
          <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-3xl font-black tracking-tight">
                  {inv.invoice_number}
                </h1>
                <Badge className={`border ${meta.badgeClass}`}>{meta.label}</Badge>
                {displayStatus !== "cancelled" && displayStatus !== "draft" && (
                  <Badge className="border border-primary/20 bg-primary/10 text-primary">
                    Envoyee
                  </Badge>
                )}
              </div>
              <div className="mt-3 space-y-1 text-sm">
                <div className="font-bold">{inv.customers?.name ?? "Client non renseigne"}</div>
                <div className="text-muted-foreground">
                  {inv.quotes?.project_name || inv.quotes?.quote_number || "Facture directe"}
                </div>
                <div className="text-muted-foreground">Emise le {fmtD(inv.created_at)}</div>
              </div>
            </div>
            <div className="rounded-md bg-muted/40 p-4 text-right">
              <div className="text-3xl font-black tracking-tight">
                {formatTND(
                  displayStatus === "draft" ? financial.invoiceTotal : financial.remainingBalance,
                )}
              </div>
              <div className="mt-1 text-sm text-muted-foreground">
                {displayStatus === "paid"
                  ? "Facture entierement payee"
                  : displayStatus === "draft"
                    ? "Montant du brouillon"
                    : `Reste a encaisser sur ${formatTND(financial.invoiceTotal)}`}
              </div>
              <Progress
                value={
                  financial.invoiceTotal > 0
                    ? Math.min(100, (financial.paidTotal / financial.invoiceTotal) * 100)
                    : 0
                }
                className="mt-4 h-2"
              />
            </div>
          </div>
          <div className="mt-5 flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-xs font-bold uppercase text-muted-foreground">
                Prochaine etape
              </div>
              <div className="mt-1 font-bold">{recommended.label}</div>
              {!canRelance && recommended.action === "relance" && (
                <div className="mt-1 text-sm text-destructive">Numero WhatsApp manquant</div>
              )}
            </div>
            {recommended.buttonLabel && recommended.action !== "none" && (
              <Button
                onClick={runRecommended}
                disabled={isCancelled || (recommended.action === "relance" && !canRelance)}
                variant={recommended.action === "relance" ? "destructive" : "default"}
                className="w-full sm:w-auto"
              >
                {recommended.action === "relance" && <MessageCircle className="mr-2 size-4" />}
                {recommended.buttonLabel}
              </Button>
            )}
          </div>
        </header>

        <InvoiceLifecycle status={displayStatus} />

        <section className="overflow-hidden rounded-lg border bg-card shadow-sm">
          <div className="flex gap-1 overflow-x-auto border-b bg-card px-3">
            {TABS.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => setTab(item.value)}
                className={`border-b-2 px-4 py-3 text-sm font-bold ${
                  tab === item.value
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="bg-muted/40 p-3 sm:p-5">
            {tab === "overview" && (
              <OverviewTab
                inv={inv}
                financial={financial}
                payments={payments}
                deposits={deposits}
                followups={data.followups ?? []}
                onPay={() => {
                  setEditPayment(null);
                  setPayOpen(true);
                }}
                readOnly={isCancelled}
              />
            )}
            {tab === "invoice" && (
              <InvoiceScreenDocument invoice={inv} lines={lines} financial={financial} />
            )}
            {tab === "payments" && (
              <PaymentHistory
                payments={payments}
                followups={data.followups}
                invoicePaid={financial.paidTotal}
                remaining={financial.remainingBalance}
                isFullyPaid={financial.isPaid}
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
            )}
            {tab === "documents" && (
              <LinkedDocumentsTab
                inv={inv}
                lines={lines}
                deliveryNotes={data.deliveryNotes ?? []}
                financial={financial}
              />
            )}
          </div>
        </section>

        <CreateDeliveryNoteDialog
          source={{ type: "invoice", id: inv.id }}
          companyId={cid}
          open={deliveryOpen}
          onOpenChange={setDeliveryOpen}
          defaultAddress={inv.customers?.address}
        />

        {!isCancelled && (
          <PaymentDialog
            invoice={{ id: inv.id, total: financial.invoiceTotal, paid: financial.paidTotal }}
            payment={editPayment ?? undefined}
            open={payOpen}
            onOpenChange={(o) => {
              setPayOpen(o);
              if (!o) setEditPayment(null);
            }}
          />
        )}

        <Dialog open={relanceOpen} onOpenChange={setRelanceOpen}>
          {relanceOpen && cid && (
            <WhatsAppRelanceComposer
              companyId={cid}
              target={{
                kind: "invoice",
                id: inv.id,
                ref: inv.invoice_number,
                customer: {
                  id: inv.customers?.id ?? inv.customer_id,
                  name: inv.customers?.name ?? "Client",
                  phone: inv.customers?.phone,
                  whatsapp: inv.customers?.whatsapp,
                },
                amount: financial.remainingBalance,
                partialPaid: financial.paidTotal,
                date: inv.due_date,
                daysOverdue: getOverdueDays(inv.due_date),
                priority:
                  getOverdueDays(inv.due_date) >= 30 || financial.remainingBalance > 5000
                    ? "high"
                    : "medium",
                suggested: "Relancer la facture",
                latest: data.followups?.[0],
              }}
              history={data.followups ?? []}
              onSaved={() => {
                qc.invalidateQueries({ queryKey: ["follow_ups", cid] });
                qc.invalidateQueries({ queryKey: ["invoice", id] });
              }}
              onClose={() => setRelanceOpen(false)}
            />
          )}
        </Dialog>

        <AlertDialog open={cancelOpen} onOpenChange={setCancelOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Annuler la facture</AlertDialogTitle>
              <AlertDialogDescription>
                La facture sera conservee avec son numero, mais exclue des montants actifs.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <Textarea
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Motif optionnel"
            />
            <AlertDialogFooter>
              <AlertDialogCancel disabled={cancelling}>Fermer</AlertDialogCancel>
              <AlertDialogAction onClick={handleCancelInvoice} disabled={cancelling}>
                {cancelling ? "Annulation..." : "Annuler la facture"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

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
                Le paiement restera dans l'historique, mais il ne comptera plus comme montant paye.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <Textarea
              value={voidPaymentReason}
              onChange={(e) => setVoidPaymentReason(e.target.value)}
              placeholder="Motif optionnel"
            />
            <AlertDialogFooter>
              <AlertDialogCancel>Fermer</AlertDialogCancel>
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

      <div className="print-only">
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
          payments={activePayments}
        />
      </div>
    </div>
  );
}

function InvoiceLifecycle({ status }: { status: InvoiceDisplayStatus }) {
  const stageIndex =
    status === "draft"
      ? 0
      : status === "issued"
        ? 1
        : status === "sent" || status === "overdue" || status === "partially_paid"
          ? 3
          : status === "paid"
            ? 4
            : -1;

  if (status === "cancelled") {
    return (
      <div className="rounded-lg border border-destructive/20 bg-destructive/5 p-4 text-sm font-bold text-destructive">
        Cycle annule - cette facture ne doit plus recevoir de paiement ni de relance.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border bg-card p-4 shadow-sm">
      <div className="flex min-w-[620px] items-center gap-2">
        {LIFECYCLE.map((stage, index) => {
          const complete = index < stageIndex || status === "paid";
          const current = index === stageIndex && status !== "paid";
          return (
            <div key={stage} className="flex flex-1 items-center gap-2">
              <div
                className={`grid size-8 shrink-0 place-items-center rounded-full text-xs font-black ${
                  complete
                    ? "bg-success text-success-foreground"
                    : current
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground"
                }`}
              >
                {index + 1}
              </div>
              <div className={`text-sm font-bold ${current ? "text-primary" : ""}`}>{stage}</div>
              {index < LIFECYCLE.length - 1 && <div className="h-px flex-1 bg-border" />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function OverviewTab({ inv, financial, payments, deposits, followups, onPay, readOnly }: any) {
  return (
    <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
      <div className="space-y-4">
        <Panel title="Resume de la facture">
          <Info label="Client" value={inv.customers?.name ?? "-"} />
          <Info label="Devis lie" value={inv.quotes?.quote_number ?? "-"} />
          <Info label="Total facture" value={formatTND(financial.invoiceTotal)} />
          <Info label="Deja encaisse" value={formatTND(financial.paidTotal)} success />
          <Info label="Reste" value={formatTND(financial.remainingBalance)} danger />
          <Progress
            value={
              financial.invoiceTotal > 0
                ? Math.min(100, (financial.paidTotal / financial.invoiceTotal) * 100)
                : 0
            }
            className="mt-3 h-2"
          />
        </Panel>
        <Panel title="Activite recente">
          <Activity label="Facture creee" date={inv.created_at} />
          {deposits
            .filter((p: PaymentRecord) => !p.voided_at)
            .map((payment: PaymentRecord) => (
              <Activity key={payment.id} label="Acompte repris du devis" date={payment.paid_at} />
            ))}
          {payments.map((payment: PaymentRecord) => (
            <Activity
              key={payment.id}
              label={payment.voided_at ? "Paiement annule" : "Paiement enregistre"}
              date={payment.voided_at || payment.paid_at}
            />
          ))}
          {followups.map((followup: any) => (
            <Activity
              key={followup.id}
              label="Relance WhatsApp initiee"
              date={followup.created_at}
            />
          ))}
        </Panel>
      </div>
      <Panel title="Encaissement">
        <Info label="Acompte repris du devis" value={formatTND(financial.appliedDepositTotal)} />
        <Info label="Paiements facture" value={formatTND(financial.paymentTotal)} />
        <Info label="Date d'echeance" value={fmtD(inv.due_date)} />
        {!readOnly && financial.remainingBalance > 0 && (
          <Button className="mt-4 w-full" onClick={onPay}>
            <Plus className="mr-2 size-4" />
            Encaisser
          </Button>
        )}
      </Panel>
    </div>
  );
}

function InvoiceScreenDocument({ invoice, lines, financial }: any) {
  return (
    <Panel title="Facture">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="grid size-10 place-items-center rounded-md bg-primary/10 text-primary">
            <Receipt className="size-5" />
          </div>
          <div>
            <div className="font-black">{invoice.invoice_number}</div>
            <div className="text-sm text-muted-foreground">Vue compacte de la facture ecran</div>
          </div>
        </div>
        <Button variant="outline" onClick={() => window.print()}>
          PDF
        </Button>
      </div>
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full min-w-[620px] text-sm">
          <thead className="bg-muted/60 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="p-3 text-left">Designation</th>
              <th className="p-3 text-left">Dimensions</th>
              <th className="p-3 text-right">Quantite</th>
              <th className="p-3 text-right">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y bg-background">
            {lines.length ? (
              lines.map((line: InvoiceLineSnapshot) => (
                <tr key={line.id}>
                  <td className="p-3">
                    <div className="font-bold">{line.designation}</div>
                    <div className="text-xs text-muted-foreground">
                      {[line.product_type, line.category].filter(Boolean).join(" - ")}
                    </div>
                  </td>
                  <td className="p-3 text-muted-foreground">{line.dimensions || "-"}</td>
                  <td className="p-3 text-right">
                    {Number(line.quantity)} {line.unit}
                  </td>
                  <td className="p-3 text-right font-black">{formatTND(line.line_total)}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td className="p-8 text-center text-muted-foreground" colSpan={4}>
                  Aucune ligne de facture.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="ml-auto mt-4 max-w-sm space-y-2 rounded-md bg-muted/40 p-4 text-sm">
        <Info label="Total TTC" value={formatTND(financial.invoiceTotal)} />
        <Info label="Deja paye" value={formatTND(financial.paidTotal)} success />
        <Info label="Reste" value={formatTND(financial.remainingBalance)} danger />
      </div>
    </Panel>
  );
}

function LinkedDocumentsTab({ inv, lines, deliveryNotes, financial }: any) {
  const rows = [
    inv.quotes
      ? {
          id: inv.quotes.id,
          type: "Devis original",
          number: inv.quotes.quote_number,
          description: inv.quotes.project_name ?? "Devis source",
          amount: inv.quotes.total,
          date: inv.created_at,
          href: `/quotes/${inv.quotes.id}`,
          status: inv.quotes.status,
        }
      : null,
    {
      id: inv.id,
      type: "Facture",
      number: inv.invoice_number,
      description: `${lines.length} ligne(s) snapshot`,
      amount: financial.invoiceTotal,
      date: inv.created_at,
      href: null,
      status: inv.status,
    },
    ...deliveryNotes.map((note: any) => ({
      id: note.id,
      type: "Bon de livraison",
      number: note.delivery_number,
      description: note.delivery_address ?? "Livraison",
      amount: null,
      date: note.created_at,
      href: `/delivery-notes/${note.id}`,
      status: note.status,
    })),
  ].filter(Boolean);

  return (
    <Panel title="Documents lies">
      <div className="divide-y rounded-md border bg-background">
        {rows.length ? (
          rows.map((row: any) => (
            <a
              key={row.id}
              href={row.href ?? "#"}
              onClick={(e) => !row.href && e.preventDefault()}
              className="grid gap-2 p-3 text-sm hover:bg-muted/30 sm:grid-cols-[150px_1fr_120px_120px]"
            >
              <div className="font-bold">{row.type}</div>
              <div>
                <div className="font-semibold">{row.number}</div>
                <div className="text-xs text-muted-foreground">{row.description}</div>
              </div>
              <div className="text-muted-foreground">
                {row.amount ? formatTND(row.amount) : "-"}
              </div>
              <Badge variant="secondary" className="w-fit">
                {row.status}
              </Badge>
            </a>
          ))
        ) : (
          <div className="p-8 text-center text-sm text-muted-foreground">Aucun document lie.</div>
        )}
      </div>
      <div className="mt-4 rounded-md border border-warning/30 bg-warning/10 p-4 text-sm">
        <div className="font-bold">Changement de perimetre</div>
        <div className="mt-1 text-muted-foreground">
          Si un avenant accepte modifie des elements deja factures, la facture emise reste
          inchangee. Les corrections doivent passer par un avoir et/ou une facture complementaire.
        </div>
      </div>
    </Panel>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-md border bg-card p-4 shadow-sm">
      <h2 className="mb-4 text-sm font-black uppercase text-muted-foreground">{title}</h2>
      {children}
    </div>
  );
}

function Info({ label, value, success, danger }: any) {
  return (
    <div className="flex items-center justify-between gap-3 border-b py-2 last:border-b-0">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span
        className={`text-right text-sm font-black ${success ? "text-success" : danger ? "text-destructive" : ""}`}
      >
        {value}
      </span>
    </div>
  );
}

function Activity({ label, date }: { label: string; date: string | null | undefined }) {
  return (
    <div className="flex items-start gap-3 py-2">
      <div className="mt-1 grid size-7 place-items-center rounded-full bg-primary/10 text-primary">
        <FileText className="size-3.5" />
      </div>
      <div>
        <div className="text-sm font-bold">{label}</div>
        <div className="text-xs text-muted-foreground">{fmtD(date)}</div>
      </div>
    </div>
  );
}

function normalizeInvoiceLines(
  invoiceLines: InvoiceLineSnapshot[] = [],
  quoteLines: any[] = [],
): InvoiceLineSnapshot[] {
  if (invoiceLines.length) return invoiceLines;
  return quoteLines.map((line, index) => {
    const lineTotal =
      line.unit === "m2"
        ? Number(line.width || 0) *
          Number(line.height || 0) *
          Number(line.quantity || 0) *
          Number(line.unit_price || 0)
        : line.unit === "ml"
          ? Number(line.width || 0) * Number(line.quantity || 0) * Number(line.unit_price || 0)
          : Number(line.quantity || 0) * Number(line.unit_price || 0);
    return {
      id: line.id,
      invoice_id: "",
      designation: line.description || line.product_type || "Ligne facture",
      product_type: line.product_type,
      category: line.category,
      dimensions:
        line.unit === "m2"
          ? `${line.width} x ${line.height} m`
          : line.unit === "ml"
            ? `${line.width} ml`
            : null,
      quantity: Number(line.quantity || 0),
      unit: line.unit,
      unit_price: Number(line.unit_price || 0),
      line_total: lineTotal,
      position: line.position ?? index,
    };
  });
}
