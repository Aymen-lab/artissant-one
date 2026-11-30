import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Progress } from "@/components/ui/progress";
import { formatTND, PRODUCT_TYPES, UNITS } from "@/shared/lib/format";
import { format } from "date-fns";
import {
  Archive,
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  Copy,
  Edit,
  FileCheck,
  FileText,
  GitBranch,
  Hammer,
  MoreHorizontal,
  Printer,
  Send,
  Truck,
  WalletCards,
} from "lucide-react";
import { toast } from "sonner";
import { CreateDeliveryNoteDialog } from "@/features/delivery-notes/CreateDeliveryNoteDialog";
import { calculateDeliveryProgress } from "@/features/delivery-notes/delivery-notes.api";
import { useQuoteDeliveryNotes } from "@/features/delivery-notes/delivery-notes.hooks";
import {
  fetchQuoteDeposits,
  recordQuoteDeposit,
  voidPayment,
} from "@/features/payments/payments.api";
import { ConvertToInvoiceDialog } from "./ConvertToInvoiceDialog";
import { QuoteDocument } from "./QuoteDocument";
import { QuoteLifecycleStepper } from "./QuoteLifecycleStepper";
import {
  archiveQuote,
  createAmendmentQuote,
  createInvoiceFromQuote,
  duplicateQuote,
  fetchChildAmendments,
  fetchParentQuote,
  fetchQuoteDetail,
  fetchQuoteStatusEvents,
  setQuoteStatus,
  setQuoteWorkStatus,
} from "./quotes.api";
import type { QuoteStatus } from "./quote-status";
import type { QuoteRef, QuoteType } from "./quote.types";
import {
  canSendQuote,
  getRecommendedQuoteAction,
  type QuoteCommercialAction,
} from "./quote-commercial-workflow";
import { deriveQuoteLifecycle } from "./quote-lifecycle";
import {
  deriveQuoteWorkflow,
  normalizeWorkStatus,
  QUOTE_WORK_STATUS_LABELS,
  QUOTE_WORK_STATUSES,
  type QuoteWorkStatus,
} from "./quote-workflow";
import { getQuoteCapabilities } from "./quote-capabilities";
import { resolveQuoteDetailTab, type QuoteDetailTab } from "./quote-detail-tabs";
import { QuoteCaseHeader as MockupQuoteCaseHeader } from "./detail/QuoteCaseHeader";
import { QuoteLifecycleStrip } from "./detail/QuoteLifecycleStrip";
import { QuoteDetailTabs } from "./detail/QuoteDetailTabs";
import { QuoteCommercialTab } from "./detail/QuoteCommercialTab";

const STATUS_META: Record<string, { label: string; cls: string }> = {
  draft: { label: "Brouillon", cls: "border-slate-300 bg-slate-100 text-slate-700" },
  sent: { label: "Envoyé", cls: "border-primary/20 bg-primary/10 text-primary" },
  follow_up: { label: "Relance", cls: "border-warning/30 bg-warning/15 text-warning" },
  accepted: { label: "Accepté", cls: "border-success/30 bg-success/15 text-success" },
  rejected: { label: "Refusé", cls: "border-destructive/30 bg-destructive/10 text-destructive" },
};

const QUOTE_TYPE_META: Record<QuoteType, { label: string; cls: string } | undefined> = {
  initial: undefined,
  amendment: { label: "Avenant", cls: "border-warning/30 bg-warning/15 text-warning" },
  duplicate: { label: "Copie", cls: "border-border bg-muted text-muted-foreground" },
};

