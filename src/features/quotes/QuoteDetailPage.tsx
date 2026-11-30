import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import {
  cloneElement,
  isValidElement,
  useEffect,
  useId,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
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
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { CreateDeliveryNoteDialog } from "@/features/delivery-notes/CreateDeliveryNoteDialog";
import { calculateDeliveryProgress } from "@/features/delivery-notes/delivery-notes.api";
import { useQuoteDeliveryNotes } from "@/features/delivery-notes/delivery-notes.hooks";
import { fetchQuoteDeposits } from "@/features/payments/payments.api";
import { ConvertToInvoiceDialog } from "./ConvertToInvoiceDialog";
import { QuoteDocument } from "./QuoteDocument";
import { QuoteLifecycleStepper } from "./QuoteLifecycleStepper";
import {
  archiveQuote,
  createAmendment,
  fetchFulfilment,
  recordFulfilment,
  withdrawAmendment,
  type FulfilmentKind,
  createInvoiceFromQuote,
  duplicateQuote,
  fetchChildAmendments,
  fetchParentQuote,
  fetchQuoteDetail,
  fetchQuoteStatusEvents,
  setQuoteWorkStatus,
} from "./quotes.api";
import type { QuoteStatus } from "./quote-status";
import type { AcceptanceMethod, CommunicationMethod, QuoteRef, QuoteType } from "./quote.types";
import {
  offerQuoteRevision,
  recordQuoteAcceptance,
  recordQuoteRejection,
  startQuoteRevision,
  uploadAcceptanceEvidence,
} from "./quote-revisions.api";
import { RevisionBanner, RevisionHistory } from "./detail/QuoteRevisionHistory";
import { AmendmentReview } from "./detail/AmendmentReview";
import { MoneyCard } from "@/components/ui/money-card";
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
import { QuoteCaseHeader } from "./detail/QuoteCaseHeader";
import { StateChip } from "@/components/ui/state-chip";
import { ChoiceChips } from "@/components/ui/choice-chips";
import { PaymentDialog } from "@/features/payments/PaymentDialog";
import { PaymentRows } from "@/features/payments/PaymentHistory";
import { summarizeMoney } from "@/features/payments/payment-states";
import { usePageHeader } from "@/shared/components";
import {
  FULFILMENT_STATE,
  QUOTE_STATE,
  QUOTE_TYPE_STATE,
  stateToken,
} from "@/shared/lib/state-tokens";
import { nextStep, type NextActionId } from "@/shared/lib/next-action";
import { QuoteLifecycleStrip } from "./detail/QuoteLifecycleStrip";
import { QuoteDetailTabs } from "./detail/QuoteDetailTabs";
import { QuoteCommercialTab } from "./detail/QuoteCommercialTab";

export function QuoteDetailPage({ id }: { id: string }) {
  const { profile, role } = useAuth();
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
  const [deliveryOpen, setDeliveryOpen] = useState(false);
  const [workDialogOpen, setWorkDialogOpen] = useState(false);
  const [workStatusDraft, setWorkStatusDraft] = useState<QuoteWorkStatus>("not_started");
  const [plannedInstallationDraft, setPlannedInstallationDraft] = useState("");
  const [savingWorkStatus, setSavingWorkStatus] = useState(false);
  const [completeOpen, setCompleteOpen] = useState(false);
  const [amendConfirmOpen, setAmendConfirmOpen] = useState(false);
  const [fulfilKind, setFulfilKind] = useState<FulfilmentKind>("installation");
  const [fulfilDate, setFulfilDate] = useState("");
  const [fulfilNotes, setFulfilNotes] = useState("");
  const [completingWork, setCompletingWork] = useState(false);
  const [markSentOpen, setMarkSentOpen] = useState(false);
  const [acceptOpen, setAcceptOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [sentMethod, setSentMethod] = useState<CommunicationMethod>("whatsapp");
  const [sentOn, setSentOn] = useState("");
  const [acceptMethod, setAcceptMethod] = useState<AcceptanceMethod>("signed_paper");
  const [acceptPerson, setAcceptPerson] = useState("");
  const [acceptDate, setAcceptDate] = useState("");
  const [needsReconfirm, setNeedsReconfirm] = useState(false);
  const [acceptFile, setAcceptFile] = useState<File | null>(null);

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
  const { data: fulfilment } = useQuery({
    queryKey: ["quote-fulfilment", id],
    enabled: !!cid && isInitial,
    queryFn: () => fetchFulfilment(id),
  });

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

  const headerQuote = data?.q;
  const fromWork = new URLSearchParams(location.searchStr).get("from") === "work";
  usePageHeader({
    title: headerQuote ? headerQuote.project_name || headerQuote.quote_number : "Devis",
    meta: headerQuote
      ? [headerQuote.quote_number, headerQuote.customers?.name].filter(Boolean).join(" · ")
      : undefined,
    back: { to: "/quotes", label: "Devis", search: fromWork ? { filter: "accepted" } : undefined },
  });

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
  // Only collected money counts as paid; pending cheques and traites still cap new entries.
  const contractAmount = Number(q.current_contract_amount ?? q.total ?? 0);
  const money = summarizeMoney({ contract: contractAmount, payments: deposits });
  const openAmendment = (childAmendments as QuoteRef[]).find(
    (a) => a.status === "draft" || a.status === "sent",
  );
  const depositPaid = money.collected;
  const depositPending = money.pending;
  const depositRemaining = money.uncovered;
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
    role,
  });
  // Phase 4 gates mirrored from the RPCs: one fulfilment, one open amendment, none after the final invoice.
  const finalIssued = existingInvoice?.issue_state === "issued";
  if (fulfilment) capabilities.canCompleteWork = false;
  if (openAmendment || finalIssued || quoteType === "amendment")
    capabilities.canCreateAmendment = false;
  if (openAmendment) capabilities.canCreateInvoice = false;
  if (quoteType === "amendment") {
    capabilities.canCreateInvoice = false;
    capabilities.canRecordDeposit = false;
    capabilities.canCompleteWork = false;
  }
  const recommendedQuoteAction = getRecommendedQuoteAction({
    quoteStatus: status,
    capabilities,
    operationalDescription: workflow.recommendedAction,
  });
  const typeState =
    quoteType === "amendment" || quoteType === "duplicate" ? QUOTE_TYPE_STATE[quoteType] : null;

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
    qc.invalidateQueries({ queryKey: ["quote-revisions", id] });
    qc.invalidateQueries({ queryKey: ["active-work-count", cid] });
    qc.invalidateQueries({ queryKey: ["dashboard", cid] });
    qc.invalidateQueries({ queryKey: ["dashboard-actions", cid] });
  };

  // Commercial status moves only through the revision RPCs (Phase 3): offer, accept, reject.
  const runStatusChange = async (newStatus: QuoteStatus, call: () => Promise<unknown>) => {
    if (isArchived) return false;
    setUpdatingStatus(true);
    try {
      await call();
      toast.success(statusToast(newStatus));
      invalidateCase();
      return true;
    } catch (error: any) {
      if (error?.code === "quote_expired_requires_reconfirmation") setNeedsReconfirm(true);
      toast.error(error?.message ?? "Impossible de changer le statut");
      return false;
    } finally {
      setUpdatingStatus(false);
    }
  };

  const editQuote = async () => {
    if (status === "draft") return nav({ to: "/quotes/$id/edit", params: { id: q.id } });
    try {
      await startQuoteRevision(q.id);
      invalidateCase();
      nav({ to: "/quotes/$id/edit", params: { id: q.id } });
    } catch (error: any) {
      toast.error(error?.message ?? "Impossible de créer une nouvelle version");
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
    // Opening WhatsApp is not proof of sending: ask explicitly (FR-026).
    if (markAsSent && capabilities.canSendQuote) {
      setSentMethod("whatsapp");
      setMarkSentOpen(true);
    }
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
      const newId = await createAmendment(id);
      setAmendConfirmOpen(false);
      toast.success("Avenant créé : modifiez-le puis envoyez-le au client");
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

  const refreshDeposits = () => {
    qc.invalidateQueries({ queryKey: ["quote-deposits", id] });
    invalidateCase();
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

  const handleWithdrawAmendment = async (amendmentId: string) => {
    try {
      await withdrawAmendment(amendmentId, "Retiré depuis le devis");
      toast.success("Avenant retiré");
      invalidateCase();
      qc.invalidateQueries({ queryKey: ["quote-amendments", id] });
    } catch (error: any) {
      toast.error(error?.message ?? "Impossible de retirer l'avenant");
    }
  };

  const handleCompleteWork = async () => {
    if (!cid || isArchived) return;
    setCompletingWork(true);
    try {
      await recordFulfilment({
        rootQuoteId: id,
        kind: fulfilKind,
        businessDate: fulfilDate || undefined,
        notes: fulfilNotes,
      });
      qc.invalidateQueries({ queryKey: ["quote-fulfilment", id] });
      toast.success("Réalisation enregistrée");
      setCompleteOpen(false);
      invalidateCase();
    } catch (error: any) {
      toast.error(error?.message ?? "Impossible de terminer le travail");
    } finally {
      setCompletingWork(false);
    }
  };

  const today = format(new Date(), "yyyy-MM-dd");
  const revisionId = q.current_revision_id as string | null;

  const confirmMarkSent = async () => {
    const ok = await runStatusChange("sent", () =>
      offerQuoteRevision({ quoteId: q.id, method: sentMethod, communicatedOn: sentOn || today }),
    );
    if (ok) setMarkSentOpen(false);
  };

  const confirmAccept = async () => {
    if (!revisionId) return toast.error("Enregistrez d'abord l'envoi du devis.");
    if (!acceptPerson.trim()) return toast.error("Indiquez qui a accepté le devis.");
    const date = acceptDate || today;
    if (acceptFile && acceptFile.size > 10 * 1024 * 1024)
      return toast.error("Le justificatif dépasse 10 Mo.");
    const ok = await runStatusChange("accepted", async () => {
      const evidencePath =
        acceptFile && cid
          ? await uploadAcceptanceEvidence({ companyId: cid, quoteId: q.id, file: acceptFile })
          : null;
      return recordQuoteAcceptance({
        evidencePath,
        revisionId,
        acceptanceDate: date,
        method: acceptMethod,
        acceptingPerson: acceptPerson.trim(),
        reconfirmedOn: needsReconfirm ? date : null,
        reconfirmationMethod: needsReconfirm ? acceptMethod : null,
      });
    });
    if (ok) {
      setAcceptOpen(false);
      setNeedsReconfirm(false);
      setAcceptFile(null);
    }
  };

  const confirmReject = async () => {
    if (!revisionId) return toast.error("Enregistrez d'abord l'envoi du devis.");
    const ok = await runStatusChange("rejected", () =>
      recordQuoteRejection({ revisionId, reason: rejectReason }),
    );
    if (ok) {
      setRejectOpen(false);
      setRejectReason("");
    }
  };

  const openConvertDialog = () => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    setDueDate(d);
    setConvertOpen(true);
  };

  // T135: one call feeds both the primary button and the "Prochaine étape" text.
  const step = nextStep({
    quoteStatus: status,
    workStatus,
    hasInvoice: Boolean(existingInvoice),
    capabilities,
    role,
    archived: isArchived,
    fallback: recommendedQuoteAction.description,
  });
  const NEXT_ACTION_UI: Record<NextActionId, { icon: LucideIcon; run: () => void }> = {
    continue_draft: {
      icon: Edit,
      run: editQuote,
    },
    offer: { icon: Send, run: () => setMarkSentOpen(true) },
    accept: { icon: CheckCircle2, run: () => setAcceptOpen(true) },
    duplicate: { icon: Copy, run: handleDuplicate },
    start_work: { icon: Hammer, run: () => saveWorkStatus("materials_purchase") },
    mark_ready: { icon: CheckCircle2, run: () => saveWorkStatus("ready") },
    plan_installation: { icon: CalendarDays, run: () => setWorkDialogOpen(true) },
    complete_work: { icon: CheckCircle2, run: () => setCompleteOpen(true) },
    create_invoice: { icon: FileCheck, run: openConvertDialog },
    collect_payment: {
      icon: WalletCards,
      run: () =>
        existingInvoice && nav({ to: "/invoices/$id", params: { id: existingInvoice.id } }),
    },
  };
  const primary = step.action
    ? {
        label: step.action.label,
        icon: NEXT_ACTION_UI[step.action.id].icon,
        action: NEXT_ACTION_UI[step.action.id].run,
      }
    : null;
  const secondary =
    getSecondaryAction({
      action: recommendedQuoteAction.secondary,
      onEdit: editQuote,
      onReject: () => setRejectOpen(true),
    }) ??
    (entryPoint === "work" && defaultTab !== "quote"
      ? { label: "Voir le devis", action: () => setTab("quote") }
      : null);

  return (
    <>
      <div className="screen-only mx-auto max-w-6xl space-y-4">
        <QuoteCaseHeader
          customerName={q.customers?.name ?? "Client non renseigné"}
          quoteNumber={q.quote_number}
          dateLabel={quoteDateLabel(status, q, statusEvents)}
          total={Number(q.total || 0)}
          status={status}
          workStatus={status === "accepted" ? workStatus : null}
          nextAction={step.text}
          primary={primary}
          secondary={secondary}
          capabilities={capabilities}
          onEdit={editQuote}
          onDuplicate={handleDuplicate}
          onAmendment={() => setAmendConfirmOpen(true)}
          onArchive={() => setArchiveOpen(true)}
          onPrint={() => window.print()}
          busy={duplicating || creatingAmendment || archiving || updatingStatus}
        />

        {(typeState || parentQuote || isArchived) && (
          <div className="no-print flex flex-wrap items-center gap-3 text-sm">
            {typeState && <StateChip state={typeState} />}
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
            {isArchived && <StateChip state={QUOTE_STATE.archived} />}
          </div>
        )}

        <QuoteLifecycleStrip stages={lifecycleStages} />

        <Tabs value={defaultTab} onValueChange={setTab} className="screen-only">
          <div className="overflow-hidden rounded-sm">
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
                  nextAction={step.text}
                  onTab={setTab}
                />
              </TabsContent>

              <TabsContent value="quote" className="m-0 space-y-4">
                <RevisionBanner quoteId={q.id} status={status} />
                {openAmendment && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-amber/50 bg-amber-soft p-3 text-sm text-amber-ink">
                    <span>
                      Avenant {openAmendment.quote_number} en cours (
                      {openAmendment.status === "draft" ? "brouillon" : "envoyé au client"}) : il
                      doit être accepté, refusé ou retiré avant la facture finale.
                    </span>
                    <span className="flex gap-2">
                      <Button size="sm" asChild>
                        <Link to="/quotes/$id" params={{ id: openAmendment.id }}>
                          Ouvrir l'avenant
                        </Link>
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleWithdrawAmendment(openAmendment.id)}
                      >
                        Retirer
                      </Button>
                    </span>
                  </div>
                )}
                {quoteType === "amendment" && q.parent_quote_id && (
                  <AmendmentReview amendmentId={q.id} rootQuoteId={q.parent_quote_id} />
                )}
                <QuoteCommercialTab
                  q={q}
                  lines={lines}
                  status={status}
                  quoteType={quoteType}
                  capabilities={capabilities}
                  childAmendments={childAmendments}
                  onDuplicate={handleDuplicate}
                  onAmendment={() => setAmendConfirmOpen(true)}
                  onArchive={() => setArchiveOpen(true)}
                  onPrint={() => window.print()}
                />
                <RevisionHistory quoteId={q.id} />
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
                  fulfilment={fulfilment}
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
                  depositPending={depositPending}
                  onDepositsChanged={refreshDeposits}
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
          total={contractAmount}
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
          fulfilKind={fulfilKind}
          onFulfilKindChange={setFulfilKind}
          fulfilDate={fulfilDate || format(new Date(), "yyyy-MM-dd")}
          onFulfilDateChange={setFulfilDate}
          fulfilNotes={fulfilNotes}
          onFulfilNotesChange={setFulfilNotes}
          amendConfirmOpen={amendConfirmOpen}
          onAmendConfirmOpenChange={setAmendConfirmOpen}
          onConfirmAmendment={handleCreateAmendment}
          creatingAmendment={creatingAmendment}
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
          sentMethod={sentMethod}
          onSentMethodChange={setSentMethod}
          sentOn={sentOn || today}
          onSentOnChange={setSentOn}
          acceptMethod={acceptMethod}
          onAcceptMethodChange={setAcceptMethod}
          acceptPerson={acceptPerson}
          onAcceptPersonChange={setAcceptPerson}
          acceptDate={acceptDate || today}
          onAcceptDateChange={setAcceptDate}
          needsReconfirm={needsReconfirm}
          acceptFile={acceptFile}
          onAcceptFileChange={setAcceptFile}
          today={today}
        />
      </div>
      <PaymentDialog
        deposit={{ quoteId: id, remaining: depositRemaining }}
        open={depositOpen}
        onOpenChange={setDepositOpen}
        onSuccess={refreshDeposits}
      />
      <div className="print-only">
        <QuoteDocument quote={q} lines={lines} company={company} status={status} />
      </div>
    </>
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
          value={stateToken(QUOTE_STATE, status).label}
          tab="quote"
          onTab={onTab}
        />
        <SummaryCard
          label="Statut travaux"
          value={
            status === "accepted"
              ? FULFILMENT_STATE[normalizeWorkStatus(workStatus)].label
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
          <Edit className="me-2 size-4" />
          Modifier
        </Button>
        <Button variant="outline" size="sm" onClick={onDuplicate}>
          <Copy className="me-2 size-4" />
          Dupliquer
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={!capabilities.canCreateAmendment}
          onClick={onAmendment}
        >
          <GitBranch className="me-2 size-4" />
          Avenant
        </Button>
        <Button variant="outline" size="sm" onClick={onPrint}>
          <Printer className="me-2 size-4" />
          PDF
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={!capabilities.canArchiveQuote}
          onClick={onArchive}
        >
          <Archive className="me-2 size-4" />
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
  fulfilment,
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
              <Hammer className="me-2 size-4" />
              Changer statut
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!capabilities.canCreateDeliveryNote}
              onClick={onOpenDelivery}
            >
              <Truck className="me-2 size-4" />
              Bon livraison / pose
            </Button>
            <Button size="sm" disabled={!capabilities.canCompleteWork} onClick={onComplete}>
              <CheckCircle2 className="me-2 size-4" />
              Enregistrer la réalisation
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {fulfilment && (
            <div className="flex gap-2 rounded-sm border border-teal/40 bg-teal-soft p-3 text-sm text-teal-ink">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>
                {FULFILMENT_KIND_LABEL[fulfilment.kind as string] ?? "Réalisé"} le{" "}
                {new Date(fulfilment.business_date).toLocaleDateString("fr-FR")}
                {fulfilment.notes ? ` · ${fulfilment.notes}` : ""}
              </span>
            </div>
          )}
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
  depositPending,
  existingInvoice,
  capabilities,
  onDeposit,
  onDepositsChanged,
  onInvoice,
  onReminder,
}: any) {
  return (
    <>
      <MoneyCard
        title="Contrat TTC"
        scope={q.quote_number}
        contract={Number(q.current_contract_amount ?? q.total ?? 0)}
        collected={depositPaid}
        pending={depositPending}
        uncovered={depositRemaining}
        requested={q.advance_request_amount == null ? null : Number(q.advance_request_amount)}
      />
      {existingInvoice && (
        <FinancialSummaryCard
          label="Solde facture"
          value={formatTND(existingInvoice.balance ?? 0)}
          tone={Number(existingInvoice.balance ?? 0) > 0 ? "warning" : "success"}
        />
      )}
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
        <CardContent className="p-0">
          <PaymentRows
            payments={deposits}
            onChanged={onDepositsChanged}
            emptyText="Aucun acompte enregistré."
          />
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
                <FileCheck className="me-2 size-4" />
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
            <AlertDialogTitle>Avez-vous envoyé ce devis ?</AlertDialogTitle>
            <AlertDialogDescription>
              Le devis {props.quoteNumber} sera figé tel quel : c'est cette version que le client
              pourra accepter. Pour le modifier ensuite, une nouvelle version sera créée.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <FormField label="Envoyé par">
            <ChoiceChips
              value={props.sentMethod}
              options={COMMUNICATION_METHODS}
              onChange={props.onSentMethodChange}
            />
          </FormField>
          <FormField label="Date d'envoi">
            <Input
              type="date"
              max={props.today}
              value={props.sentOn}
              onChange={(event) => props.onSentOnChange(event.target.value)}
            />
          </FormField>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={props.updatingStatus}>Annuler</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                props.onConfirmMarkSent();
              }}
              disabled={props.updatingStatus}
            >
              Oui, devis envoyé
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={props.acceptOpen} onOpenChange={props.onAcceptOpenChange}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Enregistrer l'acceptation du client</AlertDialogTitle>
            <AlertDialogDescription>
              L'acceptation porte sur la version envoyée. Le devis sera verrouillé ; toute
              modification passera par un avenant.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <FormField label="Accepté par (nom du client ou représentant) *">
            <Input
              value={props.acceptPerson}
              onChange={(event) => props.onAcceptPersonChange(event.target.value)}
              placeholder="Ex : M. Ben Salah"
            />
          </FormField>
          <FormField label="Comment ?">
            <ChoiceChips
              value={props.acceptMethod}
              options={ACCEPTANCE_METHODS}
              onChange={props.onAcceptMethodChange}
            />
          </FormField>
          <FormField label="Date d'acceptation">
            <Input
              type="date"
              max={props.today}
              value={props.acceptDate}
              onChange={(event) => props.onAcceptDateChange(event.target.value)}
            />
          </FormField>
          <FormField label="Justificatif (photo ou PDF, optionnel)">
            <Input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic,application/pdf"
              onChange={(event) => props.onAcceptFileChange(event.target.files?.[0] ?? null)}
            />
          </FormField>
          {props.needsReconfirm && (
            <div className="rounded-md bg-warning/10 p-3 text-sm text-warning">
              L'offre a expiré. En confirmant, vous attestez que le client a reconfirmé les mêmes
              conditions à cette date.
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={props.updatingStatus}>Annuler</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                props.onConfirmAccept();
              }}
              disabled={props.updatingStatus || !props.acceptPerson?.trim()}
            >
              {props.needsReconfirm ? "Confirmer la reconfirmation" : "Enregistrer l'acceptation"}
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
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                props.onConfirmReject();
              }}
              disabled={props.updatingStatus}
            >
              Confirmer le refus
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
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
                      {FULFILMENT_STATE[value].label}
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
            <AlertDialogTitle>Enregistrer la réalisation</AlertDialogTitle>
            <AlertDialogDescription>
              Une seule réalisation par travail. Elle ne marque pas la facture comme payée.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <FormField label="Le travail a été">
            <ChoiceChips
              label="Type de réalisation"
              value={props.fulfilKind}
              onChange={props.onFulfilKindChange}
              options={[
                { value: "pickup", label: "Retiré par le client" },
                { value: "delivery", label: "Livré" },
                { value: "installation", label: "Posé" },
              ]}
            />
          </FormField>
          <FormField label="Date">
            <Input
              type="date"
              max={format(new Date(), "yyyy-MM-dd")}
              value={props.fulfilDate}
              onChange={(event) => props.onFulfilDateChange(event.target.value)}
            />
          </FormField>
          <FormField label="Notes (optionnel)">
            <Textarea
              value={props.fulfilNotes}
              onChange={(event) => props.onFulfilNotesChange(event.target.value)}
            />
          </FormField>
          {props.existingInvoice && Number(props.existingInvoice.balance || 0) > 0 && (
            <div className="rounded-md bg-muted p-3 text-sm text-muted-foreground">
              Le solde de la facture restera visible dans Factures et Relances.
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={props.completingWork}>Annuler</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                props.onComplete();
              }}
              disabled={props.completingWork}
            >
              Enregistrer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={props.amendConfirmOpen} onOpenChange={props.onAmendConfirmOpenChange}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Créer un avenant ?</AlertDialogTitle>
            <AlertDialogDescription>
              L'avenant reprend tout le contrat actuel. Modifiez les lignes, vérifiez l'écart puis
              envoyez-le au client. Le contrat ne change qu'à son acceptation.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={props.creatingAmendment}>Annuler</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                props.onConfirmAmendment();
              }}
              disabled={props.creatingAmendment}
            >
              Créer l'avenant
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
      className="rounded-sm border bg-card p-3 text-start transition-colors hover:bg-muted/30"
    >
      <div className="text-[11px] font-semibold uppercase text-muted-foreground">{label}</div>
      <div className="mt-1 truncate text-sm font-semibold">{value}</div>
    </button>
  );
}

