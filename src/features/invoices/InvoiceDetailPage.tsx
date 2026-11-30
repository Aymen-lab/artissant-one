import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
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
import { StateChip } from "@/components/ui/state-chip";
import { InlineError, usePageHeader } from "@/shared/components";
import { INVOICE_STATE } from "@/shared/lib/state-tokens";
import { Ban, FileText, MessageCircle, Plus, Printer, Receipt } from "lucide-react";
import { formatTND } from "@/shared/lib/format";
import { format } from "date-fns";
import { toast } from "sonner";
import { PaymentDialog, type PaymentRecord } from "@/features/payments/PaymentDialog";
import { InvoiceDocument } from "@/features/invoices/InvoiceDocument";
import { PaymentHistory } from "@/features/payments/PaymentHistory";
import { MoneyCard } from "@/components/ui/money-card";
import { useInvoicePayments } from "@/features/payments/useInvoicePayments";
import { WhatsAppRelanceComposer } from "@/features/follow-ups/WhatsAppRelanceComposer";
import { CreateDeliveryNoteDialog } from "@/features/delivery-notes/CreateDeliveryNoteDialog";
import { InvoiceIssueError, READINESS_LABELS, cancelInvoice, issueInvoice } from "./invoices.api";
import { fetchFulfilment } from "@/features/quotes/quotes.api";
import { confirmCustomerType } from "@/features/customers/customers.api";
import { Segmented } from "@/components/ui/segmented";
import {
  calculateInvoiceFinancialSummary,
  canRelanceInvoice,
  getInvoiceDisplayStatus,
  getInvoiceRecommendedAction,
  getOverdueDays,
  type InvoiceDisplayStatus,
} from "./invoice-domain";
import { useInvoiceDetail } from "./invoices.hooks";
import type { InvoiceLineSnapshot } from "./invoices.types";

type TabKey = "overview" | "invoice" | "payments" | "documents";

const TABS: { value: TabKey; label: string }[] = [
  { value: "overview", label: "Aperçu" },
  { value: "invoice", label: "Facture" },
  { value: "payments", label: "Paiements" },
  { value: "documents", label: "Documents liés" },
];

const LIFECYCLE = ["Brouillon", "Émise", "Envoyée", "Paiement", "Payée"];

function fmtD(d: string | null | undefined) {
  return d ? format(new Date(d), "dd/MM/yyyy") : "-";
}