export function QuoteDetailPage({ id }: { id: string }) {
  const { profile } = useAuth();
  const cid = profile?.company_id;
  const qc = useQueryClient();
  const nav = useNavigate();
  const location = useLocation();

  const [convertOpen, setConvertOpen] = useState(false);
  const defaultDue = new Date();
  defaultDue.setDate(defaultDue.getDate() + 30);
  const [dueDate, setDueDate] = useState<Date>(defaultDue);
  const [converting, setConverting] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [creatingAmendment, setCreatingAmendment] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [archiveReason, setArchiveReason] = useState("");
  const [archiving, setArchiving] = useState(false);
  const [depositOpen, setDepositOpen] = useState(false);
  const [depositAmount, setDepositAmount] = useState(0);
  const [depositPaidAt, setDepositPaidAt] = useState(format(new Date(), "yyyy-MM-dd"));
  const [depositMethod, setDepositMethod] = useState("Espèces");
  const [depositNotes, setDepositNotes] = useState("");
  const [savingDeposit, setSavingDeposit] = useState(false);
  const [deliveryOpen, setDeliveryOpen] = useState(false);
  const [workDialogOpen, setWorkDialogOpen] = useState(false);
  const [workStatusDraft, setWorkStatusDraft] = useState<QuoteWorkStatus>("not_started");
  const [plannedInstallationDraft, setPlannedInstallationDraft] = useState("");
  const [savingWorkStatus, setSavingWorkStatus] = useState(false);
  const [completeOpen, setCompleteOpen] = useState(false);
  const [completingWork, setCompletingWork] = useState(false);
  const [markSentOpen, setMarkSentOpen] = useState(false);
  const [acceptOpen, setAcceptOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");

  const { data, error } = useQuery({
    queryKey: ["quote", id],
    enabled: !!cid,
    queryFn: () => fetchQuoteDetail(id, cid!),
  });

  const parentQuoteId = data?.q?.parent_quote_id as string | null | undefined;
  const { data: parentQuote } = useQuery<QuoteRef | null>({
    queryKey: ["quote-parent", parentQuoteId],
    enabled: !!parentQuoteId,
    queryFn: () => fetchParentQuote(parentQuoteId!),
  });

  const quoteType = (data?.q?.quote_type ?? "initial") as QuoteType;
  const isInitial = quoteType === "initial";
  const { data: childAmendments = [] } = useQuery<QuoteRef[]>({
    queryKey: ["quote-amendments", id],
    enabled: isInitial,
    queryFn: () => fetchChildAmendments(id),
  });

  const { data: deposits = [] } = useQuery<any[]>({
    queryKey: ["quote-deposits", id],
    enabled: !!cid,
    queryFn: () => fetchQuoteDeposits(id),
  });

  const { data: statusEvents = [] } = useQuery({
    queryKey: ["quote-status-events", id],
    enabled: !!cid,
    queryFn: () => fetchQuoteStatusEvents(id),
  });

  const quoteData = data?.q;
  const { data: deliveryNotes = [] } = useQuoteDeliveryNotes(
    id,
    !!cid && quoteData?.status === "accepted",
  );

  useEffect(() => {
    if (!quoteData) return;
    setWorkStatusDraft(normalizeWorkStatus(quoteData.work_status));
    setPlannedInstallationDraft(quoteData.planned_installation_date ?? "");
  }, [quoteData]);

  if (error)
    return <div className="p-4 text-sm text-destructive">Impossible de charger le devis.</div>;
  if (!data?.q) return <div className="p-4 text-muted-foreground">Chargement...</div>;

  const { q, lines, company, existingInvoice } = data;
  const status = q.status as QuoteStatus;
  const workStatus = normalizeWorkStatus(q.work_status);
  const hasPhone = Boolean(q.customers?.whatsapp || q.customers?.phone);
  const isArchived = Boolean(q.archived_at);
  const readyToSend = canSendQuote({
    quoteStatus: status,
    archivedAt: q.archived_at,
    customerId: q.customer_id,
    total: q.total,
    quoteLines: lines,
  });
  const activeDeposits = deposits.filter((payment) => !payment.voided_at);
  const depositPaid = activeDeposits.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  const depositRemaining = Math.max(0, Number(q.total || 0) - depositPaid);
  const deliveryProgress = calculateDeliveryProgress(deliveryNotes);
  const workflow = deriveQuoteWorkflow({
    quoteStatus: status,
    workStatus: q.work_status,
    plannedInstallationDate: q.planned_installation_date,
    quoteLines: lines,
    deposits,
    deliveryNotes,
    invoice: existingInvoice,
  });
  const lifecycleStages = deriveQuoteLifecycle({
    quoteStatus: status,
    workStatus: q.work_status,
    plannedInstallationDate: q.planned_installation_date,
    quoteLines: lines,
    deposits,
    deliveryNotes,
    invoice: existingInvoice,
  });
  const capabilities = getQuoteCapabilities({
    quoteStatus: status,
    workStatus,
    archivedAt: q.archived_at,
    hasInvoice: Boolean(existingInvoice),
    invoiceStatus: existingInvoice?.status,
    invoiceBalance: existingInvoice?.balance,
    hasPhone,
    readyToSend,
  });
  const recommendedQuoteAction = getRecommendedQuoteAction({
    quoteStatus: status,
    capabilities,
    operationalDescription: workflow.recommendedAction,
  });
  const typeMeta = QUOTE_TYPE_META[quoteType];

  const searchParams = new URLSearchParams(location.searchStr);
  const requestedTab = searchParams.get("tab");
  const entryPoint = searchParams.get("from");
  const defaultTab = resolveQuoteDetailTab({
    requestedTab,
    entryPoint,
    quoteStatus: status,
    hasInvoice: Boolean(existingInvoice),
  });

  const setTab = (tab: string) => {
    nav({
      to: "/quotes/$id",
      params: { id },
      search: { tab, from: entryPoint ?? "quotes" } as never,
      replace: true,
    });
  };

  const invalidateCase = () => {
    qc.invalidateQueries({ queryKey: ["quote", id] });
    qc.invalidateQueries({ queryKey: ["quotes"] });
    qc.invalidateQueries({ queryKey: ["quote-work-cases", cid] });
    qc.invalidateQueries({ queryKey: ["quote-status-events", id] });
    qc.invalidateQueries({ queryKey: ["active-work-count", cid] });
    qc.invalidateQueries({ queryKey: ["dashboard", cid] });
    qc.invalidateQueries({ queryKey: ["dashboard-actions", cid] });
  };

  const setStatus = async (newStatus: QuoteStatus, reason?: string) => {
    if (isArchived) return;
    setUpdatingStatus(true);
    try {
      await setQuoteStatus(id, newStatus, reason);
      toast.success(statusToast(newStatus));
      invalidateCase();
    } catch (error: any) {
      toast.error(error?.message ?? "Impossible de changer le statut");
    } finally {
      setUpdatingStatus(false);
    }
  };

  const sendWhatsApp = (markAsSent = false) => {
    if (!hasPhone || isArchived) return;
    const linesTxt = lines
      .map(
        (line: any) =>
          `- ${PRODUCT_TYPES[line.product_type] ?? line.product_type} - ${line.description ?? ""} (${line.quantity} ${UNITS[line.unit] ?? line.unit}) = ${formatTND(line.total)}`,
      )
      .join("\n");
    const msg =
      `*Devis ${q.quote_number}*\n${company?.name ?? ""}\n\n` +
      `Bonjour ${q.customers?.name},\n\n` +
      `Voici votre devis pour ${q.project_name || "votre projet"} :\n\n` +
      `${linesTxt}\n\n` +
      `*Total : ${formatTND(q.total)}*\n\nMerci pour votre confiance.`;
    const phone = (q.customers?.whatsapp || q.customers?.phone || "").replace(/\D/g, "");
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`, "_blank");
    if (markAsSent && capabilities.canSendQuote) setStatus("sent");
  };

  const sendReminderWhatsApp = () => {
    if (!hasPhone || !existingInvoice || isArchived) return;
    const msg =
      `Bonjour ${q.customers?.name},\n\n` +
      `Nous vous rappelons que la facture *${existingInvoice.invoice_number}* ` +
      `d'un montant de *${formatTND(existingInvoice.balance ?? 0)}* reste à payer.\n\n` +
      `Merci de régulariser votre situation.\n${company?.name ?? ""}`;
    const phone = (q.customers?.whatsapp || q.customers?.phone || "").replace(/\D/g, "");
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`, "_blank");
  };

  const convertToInvoice = async () => {
    if (isArchived) return;
    setConverting(true);
    try {
      const newInv = await createInvoiceFromQuote({
        quoteId: q.id,
        dueDate: format(dueDate, "yyyy-MM-dd"),
      });
      toast.success("Facture créée");
      setConvertOpen(false);
      qc.invalidateQueries({ queryKey: ["invoices"] });
      invalidateCase();
      nav({ to: "/invoices/$id", params: { id: newInv.id } });
    } catch (error: any) {
      toast.error(error?.message ?? "Impossible de créer la facture");
    } finally {
      setConverting(false);
    }
  };

  const handleCreateAmendment = async () => {
    if (!cid || isArchived) return;
    setCreatingAmendment(true);
    try {
      const newId = await createAmendmentQuote({
        originalQuoteId: id,
        companyId: cid,
        createdBy: profile?.id,
      });
      toast.success("Avenant créé");
      invalidateCase();
      qc.invalidateQueries({ queryKey: ["quote-amendments", id] });
      nav({ to: "/quotes/$id/edit", params: { id: newId } });
    } catch (error: any) {
      toast.error(error?.message ?? "Impossible de créer l'avenant");
    } finally {
      setCreatingAmendment(false);
    }
  };

  const handleDuplicate = async () => {
    if (!cid) return;
    setDuplicating(true);
    try {
      const newId = await duplicateQuote({
        originalQuoteId: id,
        companyId: cid,
        createdBy: profile?.id,
      });
      toast.success("Devis dupliqué");
      invalidateCase();
      nav({ to: "/quotes/$id/edit", params: { id: newId } });
    } catch (error: any) {
      toast.error(error?.message ?? "Impossible de dupliquer le devis");
    } finally {
      setDuplicating(false);
    }
  };

  const handleArchive = async () => {
    setArchiving(true);
    try {
      await archiveQuote(id, archiveReason);
      toast.success("Devis archivé");
      setArchiveOpen(false);
      setArchiveReason("");
      invalidateCase();
      qc.invalidateQueries({ queryKey: ["quote-edit", id] });
    } catch (error: any) {
      toast.error(error?.message ?? "Impossible d'archiver le devis");
    } finally {
      setArchiving(false);
    }
  };

  const handleRecordDeposit = async () => {
    if (!cid || depositAmount <= 0) return;
    setSavingDeposit(true);
    try {
      await recordQuoteDeposit({
        quoteId: id,
        amount: depositAmount,
        paid_at: depositPaidAt,
        method: depositMethod,
        notes: depositNotes,
      });
      toast.success("Acompte enregistré");
      setDepositOpen(false);
      setDepositAmount(0);
      setDepositNotes("");
      qc.invalidateQueries({ queryKey: ["quote-deposits", id] });
      invalidateCase();
    } catch (error: any) {
      toast.error(error?.message ?? "Impossible d'enregistrer l'acompte");
    } finally {
      setSavingDeposit(false);
    }
  };

  const handleVoidDeposit = async (paymentId: string) => {
    try {
      await voidPayment(paymentId, "Acompte annulé depuis le devis");
      toast.success("Acompte annulé");
      qc.invalidateQueries({ queryKey: ["quote-deposits", id] });
      invalidateCase();
    } catch (error: any) {
      toast.error(error?.message ?? "Impossible d'annuler l'acompte");
    }
  };

  const saveWorkStatus = async (statusToSave = workStatusDraft) => {
    if (!cid || isArchived) return;
    setSavingWorkStatus(true);
    try {
      await setQuoteWorkStatus({
        quoteId: id,
        workStatus: statusToSave,
        plannedInstallationDate: plannedInstallationDraft || q.planned_installation_date || null,
      });
      toast.success("Statut du travail mis à jour");
      setWorkDialogOpen(false);
      invalidateCase();
    } catch (error: any) {
      toast.error(error?.message ?? "Impossible de mettre à jour le travail");
    } finally {
      setSavingWorkStatus(false);
    }
  };

  const handleCompleteWork = async () => {
    if (!cid || isArchived) return;
    setCompletingWork(true);
    try {
      await setQuoteWorkStatus({
        quoteId: id,
        workStatus: "completed",
        plannedInstallationDate: q.planned_installation_date,
      });
      toast.success("Travail terminé");
      setCompleteOpen(false);
      invalidateCase();
    } catch (error: any) {
      toast.error(error?.message ?? "Impossible de terminer le travail");
    } finally {
      setCompletingWork(false);
    }
  };

  const confirmMarkSent = async () => {
    await setStatus("sent");
    setMarkSentOpen(false);
  };

  const confirmAccept = async () => {
    await setStatus("accepted");
    setAcceptOpen(false);
  };

  const confirmReject = async () => {
    await setStatus("rejected", rejectReason);
    setRejectOpen(false);
    setRejectReason("");
  };

  const openConvertDialog = () => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    setDueDate(d);
    setConvertOpen(true);
  };

  const primary = getPrimaryAction({
    status,
    workStatus,
    capabilities,
    existingInvoice,
    recommendedAction: recommendedQuoteAction.primary,
    onEdit: () => nav({ to: "/quotes/$id/edit", params: { id: q.id } }),
    onMarkSent: () => setMarkSentOpen(true),
    onAccept: () => setAcceptOpen(true),
    onReject: () => setRejectOpen(true),
    onDuplicate: handleDuplicate,
    onStartWork: () => saveWorkStatus("materials_purchase"),
    onReady: () => saveWorkStatus("ready"),
    onPlan: () => setWorkDialogOpen(true),
    onComplete: () => setCompleteOpen(true),
    onInvoice: openConvertDialog,
    onPayment: () =>
      existingInvoice && nav({ to: "/invoices/$id", params: { id: existingInvoice.id } }),
  });
  const secondary =
    getSecondaryAction({
      action: recommendedQuoteAction.secondary,
      onEdit: () => nav({ to: "/quotes/$id/edit", params: { id: q.id } }),
      onReject: () => setRejectOpen(true),
    }) ??
    (entryPoint === "work" && defaultTab !== "quote"
      ? { label: "Voir le devis", action: () => setTab("quote") }
      : null);

  return (
    <>
      <div className="screen-only mx-auto max-w-6xl space-y-4">
        <MockupQuoteCaseHeader
          backTo={entryPoint === "work" ? "/work" : "/quotes"}
          backLabel={entryPoint === "work" ? "Travaux" : "Devis"}
          title={q.project_name || q.quote_number}
          customerName={q.customers?.name ?? "Client non renseigné"}
          quoteNumber={q.quote_number}
          dateLabel={quoteDateLabel(status, q, statusEvents)}
          total={Number(q.total || 0)}
          status={status}
          workStatus={status === "accepted" ? workStatus : null}
          nextAction={recommendedQuoteAction.description}
          primary={primary}
          secondary={secondary}
          capabilities={capabilities}
          onEdit={() => nav({ to: "/quotes/$id/edit", params: { id: q.id } })}
          onDuplicate={handleDuplicate}
          onAmendment={handleCreateAmendment}
          onArchive={() => setArchiveOpen(true)}
          onPrint={() => window.print()}
          busy={duplicating || creatingAmendment || archiving || updatingStatus}
        />

        {(typeMeta || parentQuote || isArchived) && (
          <div className="no-print flex flex-wrap items-center gap-3 text-sm">
            {typeMeta && <Badge className={typeMeta.cls}>{typeMeta.label}</Badge>}
            {parentQuote && (
              <span className="text-muted-foreground">
                {quoteType === "amendment" ? "Avenant du devis " : "Copie du devis "}
                <Link
                  to="/quotes/$id"
                  params={{ id: parentQuote.id }}
                  search={{ tab: "quote" } as never}
                  className="font-medium text-primary hover:underline"
                >
                  {parentQuote.quote_number}
                </Link>
              </span>
            )}
            {isArchived && <Badge variant="secondary">Archivé</Badge>}
          </div>
        )}

        <QuoteLifecycleStrip stages={lifecycleStages} />

        <Tabs value={defaultTab} onValueChange={setTab} className="screen-only">
          <div className="overflow-hidden rounded-[14px]">
            <TabsList className="quote-workspace-tabs flex h-auto w-full justify-start overflow-x-auto rounded-none rounded-t-[14px] border border-b-0 bg-card p-0 text-muted-foreground">
              <TabsTrigger value="overview">Aperçu</TabsTrigger>
              <TabsTrigger value="quote">Devis</TabsTrigger>
              <TabsTrigger value="work">Suivi</TabsTrigger>
              <TabsTrigger value="finance">Finance</TabsTrigger>
            </TabsList>
            <div className="rounded-b-[14px] border bg-muted/35 p-3 sm:p-4">
              <TabsContent value="overview" className="m-0 space-y-4">
                <QuoteOverviewTab
                  q={q}
                  status={status}
                  workStatus={workStatus}
                  workflow={workflow}
                  depositPaid={depositPaid}
                  depositRemaining={depositRemaining}
                  existingInvoice={existingInvoice}
                  recentDelivery={deliveryNotes[0]}
                  nextAction={recommendedQuoteAction.description}
                  onTab={setTab}
                />
              </TabsContent>

              <TabsContent value="quote" className="m-0 space-y-4">
                <QuoteCommercialTab
                  q={q}
                  lines={lines}
                  status={status}
                  quoteType={quoteType}
                  capabilities={capabilities}
                  childAmendments={childAmendments}
                  onDuplicate={handleDuplicate}
                  onAmendment={handleCreateAmendment}
                  onArchive={() => setArchiveOpen(true)}
                  onPrint={() => window.print()}
                />
              </TabsContent>

              <TabsContent value="work" className="m-0 space-y-4">
                <QuoteWorkTab
                  status={status}
                  workStatus={workStatus}
                  plannedInstallationDate={q.planned_installation_date}
                  workflow={workflow}
                  deliveryProgress={deliveryProgress}
                  deliveryNotes={deliveryNotes}
                  capabilities={capabilities}
                  onOpenWorkDialog={() => setWorkDialogOpen(true)}
                  onOpenDelivery={() => setDeliveryOpen(true)}
                  onComplete={() => setCompleteOpen(true)}
                />
              </TabsContent>

              <TabsContent value="finance" className="m-0 space-y-4">
                <QuoteFinanceTab
                  q={q}
                  deposits={deposits}
                  depositPaid={depositPaid}
                  depositRemaining={depositRemaining}
                  existingInvoice={existingInvoice}
                  capabilities={capabilities}
                  onDeposit={() => setDepositOpen(true)}
                  onVoidDeposit={handleVoidDeposit}
                  onInvoice={openConvertDialog}
                  onReminder={sendReminderWhatsApp}
                />
              </TabsContent>
            </div>
          </div>
        </Tabs>

        <QuoteDialogs
          convertOpen={convertOpen}
          dueDate={dueDate}
          total={Number(q.total)}
          customerName={q.customers?.name}
          converting={converting}
          onConvertOpenChange={setConvertOpen}
          onDueDateChange={setDueDate}
          onConvert={convertToInvoice}
          deliveryOpen={deliveryOpen}
          companyId={cid}
          quoteId={id}
          defaultAddress={q.customers?.address}
          onDeliveryOpenChange={setDeliveryOpen}
          depositOpen={depositOpen}
          onDepositOpenChange={setDepositOpen}
          depositAmount={depositAmount}
          depositRemaining={depositRemaining}
          depositPaidAt={depositPaidAt}
          depositMethod={depositMethod}
          depositNotes={depositNotes}
          savingDeposit={savingDeposit}
          onDepositAmountChange={setDepositAmount}
          onDepositPaidAtChange={setDepositPaidAt}
          onDepositMethodChange={setDepositMethod}
          onDepositNotesChange={setDepositNotes}
          onRecordDeposit={handleRecordDeposit}
          workDialogOpen={workDialogOpen}
          onWorkDialogOpenChange={setWorkDialogOpen}
          workStatusDraft={workStatusDraft}
          plannedInstallationDraft={plannedInstallationDraft}
          savingWorkStatus={savingWorkStatus}
          onWorkStatusChange={setWorkStatusDraft}
          onPlannedInstallationChange={setPlannedInstallationDraft}
          onSaveWorkStatus={() => saveWorkStatus()}
          completeOpen={completeOpen}
          completingWork={completingWork}
          workflow={workflow}
          existingInvoice={existingInvoice}
          onCompleteOpenChange={setCompleteOpen}
          onComplete={handleCompleteWork}
          archiveOpen={archiveOpen}
          archiveReason={archiveReason}
          archiving={archiving}
          onArchiveOpenChange={setArchiveOpen}
          onArchiveReasonChange={setArchiveReason}
          onArchive={handleArchive}
          markSentOpen={markSentOpen}
          onMarkSentOpenChange={setMarkSentOpen}
          quoteNumber={q.quote_number}
          updatingStatus={updatingStatus}
          onConfirmMarkSent={confirmMarkSent}
          acceptOpen={acceptOpen}
          onAcceptOpenChange={setAcceptOpen}
          onConfirmAccept={confirmAccept}
          rejectOpen={rejectOpen}
          onRejectOpenChange={setRejectOpen}
          rejectReason={rejectReason}
          onRejectReasonChange={setRejectReason}
          onConfirmReject={confirmReject}
        />
      </div>
      <div className="print-only">
        <QuoteDocument quote={q} lines={lines} company={company} status={status} />
      </div>
    </>
  );
}

function QuoteCaseHeader({
  backTo,
  backLabel,
  title,
  customerName,
  quoteNumber,
  total,
  status,
  workStatus,
  primary,
  capabilities,
  onEdit,
  onDuplicate,
  onAmendment,
  onArchive,
  onPrint,
  busy,
}: {
  backTo: "/quotes" | "/work";
  backLabel: string;
  title: string;
  customerName: string;
  quoteNumber: string;
  total: number;
  status: QuoteStatus;
  workStatus: QuoteWorkStatus | null;
  primary: {
    label: string;
    icon: ComponentType<{ className?: string }>;
    action?: () => void;
    disabled?: boolean;
  } | null;
  capabilities: ReturnType<typeof getQuoteCapabilities>;
  onEdit: () => void;
  onDuplicate: () => void;
  onAmendment: () => void;
  onArchive: () => void;
  onPrint: () => void;
  busy: boolean;
}) {
  const PrimaryIcon = primary?.icon;
  return (
    <Card className="no-print overflow-hidden">
      <CardContent className="space-y-4 p-5">
        <Link
          to={backTo}
          className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="mr-1 size-4" />
          {backLabel}
        </Link>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl font-black tracking-tight">{title}</h1>
              <Badge className={STATUS_META[status]?.cls}>
                {STATUS_META[status]?.label ?? status}
              </Badge>
              {workStatus && (
                <Badge variant="secondary">{QUOTE_WORK_STATUS_LABELS[workStatus]}</Badge>
              )}
            </div>
            <div className="flex flex-wrap gap-2 text-sm text-muted-foreground">
              <span>{customerName}</span>
              <span>-</span>
              <span>{quoteNumber}</span>
              <span>-</span>
              <strong className="text-foreground">{formatTND(total)}</strong>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 lg:justify-end">
            {primary && PrimaryIcon && (
              <Button onClick={primary.action} disabled={primary.disabled || busy}>
                <PrimaryIcon className="mr-2 size-4" />
                {primary.label}
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="Plus d'actions">
                  <MoreHorizontal className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem disabled={!capabilities.canEditQuote} onClick={onEdit}>
                  <Edit className="mr-2 size-4" />
                  Modifier
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={!capabilities.canDuplicateQuote || busy}
                  onClick={onDuplicate}
                >
                  <Copy className="mr-2 size-4" />
                  Dupliquer
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={!capabilities.canCreateAmendment || busy}
                  onClick={onAmendment}
                >
                  <GitBranch className="mr-2 size-4" />
                  Avenant
                </DropdownMenuItem>
                <DropdownMenuItem onClick={onPrint}>
                  <Printer className="mr-2 size-4" />
                  Imprimer / PDF
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={!capabilities.canArchiveQuote || busy}
                  onClick={onArchive}
                >
                  <Archive className="mr-2 size-4" />
                  Archiver
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function QuoteOverviewTab({
  q,
  status,
  workStatus,
  workflow,
  depositPaid,
  depositRemaining,
  existingInvoice,
  recentDelivery,
  nextAction,
  onTab,
}: any) {
  return (
    <>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <SummaryCard label="Client" value={q.customers?.name ?? "-"} tab="quote" onTab={onTab} />
        <SummaryCard
          label="Statut commercial"
          value={STATUS_META[status]?.label ?? status}
          tab="quote"
          onTab={onTab}
        />
        <SummaryCard
          label="Statut travaux"
          value={
            status === "accepted"
              ? QUOTE_WORK_STATUS_LABELS[normalizeWorkStatus(workStatus)]
              : status === "rejected"
                ? "Non applicable"
                : "Non démarré - devis non accepté"
          }
          tab="work"
          onTab={onTab}
        />
        <SummaryCard
          label="Pose prévue"
          value={q.planned_installation_date ?? "-"}
          tab="work"
          onTab={onTab}
        />
        <SummaryCard label="Total devis" value={formatTND(q.total)} tab="finance" onTab={onTab} />
        <SummaryCard
          label="Acompte reçu"
          value={formatTND(depositPaid)}
          tab="finance"
          onTab={onTab}
        />
        <SummaryCard
          label="Reste devis"
          value={formatTND(depositRemaining)}
          tab="finance"
          onTab={onTab}
        />
        <SummaryCard
          label="Livraison"
          value={`${workflow.confirmedDeliveredQuantity.toLocaleString("fr-FR")} / ${workflow.orderedQuantity.toLocaleString("fr-FR")}`}
          tab="work"
          onTab={onTab}
        />
        <SummaryCard
          label="Facture"
          value={existingInvoice?.invoice_number ?? "Non créée"}
          tab="finance"
          onTab={onTab}
        />
        <SummaryCard
          label="Paiement"
          value={paymentLabel(workflow.paymentStatus)}
          tab="finance"
          onTab={onTab}
        />
        <SummaryCard label="Action recommandée" value={nextAction} tab="work" onTab={onTab} />
      </div>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Activité récente</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-muted-foreground">
          <TimelineItem
            title="Dernière mise à jour"
            detail={new Date(q.updated_at).toLocaleDateString("fr-FR")}
          />
          {recentDelivery && (
            <TimelineItem
              title={`Bon ${recentDelivery.delivery_number}`}
              detail={`${recentDelivery.status} - ${new Date(recentDelivery.delivery_date).toLocaleDateString("fr-FR")}`}
            />
          )}
          {existingInvoice && (
            <TimelineItem title="Facture liée" detail={existingInvoice.invoice_number} />
          )}
        </CardContent>
      </Card>
    </>
  );
}

function QuoteDocumentTab({
  q,
  lines,
  company,
  status,
  capabilities,
  childAmendments,
  onEdit,
  onDuplicate,
  onAmendment,
  onArchive,
  onPrint,
}: any) {
  return (
    <>
      {status === "accepted" && (
        <Card className="border-warning/30 bg-warning/10">
          <CardContent className="p-4 text-sm text-warning">
            Version acceptée verrouillée. Les changements commerciaux doivent passer par un avenant.
          </CardContent>
        </Card>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" disabled={!capabilities.canEditQuote} onClick={onEdit}>
          <Edit className="mr-2 size-4" />
          Modifier
        </Button>
        <Button variant="outline" size="sm" onClick={onDuplicate}>
          <Copy className="mr-2 size-4" />
          Dupliquer
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={!capabilities.canCreateAmendment}
          onClick={onAmendment}
        >
          <GitBranch className="mr-2 size-4" />
          Avenant
        </Button>
        <Button variant="outline" size="sm" onClick={onPrint}>
          <Printer className="mr-2 size-4" />
          PDF
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={!capabilities.canArchiveQuote}
          onClick={onArchive}
        >
          <Archive className="mr-2 size-4" />
          Archiver
        </Button>
      </div>
      <QuoteDocument quote={q} lines={lines} company={company} status={status} />
      {childAmendments.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <GitBranch className="size-4 text-warning" />
              Avenants ({childAmendments.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="divide-y p-0">
            {childAmendments.map((child: QuoteRef) => (
              <Link
                key={child.id}
                to="/quotes/$id"
                params={{ id: child.id }}
                search={{ tab: "quote" } as never}
                className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-muted/30"
              >
                <FileText className="size-4 text-warning" />
                <span className="flex-1">{child.quote_number}</span>
                <strong>{formatTND(child.total)}</strong>
              </Link>
            ))}
          </CardContent>
        </Card>
      )}
    </>
  );
}

function QuoteWorkTab({
  status,
  workStatus,
  plannedInstallationDate,
  workflow,
  deliveryProgress,
  deliveryNotes,
  capabilities,
  onOpenWorkDialog,
  onOpenDelivery,
  onComplete,
}: any) {
  if (status !== "accepted") {
    return (
      <Card>
        <CardContent className="p-4 text-sm text-muted-foreground">
          Le suivi travaux s'active après acceptation du devis.
        </CardContent>
      </Card>
    );
  }

  const deliveryPercent =
    workflow.orderedQuantity > 0
      ? Math.min(100, (workflow.confirmedDeliveredQuantity / workflow.orderedQuantity) * 100)
      : 0;

  return (
    <>
      <div className="grid gap-3 lg:grid-cols-3">
        <RecommendedActionCard action={workflow.recommendedAction} />
        <WorkStatusCard status={workStatus} plannedInstallationDate={plannedInstallationDate} />
        <DeliveryProgressCard workflow={workflow} deliveryPercent={deliveryPercent} />
      </div>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 pb-2">
          <CardTitle className="text-sm">Actions opérationnelles</CardTitle>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={!capabilities.canChangeWorkStatus}
              onClick={onOpenWorkDialog}
            >
              <Hammer className="mr-2 size-4" />
              Changer statut
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!capabilities.canCreateDeliveryNote}
              onClick={onOpenDelivery}
            >
              <Truck className="mr-2 size-4" />
              Bon livraison / pose
            </Button>
            <Button size="sm" disabled={!capabilities.canCompleteWork} onClick={onComplete}>
              <CheckCircle2 className="mr-2 size-4" />
              Terminer
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <Progress value={deliveryPercent} className="h-2 [&>div]:bg-success" />
          <div className="text-sm text-muted-foreground">
            Livré confirmé : {deliveryProgress.delivered.toLocaleString("fr-FR")} /{" "}
            {workflow.orderedQuantity.toLocaleString("fr-FR")}
          </div>
          {deliveryNotes.length === 0 ? (
            <div className="rounded-md border bg-muted/30 p-3 text-sm text-muted-foreground">
              Aucun bon de livraison / pose.
            </div>
          ) : (
            <div className="divide-y rounded-md border">
              {deliveryNotes.map((note: any) => {
                const progress = calculateDeliveryProgress([note]);
                return (
                  <Link
                    key={note.id}
                    to="/delivery-notes/$id"
                    params={{ id: note.id }}
                    className="flex items-center gap-3 p-3 text-sm hover:bg-muted/30"
                  >
                    <Truck className="size-4 text-primary" />
                    <div className="flex-1">
                      <div className="font-semibold">{note.delivery_number}</div>
                      <div className="text-xs text-muted-foreground">
                        {new Date(note.delivery_date).toLocaleDateString("fr-FR")} -{" "}
                        {progress.delivered.toLocaleString("fr-FR")} livré
                      </div>
                    </div>
                    <Badge variant="secondary">{note.status}</Badge>
                  </Link>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}

function QuoteFinanceTab({
  q,
  deposits,
  depositPaid,
  depositRemaining,
  existingInvoice,
  capabilities,
  onDeposit,
  onVoidDeposit,
  onInvoice,
  onReminder,
}: any) {
  return (
    <>
      <div className="grid gap-3 md:grid-cols-3">
        <FinancialSummaryCard label="Total devis" value={formatTND(q.total)} />
        <FinancialSummaryCard label="Acomptes" value={formatTND(depositPaid)} tone="success" />
        <FinancialSummaryCard
          label={existingInvoice ? "Solde facture" : "Reste devis"}
          value={formatTND(existingInvoice?.balance ?? depositRemaining)}
          tone={Number(existingInvoice?.balance ?? depositRemaining) > 0 ? "warning" : "success"}
        />
      </div>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 pb-2">
          <CardTitle className="text-sm">Acomptes</CardTitle>
          <Button
            size="sm"
            variant="outline"
            disabled={!capabilities.canRecordDeposit}
            onClick={onDeposit}
          >
            Enregistrer un acompte
          </Button>
        </CardHeader>
        <CardContent>
          {deposits.length === 0 ? (
            <div className="text-sm text-muted-foreground">Aucun acompte enregistré.</div>
          ) : (
            <div className="divide-y rounded-md border">
              {deposits.map((payment: any) => (
                <div key={payment.id} className="flex items-center gap-3 p-3 text-sm">
                  <div className="flex-1">
                    <div className={payment.voided_at ? "text-muted-foreground line-through" : ""}>
                      {formatTND(payment.amount)} - {payment.method ?? "-"} -{" "}
                      {new Date(payment.paid_at).toLocaleDateString("fr-FR")}
                    </div>
                    {payment.notes && (
                      <div className="text-xs text-muted-foreground">{payment.notes}</div>
                    )}
                  </div>
                  {!payment.voided_at && (
                    <Button size="sm" variant="outline" onClick={() => onVoidDeposit(payment.id)}>
                      Annuler
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Facture et encaissement</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          {existingInvoice ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3">
              <div>
                <div className="font-semibold">{existingInvoice.invoice_number}</div>
                <div className="text-muted-foreground">
                  Reste à encaisser : {formatTND(existingInvoice.balance ?? 0)}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {capabilities.canRecordPayment && (
                  <Button size="sm" variant="outline" onClick={onReminder}>
                    Relancer
                  </Button>
                )}
                <Link to="/invoices/$id" params={{ id: existingInvoice.id }}>
                  <Button size="sm">Ouvrir la facture</Button>
                </Link>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3">
              <span className="text-muted-foreground">Aucune facture créée.</span>
              <Button size="sm" disabled={!capabilities.canCreateInvoice} onClick={onInvoice}>
                <FileCheck className="mr-2 size-4" />
                Créer la facture
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}

function QuoteDialogs(props: any) {
  return (
    <>
      <ConvertToInvoiceDialog
        open={props.convertOpen}
        dueDate={props.dueDate}
        total={props.total}
        customerName={props.customerName}
        converting={props.converting}
        onOpenChange={props.onConvertOpenChange}
        onDueDateChange={props.onDueDateChange}
        onConvert={props.onConvert}
      />
      <CreateDeliveryNoteDialog
        source={{ type: "quote", id: props.quoteId }}
        companyId={props.companyId}
        open={props.deliveryOpen}
        onOpenChange={props.onDeliveryOpenChange}
        defaultAddress={props.defaultAddress}
      />
      <AlertDialog open={props.markSentOpen} onOpenChange={props.onMarkSentOpenChange}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Marquer ce devis comme envoyé ?</AlertDialogTitle>
            <AlertDialogDescription>
              Le devis {props.quoteNumber} sera considéré comme envoyé au client. Vous pourrez
              ensuite enregistrer sa décision.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={props.updatingStatus}>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={props.onConfirmMarkSent} disabled={props.updatingStatus}>
              Marquer comme envoyé
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={props.acceptOpen} onOpenChange={props.onAcceptOpenChange}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Marquer ce devis comme accepté ?</AlertDialogTitle>
            <AlertDialogDescription>
              Le travail pourra ensuite être suivi dans la section Travaux. Le devis accepté sera
              verrouillé et les modifications commerciales devront passer par un avenant.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={props.updatingStatus}>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={props.onConfirmAccept} disabled={props.updatingStatus}>
              Accepter le devis
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={props.rejectOpen} onOpenChange={props.onRejectOpenChange}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Marquer ce devis comme refusé ?</AlertDialogTitle>
            <AlertDialogDescription>
              Le devis sera clôturé commercialement et ne sera pas ajouté aux travaux actifs.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <FormField label="Motif du refus">
            <Textarea
              value={props.rejectReason}
              onChange={(event) => props.onRejectReasonChange(event.target.value)}
              placeholder="Optionnel"
            />
          </FormField>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={props.updatingStatus}>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={props.onConfirmReject} disabled={props.updatingStatus}>
              Confirmer le refus
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog open={props.depositOpen} onOpenChange={props.onDepositOpenChange}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Enregistrer acompte</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3">
            <FormField label="Montant">
              <Input
                type="number"
                min={0}
                max={props.depositRemaining}
                step="0.001"
                value={props.depositAmount}
                onChange={(event) => props.onDepositAmountChange(Number(event.target.value))}
              />
            </FormField>
            <FormField label="Date">
              <Input
                type="date"
                value={props.depositPaidAt}
                onChange={(event) => props.onDepositPaidAtChange(event.target.value)}
              />
            </FormField>
            <FormField label="Méthode">
              <Input
                value={props.depositMethod}
                onChange={(event) => props.onDepositMethodChange(event.target.value)}
              />
            </FormField>
            <FormField label="Notes">
              <Textarea
                value={props.depositNotes}
                onChange={(event) => props.onDepositNotesChange(event.target.value)}
              />
            </FormField>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => props.onDepositOpenChange(false)}
              disabled={props.savingDeposit}
            >
              Annuler
            </Button>
            <Button
              onClick={props.onRecordDeposit}
              disabled={
                props.savingDeposit ||
                props.depositAmount <= 0 ||
                props.depositAmount > props.depositRemaining
              }
            >
              Enregistrer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={props.workDialogOpen} onOpenChange={props.onWorkDialogOpenChange}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Mettre à jour le suivi</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Avancement">
              <Select value={props.workStatusDraft} onValueChange={props.onWorkStatusChange}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {QUOTE_WORK_STATUSES.map((value) => (
                    <SelectItem key={value} value={value}>
                      {QUOTE_WORK_STATUS_LABELS[value]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField label="Date de pose prévue">
              <Input
                type="date"
                value={props.plannedInstallationDraft}
                onChange={(event) => props.onPlannedInstallationChange(event.target.value)}
              />
            </FormField>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => props.onWorkDialogOpenChange(false)}
              disabled={props.savingWorkStatus}
            >
              Annuler
            </Button>
            <Button onClick={props.onSaveWorkStatus} disabled={props.savingWorkStatus}>
              Enregistrer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <AlertDialog open={props.completeOpen} onOpenChange={props.onCompleteOpenChange}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Terminer le travail</AlertDialogTitle>
            <AlertDialogDescription>
              Cette action termine le suivi opérationnel. Elle ne marque pas la facture comme payée.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2 rounded-md border p-3 text-sm">
            <InfoRow
              label="Livré / commande"
              value={`${props.workflow.confirmedDeliveredQuantity.toLocaleString("fr-FR")} / ${props.workflow.orderedQuantity.toLocaleString("fr-FR")}`}
            />
            <InfoRow label="Facture" value={props.existingInvoice?.invoice_number ?? "Non créée"} />
            <InfoRow label="Solde facture" value={formatTND(props.existingInvoice?.balance ?? 0)} />
          </div>
          {props.workflow.remainingQuantity > 0 && (
            <div className="rounded-md bg-warning/10 p-3 text-sm text-warning">
              Attention : toute la quantité commandée n'est pas confirmée comme livrée.
            </div>
          )}
          {props.existingInvoice && Number(props.existingInvoice.balance || 0) > 0 && (
            <div className="rounded-md bg-muted p-3 text-sm text-muted-foreground">
              Le travail sera terminé, mais le solde restera visible dans Factures et Relances.
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={props.completingWork}>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={props.onComplete} disabled={props.completingWork}>
              Confirmer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={props.archiveOpen} onOpenChange={props.onArchiveOpenChange}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Archiver le devis</AlertDialogTitle>
            <AlertDialogDescription>
              Le devis sera conservé avec son numéro et masqué des listes courantes.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Textarea
            value={props.archiveReason}
            onChange={(event) => props.onArchiveReasonChange(event.target.value)}
            placeholder="Motif optionnel"
          />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={props.archiving}>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={props.onArchive} disabled={props.archiving}>
              Archiver
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function SummaryCard({
  label,
  value,
  tab,
  onTab,
}: {
  label: string;
  value: string;
  tab: QuoteDetailTab;
  onTab: (tab: string) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onTab(tab)}
      className="rounded-[12px] border bg-card p-3 text-left transition-colors hover:bg-muted/30"
    >
      <div className="text-[11px] font-extrabold uppercase text-muted-foreground">{label}</div>
      <div className="mt-1 truncate text-sm font-black">{value}</div>
    </button>
  );
}

function RecommendedActionCard({ action }: { action: string }) {
  return (
    <Card className="border-accent/30 bg-accent/10">
      <CardContent className="flex items-center gap-3 p-4">
        <div className="grid size-10 place-items-center rounded-[10px] bg-accent text-accent-foreground">
          <Hammer className="size-5" />
        </div>
        <div>
          <div className="text-xs font-extrabold uppercase text-muted-foreground">
            Action recommandée
          </div>
          <div className="font-black">{action}</div>
        </div>
      </CardContent>
    </Card>
  );
}

function WorkStatusCard({
  status,
  plannedInstallationDate,
}: {
  status: QuoteWorkStatus;
  plannedInstallationDate?: string | null;
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="text-xs font-extrabold uppercase text-muted-foreground">Statut travaux</div>
        <div className="mt-1 font-black">{QUOTE_WORK_STATUS_LABELS[status]}</div>
        <div className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
          <CalendarDays className="size-3.5" />
          {plannedInstallationDate ? `Pose ${plannedInstallationDate}` : "Aucune pose planifiée"}
        </div>
      </CardContent>
    </Card>
  );
}

function DeliveryProgressCard({
  workflow,
  deliveryPercent,
}: {
  workflow: any;
  deliveryPercent: number;
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="text-xs font-extrabold uppercase text-muted-foreground">
          Livraison / pose
        </div>
        <div className="mt-1 font-black">
          {workflow.confirmedDeliveredQuantity.toLocaleString("fr-FR")} /{" "}
          {workflow.orderedQuantity.toLocaleString("fr-FR")}
        </div>
        <Progress value={deliveryPercent} className="mt-3 h-2 [&>div]:bg-success" />
      </CardContent>
    </Card>
  );
}

function FinancialSummaryCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "success" | "warning";
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="text-xs font-extrabold uppercase text-muted-foreground">{label}</div>
        <div
          className={`mt-1 text-xl font-black ${tone === "success" ? "text-success" : tone === "warning" ? "text-warning" : ""}`}
        >
          {value}
        </div>
      </CardContent>
    </Card>
  );
}

function TimelineItem({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="grid grid-cols-[18px_1fr] gap-2">
      <span className="mt-1 size-2 rounded-full bg-accent" />
      <div>
        <div className="font-semibold text-foreground">{title}</div>
        <div className="text-xs">{detail}</div>
      </div>
    </div>
  );
}

function FormField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {children}
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function getPrimaryAction({
  status,
  workStatus,
  capabilities,
  existingInvoice,
  recommendedAction,
  onEdit,
  onMarkSent,
  onAccept,
  onReject,
  onDuplicate,
  onStartWork,
  onReady,
  onPlan,
  onComplete,
  onInvoice,
  onPayment,
}: {
  status: QuoteStatus;
  workStatus: QuoteWorkStatus;
  capabilities: ReturnType<typeof getQuoteCapabilities>;
  existingInvoice: any;
  recommendedAction: QuoteCommercialAction;
  onEdit: () => void;
  onMarkSent: () => void;
  onAccept: () => void;
  onReject: () => void;
  onDuplicate: () => void;
  onStartWork: () => void;
  onReady: () => void;
  onPlan: () => void;
  onComplete: () => void;
  onInvoice: () => void;
  onPayment: () => void;
}) {
  if (recommendedAction === "mark_sent" && capabilities.canSendQuote) {
    return { label: "Marquer comme envoyé", icon: Send, action: onMarkSent };
  }
  if (recommendedAction === "accept" && capabilities.canAcceptQuote) {
    return { label: "Accepter", icon: CheckCircle2, action: onAccept };
  }
  if (recommendedAction === "reject" && capabilities.canRejectQuote) {
    return { label: "Refuser", icon: FileText, action: onReject };
  }
  if (recommendedAction === "duplicate" && capabilities.canDuplicateQuote) {
    return { label: "Dupliquer le devis", icon: Copy, action: onDuplicate };
  }
  if (status === "draft" && capabilities.canEditQuote) {
    return { label: "Continuer le devis", icon: Edit, action: onEdit };
  }
  if (status === "accepted") {
    if (workStatus === "not_started" && capabilities.canStartWork) {
      return { label: "Démarrer le travail", icon: Hammer, action: onStartWork };
    }
    if (workStatus === "in_production" && capabilities.canChangeWorkStatus) {
      return { label: "Marquer comme prêt", icon: CheckCircle2, action: onReady };
    }
    if (workStatus === "ready" && capabilities.canChangeWorkStatus) {
      return { label: "Planifier la pose", icon: CalendarDays, action: onPlan };
    }
    if (workStatus === "installation_scheduled" && capabilities.canCompleteWork) {
      return { label: "Terminer le travail", icon: CheckCircle2, action: onComplete };
    }
    if (workStatus === "completed" && capabilities.canRecordPayment) {
      return { label: "Encaisser", icon: WalletCards, action: onPayment };
    }
    if (!existingInvoice && capabilities.canCreateInvoice) {
      return { label: "Créer la facture", icon: FileCheck, action: onInvoice };
    }
  }
  return null;
}

function getSecondaryAction({
  action,
  onEdit,
  onReject,
}: {
  action?: QuoteCommercialAction;
  onEdit: () => void;
  onReject: () => void;
}) {
  if (action === "edit") return { label: "Modifier le devis", action: onEdit };
  if (action === "reject")
    return { label: "Refuser", action: onReject, tone: "destructive" as const };
  return null;
}

function quoteDateLabel(status: QuoteStatus, quote: any, statusEvents: any[]) {
  const label =
    status === "sent" || status === "follow_up"
      ? "Envoyé"
      : status === "accepted"
        ? "Accepté"
        : status === "rejected"
          ? "Refusé"
          : "Créé";
  const event = statusEvents.find((item) => {
    if (status === "sent" || status === "follow_up") {
      return (
        item.event_type === "quote_sent" ||
        (item.event_type === "status_changed" && item.metadata?.status === "sent")
      );
    }
    if (status === "accepted") {
      return (
        item.event_type === "quote_accepted" ||
        (item.event_type === "status_changed" && item.metadata?.status === "accepted")
      );
    }
    if (status === "rejected") {
      return (
        item.event_type === "quote_rejected" ||
        (item.event_type === "status_changed" && item.metadata?.status === "rejected")
      );
    }
    return false;
  });
  const value = event?.created_at || (status === "draft" ? quote.created_at : quote.updated_at);
  return `${label} le ${new Date(value).toLocaleDateString("fr-FR")}`;
}

function statusToast(status: QuoteStatus) {
  if (status === "sent") return "Devis marqué comme envoyé.";
  if (status === "accepted")
    return "Devis accepté. Le suivi des travaux est maintenant disponible.";
  if (status === "rejected") return "Devis marqué comme refusé.";
  return "Statut mis à jour";
}

function paymentLabel(status: string) {
  if (status === "paid") return "Payé";
  if (status === "partial") return "Partiellement payé";
  if (status === "unpaid") return "Non payé";
  return "Non facturé";
}