function RecommendedActionCard({ action }: { action: string }) {
  return (
    <Card className="border-accent/30 bg-accent/10">
      <CardContent className="flex items-center gap-3 p-4">
        <div className="grid size-10 place-items-center rounded-sm bg-accent text-accent-foreground">
          <Hammer className="size-5" />
        </div>
        <div>
          <div className="text-xs font-semibold uppercase text-muted-foreground">
            Action recommandée
          </div>
          <div className="font-semibold">{action}</div>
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
        <div className="text-xs font-semibold uppercase text-muted-foreground">Statut travaux</div>
        <div className="mt-1 font-semibold">
          {FULFILMENT_STATE[status as keyof typeof FULFILMENT_STATE].label}
        </div>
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
        <div className="text-xs font-semibold uppercase text-muted-foreground">
          Livraison / pose
        </div>
        <div className="mt-1 font-semibold">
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
        <div className="text-xs font-semibold uppercase text-muted-foreground">{label}</div>
        <div
          className={`mt-1 text-xl font-semibold ${tone === "success" ? "text-success" : tone === "warning" ? "text-warning" : ""}`}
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
  const id = useId();
  const child = isValidElement<{ id?: string }>(children)
    ? cloneElement(children, { id: children.props.id ?? id })
    : children;
  const htmlFor = isValidElement<{ id?: string }>(children) ? (children.props.id ?? id) : undefined;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {child}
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

const COMMUNICATION_METHODS: { value: CommunicationMethod; label: string }[] = [
  { value: "whatsapp", label: "WhatsApp" },
  { value: "email", label: "E-mail" },
  { value: "in_person", label: "En main propre" },
  { value: "printed", label: "Imprimé" },
  { value: "phone", label: "Téléphone" },
  { value: "other", label: "Autre" },
];

const ACCEPTANCE_METHODS: { value: AcceptanceMethod; label: string }[] = [
  { value: "signed_paper", label: "Devis signé" },
  { value: "in_person", label: "En personne" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "email", label: "E-mail" },
  { value: "phone", label: "Téléphone" },
];

const FULFILMENT_KIND_LABEL: Record<string, string> = {
  pickup: "Retiré par le client",
  delivery: "Livré",
  installation: "Posé",
};