export function InvoiceDetailPage({ id }: { id: string }) {
  const { profile, can } = useAuth();
  const cid = profile?.company_id;
  const nav = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const { invalidateInvoicePayments } = useInvoicePayments(id);
  const [payOpen, setPayOpen] = useState(false);
  const [editPayment, setEditPayment] = useState<PaymentRecord | null>(null);
  const [deliveryOpen, setDeliveryOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [relanceOpen, setRelanceOpen] = useState(false);
  const [issueOpen, setIssueOpen] = useState(false);
  const [issuing, setIssuing] = useState(false);
  const [earlyConfirmed, setEarlyConfirmed] = useState(false);
  const [missing, setMissing] = useState<string[]>([]);
  const [customerType, setCustomerType] = useState<"particulier" | "entreprise">("particulier");
  const params = new URLSearchParams(location.searchStr);
  const tab = (params.get("tab") as TabKey) || "overview";
  const fromSearch = params.get("fromSearch") ?? "";
  const fromStatus = params.get("fromStatus") ?? "";

  const { data, isLoading, error, refetch, isRefetching } = useInvoiceDetail(id, cid);
  const rootQuoteId = (data?.inv as { quote_id?: string | null } | undefined)?.quote_id ?? null;
  const { data: fulfilment } = useQuery({
    queryKey: ["quote-fulfilment", rootQuoteId],
    enabled: !!rootQuoteId,
    queryFn: () => fetchFulfilment(rootQuoteId!),
  });
  usePageHeader({
    title: (data?.inv as { invoice_number?: string } | undefined)?.invoice_number ?? "Facture",
    meta: (data?.inv as { customers?: { name?: string } } | undefined)?.customers?.name,
    back: {
      to: "/invoices",
      label: "Factures",
      search: {
        ...(fromSearch ? { search: fromSearch } : {}),
        ...(fromStatus ? { status: fromStatus } : {}),
      },
    },
  });

  if (isLoading || !data?.inv) {
    return (
      <div className="mx-auto max-w-6xl space-y-4 p-4">
        {error ? (
          <InlineError
            title="La facture n'a pas pu être chargée."
            onRetry={() => refetch()}
            retrying={isRefetching}
          />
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

  const recommended = getInvoiceRecommendedAction(displayStatus);
  const activePayments = payments.filter(
    (payment) => !payment.voided_at && (!payment.status || payment.status === "collected"),
  );
  const isCancelled = displayStatus === "cancelled";
  // Sales see invoices but record no money (authorization matrix).
  const readOnly = isCancelled || !can("payment.record");
  const hasPayments = payments.length > 0;
  const isDraft = inv.issue_state === "draft";
  // Issued invoices are immutable (Phase 5 corrects them); only a draft can be abandoned.
  const canCancel = isDraft && !isCancelled && !hasPayments;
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

  const handleCancelInvoice = async () => {
    setCancelling(true);
    try {
      await cancelInvoice(id, cancelReason);
      toast.success("Facture annulée.");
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

  const handleIssue = async () => {
    setIssuing(true);
    setMissing([]);
    try {
      // A historical customer without a type is confirmed inline, then the issue is retried.
      if (missing.includes("customer.customer_type") && inv.customer_id) {
        await confirmCustomerType(inv.customer_id, customerType);
      }
      await issueInvoice(id, earlyConfirmed);
      toast.success("Facture émise");
      setIssueOpen(false);
      qc.invalidateQueries({ queryKey: ["invoice", id] });
      qc.invalidateQueries({ queryKey: ["invoices"] });
      qc.invalidateQueries({ queryKey: ["invoice-allocations", id] });
      qc.invalidateQueries({ queryKey: ["quote", rootQuoteId] });
    } catch (e) {
      const err = e as InvoiceIssueError;
      if (err.code === "fiscal_readiness_incomplete") setMissing(err.missing);
      else toast.error(err.message ?? "Impossible d'émettre la facture");
    } finally {
      setIssuing(false);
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
        toast.error("Numéro WhatsApp manquant pour ce client.");
        return;
      }
      setRelanceOpen(true);
    }
  };

  return (
    <div>
      <div className="no-print mx-auto max-w-6xl space-y-5 bg-muted/30 p-3 sm:p-6">
        <div className="flex flex-wrap items-center justify-end gap-3">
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
              disabled={!canCancel || cancelling || !can("invoice.correct")}
            >
              <Ban className="me-2 size-4" />
              Abandonner le brouillon
            </Button>
            {isDraft && !isCancelled && can("invoice.issue") && (
              <Button size="sm" onClick={() => setIssueOpen(true)}>
                <Receipt className="me-2 size-4" />
                Émettre la facture
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="me-2 size-4" />
              Imprimer / PDF
            </Button>
          </div>
        </div>

        <header className="rounded-lg border bg-card p-5">
          <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                {isDraft ? (
                  <Badge variant="outline">Brouillon · non émise</Badge>
                ) : (
                  <StateChip state={INVOICE_STATE[displayStatus]} />
                )}
              </div>
              <div className="mt-3 space-y-1 text-sm">
                <div className="font-semibold">{inv.customers?.name ?? "Client non renseigné"}</div>
                <div className="text-muted-foreground">
                  {inv.quotes?.project_name || inv.quotes?.quote_number || "Facture directe"}
                </div>
                <div className="text-muted-foreground">Émise le {fmtD(inv.created_at)}</div>
              </div>
            </div>
            <MoneyCard
              title={displayStatus === "draft" ? "Montant du brouillon" : "Facture TTC"}
              contract={financial.invoiceTotal}
              collected={financial.paidTotal}
              pending={financial.pendingTotal}
              uncovered={Math.max(0, financial.remainingBalance - financial.pendingTotal)}
              scope={inv.invoice_number ?? "Brouillon"}
            />
          </div>
          <div className="mt-5 flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-xs font-semibold uppercase text-muted-foreground">
                Prochaine etape
              </div>
              <div className="mt-1 font-semibold">{recommended.label}</div>
              {!canRelance && recommended.action === "relance" && (
                <div className="mt-1 text-sm text-destructive">Numéro WhatsApp manquant</div>
              )}
            </div>
            {recommended.buttonLabel && recommended.action !== "none" && (
              <Button
                onClick={runRecommended}
                disabled={
                  isCancelled ||
                  (recommended.action === "relance" && !canRelance) ||
                  (recommended.action === "collect" && readOnly)
                }
                variant={recommended.action === "relance" ? "destructive" : "default"}
                className="w-full sm:w-auto"
              >
                {recommended.action === "relance" && <MessageCircle className="me-2 size-4" />}
                {recommended.buttonLabel}
              </Button>
            )}
          </div>
        </header>

        <InvoiceLifecycle status={displayStatus} />

        <section className="overflow-hidden rounded-lg border bg-card">
          <div className="flex gap-1 overflow-x-auto border-b bg-card px-3">
            {TABS.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => setTab(item.value)}
                className={`border-b-2 px-4 py-3 text-sm font-semibold ${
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
                readOnly={readOnly}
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
                pending={financial.pendingTotal}
                remaining={financial.remainingBalance}
                isFullyPaid={financial.isPaid}
                readOnly={readOnly}
                onAddPayment={() => {
                  setEditPayment(null);
                  setPayOpen(true);
                }}
                onEditPayment={(payment) => {
                  setEditPayment(payment);
                  setPayOpen(true);
                }}
                onChanged={invalidateInvoicePayments}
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
            invoice={{
              id: inv.id,
              total: financial.invoiceTotal,
              paid: financial.paidTotal,
              pending: financial.pendingTotal,
            }}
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

        <AlertDialog
          open={issueOpen}
          onOpenChange={(open) => {
            setIssueOpen(open);
            if (!open) setMissing([]);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Émettre la facture finale ?</AlertDialogTitle>
              <AlertDialogDescription>
                Elle reçoit son numéro définitif et ne peut plus être modifiée ni annulée. Les
                acomptes encaissés sont déduits une seule fois ; les chèques et traites en attente
                ne sont pas déduits.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <dl className="grid grid-cols-[1fr_auto] gap-y-1 rounded-sm border border-line p-3 text-sm">
              <dt>Total TTC</dt>
              <dd className="text-end font-medium">{formatTND(financial.invoiceTotal)}</dd>
              <dt>Acomptes encaissés déduits</dt>
              <dd className="text-end">{formatTND(financial.appliedDepositTotal)}</dd>
              {financial.pendingTotal > 0 && (
                <>
                  <dt className="text-muted-foreground">En attente (non déduits)</dt>
                  <dd className="text-end text-muted-foreground">
                    {formatTND(financial.pendingTotal)}
                  </dd>
                </>
              )}
              <dt className="font-semibold">Net à payer</dt>
              <dd className="text-end font-semibold">{formatTND(financial.remainingBalance)}</dd>
            </dl>
            {!fulfilment && (
              <label className="flex items-start gap-2 rounded-sm border border-amber/50 bg-amber-soft p-3 text-sm text-amber-ink">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4"
                  checked={earlyConfirmed}
                  onChange={(e) => setEarlyConfirmed(e.target.checked)}
                />
                Le travail n'est pas encore enregistré comme réalisé. Je confirme la facturation
                anticipée.
              </label>
            )}
            {missing.length > 0 && (
              <div
                role="alert"
                className="grid gap-1 rounded-sm border border-red/40 bg-red-soft p-3 text-sm"
              >
                <p className="font-medium text-red">Complétez avant d'émettre :</p>
                <ul className="list-disc ps-5">
                  {missing
                    .filter((m) => m !== "customer.customer_type")
                    .map((m) => (
                      <li key={m}>{READINESS_LABELS[m] ?? m}</li>
                    ))}
                </ul>
                {missing.includes("customer.customer_type") && (
                  <div className="grid gap-1.5 pt-1 text-ink">
                    <span>Ce client est-il un particulier ou une entreprise ?</span>
                    <Segmented
                      label="Type de client"
                      block
                      value={customerType}
                      onChange={setCustomerType}
                      options={[
                        { value: "particulier", label: "Particulier" },
                        { value: "entreprise", label: "Entreprise" },
                      ]}
                    />
                  </div>
                )}
                <div className="flex gap-3 pt-1">
                  <Link to="/settings" className="font-medium text-primary hover:underline">
                    Paramètres de l'atelier
                  </Link>
                  {inv.customer_id && (
                    <Link
                      to="/customers/$id"
                      params={{ id: inv.customer_id }}
                      className="font-medium text-primary hover:underline"
                    >
                      Fiche client
                    </Link>
                  )}
                </div>
              </div>
            )}
            <AlertDialogFooter>
              <AlertDialogCancel disabled={issuing}>Retour</AlertDialogCancel>
              <AlertDialogAction
                disabled={issuing || (!fulfilment && !earlyConfirmed)}
                onClick={(event) => {
                  event.preventDefault();
                  void handleIssue();
                }}
              >
                {issuing ? "Émission…" : "Émettre"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <AlertDialog open={cancelOpen} onOpenChange={setCancelOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Abandonner ce brouillon</AlertDialogTitle>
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
                {cancelling ? "Abandon..." : "Abandonner le brouillon"}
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
      <div className="rounded-lg border border-destructive/20 bg-destructive/5 p-4 text-sm font-semibold text-destructive">
        Cycle annule - cette facture ne doit plus recevoir de paiement ni de relance.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border bg-card p-4">
      <div className="flex min-w-[620px] items-center gap-2">
        {LIFECYCLE.map((stage, index) => {
          const complete = index < stageIndex || status === "paid";
          const current = index === stageIndex && status !== "paid";
          return (
            <div key={stage} className="flex flex-1 items-center gap-2">
              <div
                className={`grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold ${
                  complete
                    ? "bg-success text-success-foreground"
                    : current
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground"
                }`}
              >
                {index + 1}
              </div>
              <div className={`text-sm font-semibold ${current ? "text-primary" : ""}`}>
                {stage}
              </div>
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
        <Panel title="Résumé de la facture">
          <Info label="Client" value={inv.customers?.name ?? "-"} />
          <Info label="Devis lié" value={inv.quotes?.quote_number ?? "-"} />
          <Info label="Total facture" value={formatTND(financial.invoiceTotal)} />
          <Info label="Déjà encaissé" value={formatTND(financial.paidTotal)} success />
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
          <Activity label="Facture créée" date={inv.created_at} />
          {deposits
            .filter((p: PaymentRecord) => !p.voided_at)
            .map((payment: PaymentRecord) => (
              <Activity key={payment.id} label="Acompte repris du devis" date={payment.paid_at} />
            ))}
          {payments.map((payment: PaymentRecord) => (
            <Activity
              key={payment.id}
              label={payment.voided_at ? "Paiement annulé" : "Paiement enregistré"}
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
        <Info label="Date d'échéance" value={fmtD(inv.due_date)} />
        {!readOnly && financial.remainingBalance > 0 && (
          <Button className="mt-4 w-full" onClick={onPay}>
            <Plus className="me-2 size-4" />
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
            <div className="font-semibold">{invoice.invoice_number}</div>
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
              <th className="p-3 text-start">Designation</th>
              <th className="p-3 text-start">Dimensions</th>
              <th className="p-3 text-end">Quantité</th>
              <th className="p-3 text-end">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y bg-background">
            {lines.length ? (
              lines.map((line: InvoiceLineSnapshot) => (
                <tr key={line.id}>
                  <td className="p-3">
                    <div className="font-semibold">{line.designation}</div>
                    <div className="text-xs text-muted-foreground">
                      {[line.product_type, line.category].filter(Boolean).join(" - ")}
                    </div>
                  </td>
                  <td className="p-3 text-muted-foreground">{line.dimensions || "-"}</td>
                  <td className="p-3 text-end">
                    {Number(line.quantity)} {line.unit}
                  </td>
                  <td className="p-3 text-end font-semibold">{formatTND(line.line_total)}</td>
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
      <div className="ms-auto mt-4 max-w-sm space-y-2 rounded-md bg-muted/40 p-4 text-sm">
        <Info label="Total TTC" value={formatTND(financial.invoiceTotal)} />
        <Info label="Déjà payé" value={formatTND(financial.paidTotal)} success />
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
              <div className="font-semibold">{row.type}</div>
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
          <div className="p-8 text-center text-sm text-muted-foreground">Aucun document lié.</div>
        )}
      </div>
      <div className="mt-4 rounded-md border border-warning/30 bg-warning/10 p-4 text-sm">
        <div className="font-semibold">Changement de perimetre</div>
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
    <div className="rounded-md border bg-card p-4">
      <h2 className="mb-4 text-sm font-semibold uppercase text-muted-foreground">{title}</h2>
      {children}
    </div>
  );
}

function Info({ label, value, success, danger }: any) {
  return (
    <div className="flex items-center justify-between gap-3 border-b py-2 last:border-b-0">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span
        className={`text-end text-sm font-semibold ${success ? "text-success" : danger ? "text-destructive" : ""}`}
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
        <div className="text-sm font-semibold">{label}</div>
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
