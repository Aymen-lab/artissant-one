import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  Ban,
  Banknote,
  CircleCheck,
  CircleX,
  Copy,
  FilePen,
  FilePlus,
  FileText,
  GitBranch,
  Hammer,
  MessageCircle,
  Paperclip,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Send,
  Settings,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/hooks/use-auth";
import { usePageHeader, type HeaderAction } from "@/shared/components/PageHeader";
import { BTabs, Logo, Money } from "@/shared/bplus";
import { StateChip } from "@/components/ui/state-chip";
import {
  DELIVERY_NOTE_STATE,
  INVOICE_STATE,
  QUOTE_STATE,
  stateToken,
  type StateToken,
  type StateTone,
} from "@/shared/lib/state-tokens";
import {
  days,
  dfmt,
  formatTND,
  PRODUCT_TYPES,
  revisionLabel,
  tnd,
  todayIso,
  UNITS,
} from "@/shared/lib/format";
import { defaultInvoiceDue } from "@/features/invoices/invoice-domain";
import { CreateDeliveryNoteDialog } from "@/features/delivery-notes/CreateDeliveryNoteDialog";
import { useQuoteDeliveryNotes } from "@/features/delivery-notes/delivery-notes.hooks";
import { PaymentDialog } from "@/features/payments/PaymentDialog";
import { PaymentRows } from "@/features/payments/PaymentHistory";
import { methodLabel } from "@/features/payments/payment-states";
import { quoteObligation, quoteSettlement } from "@/features/payments/quote-settlement";
import { fetchQuoteRefunds } from "@/features/payments/refunds.api";
import { RefundDialog } from "@/features/payments/RefundDialog";
import { RefundRows } from "@/features/payments/RefundRows";
import { CancelJobDialog } from "@/features/payments/CancelJobDialog";
import { PAYMENTS_COPY } from "@/features/payments/payments.copy";
import { RelanceDrawer } from "@/features/follow-ups/RelanceDrawer";
import {
  calculateInvoiceFinancialSummary,
  getInvoiceDisplayStatus,
} from "@/features/invoices/invoice-domain";
import {
  archiveQuote,
  createAmendment,
  createInvoiceFromQuote,
  duplicateQuote,
  fetchChildAmendments,
  fetchFulfilment,
  fetchQuoteDetail,
  fetchQuoteFollowUps,
  fetchQuotePayments,
  fetchQuoteTimeline,
  fetchScopeDocument,
  isOpenAmendment,
  recordFulfilment,
  setQuotePaymentDeadlines,
  setQuoteWorkStatus,
  withdrawAmendment,
  type TimelineEvent,
} from "./quotes.api";
import {
  acceptanceEvidenceUrl,
  fetchQuoteRevisionHistory,
  offerQuoteRevision,
  recordQuoteAcceptance,
  recordQuoteRejection,
  uploadAcceptanceEvidence,
  type QuoteRevisionError,
} from "./quote-revisions.api";
import { canSendQuote } from "./quote-commercial-workflow";
import type { CommunicationMethod } from "./quote.types";
import { getQuoteCapabilities } from "./quote-capabilities";
import { normalizeWorkStatus } from "./quote-workflow";
import { resolveQuoteDetailTab, type QuoteDetailTab } from "./quote-detail-tabs";
import {
  quoteListState,
  quoteNextStep,
  quoteStage,
  quoteStepHint,
  type QuoteStage,
} from "./quote-next-step";
import { DocSheet, QuotePrintArea, type QuoteDocumentProps } from "./QuoteDocument";
import {
  AcceptDrawer,
  ConfirmDrawer,
  FulfilDrawer,
  InfoBanner,
  InvoiceDrawer,
  RefuseDrawer,
  ReviewDrawer,
  SendDrawer,
  SentDrawer,
  TrackDrawer,
  type AcceptValues,
  type DocTarget,
  type SendWay,
  type TrackStage,
} from "./detail/QuoteDrawers";
import { QUOTE_DETAIL_COPY as D, METHOD_LABEL } from "./quotes.copy";

type Row = Record<string, any>;

type Drawer =
  | { kind: "send"; target: DocTarget }
  | { kind: "sent"; target: DocTarget; way: SendWay }
  | { kind: "accept"; target: DocTarget }
  | { kind: "refuse"; target: DocTarget }
  | { kind: "review"; amendmentId: string }
  | { kind: "withdraw"; id: string; number: string; sent: boolean }
  | { kind: "amend" | "track" | "fulfil" | "invoice" | "blocked" | "archive" | "delivery" }
  | null;

const neutral = (label: string): StateToken => ({ label, tone: "neutral", icon: FileText });
const chip = (label: string, tone: StateTone): StateToken => ({ label, tone, icon: FileText });

const errMsg = (e: unknown) => (e instanceof Error && e.message) || D.failed;

/** Devis detail (prototype sales.js `#/devis/:id`), ported 1:1 on the real quote case. */
export function QuoteDetailPage({ id }: { id: string }) {
  const { profile, role, can } = useAuth();
  const cid = profile?.company_id;
  const qc = useQueryClient();
  const nav = useNavigate();
  const search = useSearch({ from: "/_app/quotes/$id/" });
  const tab = resolveQuoteDetailTab({ requestedTab: search.tab, entryPoint: search.from });
  const [drawer, setDrawer] = useState<Drawer>(null);
  const [needsReconfirm, setNeedsReconfirm] = useState(false);
  const [pay, setPay] = useState<{ open: boolean; kind: "deposit" | "invoice" }>({
    open: false,
    kind: "deposit",
  });
  const [printing, setPrinting] = useState(false);
  const [relanceOpen, setRelanceOpen] = useState(false);
  const [refundOpen, setRefundOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [dueEdit, setDueEdit] = useState<{ advance: string; balance: string } | null>(null);
  const [dueBusy, setDueBusy] = useState(false);
  const close = () => setDrawer(null);

  const { data, error, isLoading } = useQuery({
    queryKey: ["quote", id],
    enabled: !!cid,
    queryFn: () => fetchQuoteDetail(id, cid!),
  });
  const q = data?.q as Row | undefined;
  const invoice = data?.existingInvoice ?? null;
  const isRoot = !!q && q.quote_type !== "amendment";

  const { data: amendments = [] } = useQuery({
    queryKey: ["quote-amendments", id],
    enabled: isRoot,
    queryFn: () => fetchChildAmendments(id),
  });
  const { data: payments = [] } = useQuery({
    queryKey: ["quote-payments", id, invoice?.id ?? null],
    enabled: isRoot,
    queryFn: () => fetchQuotePayments(id, invoice?.id),
  });
  const { data: refunds = [] } = useQuery({
    queryKey: ["quote-refunds", id],
    enabled: isRoot && q?.status === "accepted",
    queryFn: () => fetchQuoteRefunds(id),
  });
  const { data: history } = useQuery({
    queryKey: ["quote-revisions", id],
    enabled: isRoot,
    queryFn: () => fetchQuoteRevisionHistory(id),
  });
  const { data: followUps = [] } = useQuery({
    queryKey: ["quote-follow-ups", id, invoice?.id ?? null],
    enabled: isRoot && q?.status === "accepted",
    queryFn: () => fetchQuoteFollowUps(id, invoice?.id),
  });
  const { data: fulfilment } = useQuery({
    queryKey: ["quote-fulfilment", id],
    enabled: isRoot && q?.status === "accepted",
    queryFn: () => fetchFulfilment(id),
  });
  const { data: notes = [] } = useQuoteDeliveryNotes(id, isRoot && q?.status === "accepted");
  const hasAcceptedAmendment = amendments.some((a) => a.status === "accepted" && !a.archived_at);
  const { data: scopeDoc } = useQuery({
    queryKey: ["quote-scope", id],
    enabled: isRoot && hasAcceptedAmendment,
    queryFn: () => fetchScopeDocument(id),
  });
  const docIds = [id, ...amendments.map((a) => a.id), invoice?.id, ...payments.map((p) => p.id)]
    .filter(Boolean)
    .join(",");
  const { data: timeline } = useQuery({
    queryKey: ["quote-timeline", id, docIds],
    enabled: isRoot,
    queryFn: () => fetchQuoteTimeline(docIds.split(","), q?.created_by ?? null),
  });

  // Amendments live inside their root quote (prototype: #/devis/<amendment> shows the root).
  useEffect(() => {
    if (q && !isRoot && q.parent_quote_id)
      nav({
        to: "/quotes/$id",
        params: { id: q.parent_quote_id },
        search: { amendment: q.id },
        replace: true,
      });
  }, [q, isRoot, nav]);

  const m = useMemo(() => {
    if (!q || !data) return null;
    const status = q.status as string;
    const archived = !!q.archived_at;
    const work = normalizeWorkStatus(q.work_status);
    const contract = Number(q.current_contract_amount ?? q.total ?? 0);
    const openAm = amendments.find(isOpenAmendment) ?? null;
    const accepted = amendments
      .filter((a) => a.status === "accepted" && !a.archived_at)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
    const scopeId = accepted.at(-1)?.id ?? q.id;
    const advReq = Number(q.advance_request_amount || 0);
    // One settlement for the whole case: every payment of the root, independent of the invoice.
    const money = quoteSettlement({
      contract,
      status,
      quoteType: q.quote_type,
      advanceRequested: advReq,
      payments,
      refunds,
      retained: q.cancelled_at ? q.retained_amount : null,
      invoice: invoice
        ? {
            id: invoice.id,
            issue_state: invoice.issue_state,
            cancelled_at: invoice.cancelled_at,
            due_date: invoice.due_date,
            total: invoice.total,
          }
        : null,
    });
    const advGot = money.advanceCollected;
    const advRecorded = money.advanceCollected + money.advancePending;
    const finalIssued = money.fiscal === "issued";
    // Columns not yet in the generated DB types (set_quote_payment_deadlines).
    const deadlines = q as unknown as {
      advance_due_date?: string | null;
      balance_due_date?: string | null;
    };
    const latestFollowUp = followUps[0] ?? null;
    const obligation =
      status === "accepted"
        ? quoteObligation(money, {
            today: todayIso(),
            workStatus: work,
            fulfilled: !!fulfilment,
            advanceDueDate: deadlines.advance_due_date,
            balanceDueDate: deadlines.balance_due_date,
            invoiceDueDate: finalIssued ? invoice?.due_date : null,
            promisedDate: latestFollowUp?.promised_date,
          })
        : null;
    const readyToSend = canSendQuote({
      quoteStatus: status as never,
      archivedAt: q.archived_at,
      customerId: q.customer_id,
      total: q.total,
      quoteLines: data.lines,
    });
    const caps = getQuoteCapabilities({
      quoteStatus: status,
      workStatus: work,
      archivedAt: q.archived_at,
      hasInvoice: !!invoice,
      invoiceStatus: invoice?.status,
      invoiceBalance: invoice?.balance,
      fiscal: money.fiscal,
      settled: money.settled,
      hasPhone: !!(q.customers?.whatsapp || q.customers?.phone),
      readyToSend,
      role,
    });
    // Phase 4 gates mirrored from the RPCs: one fulfilment, one open amendment, none after the final invoice.
    // A realised job does not move back (I4: set_quote_work_status refuses already_fulfilled).
    if (fulfilment) {
      caps.canCompleteWork = false;
      caps.canChangeWorkStatus = false;
    }
    if (openAm || finalIssued) caps.canCreateAmendment = false;
    if (openAm) caps.canCreateInvoice = false;
    // A cancelled job is closed (cancel_job): no payment, invoice, amendment or work change.
    if (money.cancelled) {
      caps.canRecordDeposit = false;
      caps.canRecordPayment = false;
      caps.canCreateAmendment = false;
      caps.canCreateInvoice = false;
      caps.canCompleteWork = false;
      caps.canChangeWorkStatus = false;
      caps.canCreateDeliveryNote = false;
    }
    const stage = quoteStage({
      status,
      workStatus: work,
      hasInvoice: finalIssued,
      settled: money.settled,
    });
    const n = quoteNextStep({
      status,
      archived,
      workStatus: work,
      openAmendmentId: openAm?.id,
      openAmendmentStatus: openAm?.status,
      invoice,
      advanceRequested: advReq,
      advanceRecorded: advRecorded,
      uncovered: money.uncovered,
      settled: money.settled,
      cancelled: money.cancelled,
      refundable: money.refundable,
      role,
    });
    const revisions = history?.revisions ?? [];
    const last = revisions.at(-1);
    const revNo = status === "draft" ? history?.nextRevisionNo : last?.revision_no;
    const fm = invoice ? calculateInvoiceFinancialSummary({ invoice: invoice as never }) : null;
    return {
      status,
      archived,
      work,
      contract,
      openAm,
      scopeId,
      advReq,
      advGot,
      money,
      finalIssued,
      caps,
      stage,
      n,
      last,
      revNo: revNo && revNo > 1 ? revNo : null,
      refusal: [...revisions].reverse().find((r) => r.status === "rejected")?.status_reason ?? "",
      invoiceState:
        invoice && fm
          ? stateToken(INVOICE_STATE, getInvoiceDisplayStatus(invoice as never, fm))
          : null,
      // Uncovered rest of the case (pending cheques/traites excluded), invoice or not.
      invoiceRest: money.uncovered,
      deadlines,
      obligation,
      // Same rule as Actions: an open rejet is handled by its own action, not by the relance.
      relanceRest: obligation
        ? Math.max(
            0,
            obligation.due -
              payments
                .filter(
                  (p) =>
                    p.status === "rejected" &&
                    !p.rejection_handled_at &&
                    !payments.some((r) => r.replacement_of_payment_id === p.id),
                )
                .reduce((sum, p) => sum + Number(p.amount || 0), 0),
          )
        : 0,
      latestFollowUp,
      cancelled: money.cancelled,
    };
  }, [q, data, amendments, payments, refunds, history, fulfilment, invoice, role, followUps]);

  const customer: DocTarget["customer"] = {
    name: q?.customers?.name ?? "",
    type: q?.customers?.customer_type,
    phone: q?.customers?.phone,
    whatsapp: q?.customers?.whatsapp,
  };
  const rootTarget: DocTarget | null =
    q && data
      ? {
          id: q.id,
          number: q.quote_number,
          total: Number(q.total || 0),
          amendment: false,
          revisionId: q.current_revision_id,
          project: q.project_name ?? "",
          lines: data.lines,
          advance: Number(q.advance_request_amount || 0),
          status: q.status,
          customer,
        }
      : null;

  const docProps: QuoteDocumentProps | null =
    q && data
      ? scopeDoc
        ? {
            quote: scopeDoc.q,
            lines: scopeDoc.lines,
            company: data.company,
            parentNumber: q.quote_number,
          }
        : { quote: q, lines: data.lines, company: data.company, revisionNo: m?.revNo }
      : null;

  const refresh = () => void qc.invalidateQueries();

  const canArchive =
    !!m &&
    m.caps.canArchiveQuote &&
    can("quote.archive") &&
    ["draft", "sent", "follow_up", "rejected"].includes(m.status);
  const canAmend = !!m && m.caps.canCreateAmendment && can("amendment.propose");

  const duplicate = async () => {
    if (!cid || !q) return;
    try {
      const newId = await duplicateQuote({
        originalQuoteId: q.id,
        companyId: cid,
        createdBy: profile?.id,
      });
      toast(D.duplicated);
      refresh();
      nav({ to: "/quotes/$id", params: { id: newId } });
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const prepareInvoice = () => setDrawer({ kind: m?.openAm ? "blocked" : "invoice" });

  const menu: HeaderAction[] = q
    ? [
        // I4: only a draft is editable; a sent or accepted quote changes through a revision or an avenant.
        ...(m?.status === "draft" && !m.archived && can("quote.draft")
          ? [{ label: D.menu.edit, icon: Pencil, to: "/quotes/$id/edit", params: { id: q.id } }]
          : []),
        ...(m?.caps.canDuplicateQuote && can("quote.draft")
          ? [{ label: D.menu.duplicate, icon: Copy, onClick: () => void duplicate() }]
          : []),
        ...(canAmend
          ? [{ label: D.menu.amend, icon: GitBranch, onClick: () => setDrawer({ kind: "amend" }) }]
          : []),
        { label: D.menu.print, icon: Printer, onClick: () => setPrinting(true) },
        ...(m && m.status === "accepted" && !m.cancelled && can("job.cancel")
          ? [{ label: PAYMENTS_COPY.cancelJob.menu, icon: Ban, onClick: () => setCancelOpen(true) }]
          : []),
        ...(canArchive
          ? [
              {
                label: D.menu.archive,
                icon: Archive,
                onClick: () => setDrawer({ kind: "archive" }),
              },
            ]
          : []),
      ]
    : [];

  usePageHeader({
    title: q?.quote_number ?? D.title,
    ownHead: true,
    crumbs: [
      {
        label: D.title,
        to: "/quotes",
        search: search.from === "work" ? { filter: "accepted" } : undefined,
      },
      { label: q?.quote_number ?? "…" },
    ],
    // The prototype groups these under a "Plus" menu; the shell bar renders them as buttons
    // on desktop and in its kebab on mobile.
    actions: menu,
  });

  // `?pay=1` (Home, Actions, Travaux): open the advance or payment drawer once, then clear it.
  const payHandled = useRef(false);
  useEffect(() => {
    if (!search.pay || !m || payHandled.current) return;
    payHandled.current = true;
    if (invoice && m.finalIssued && m.invoiceRest > 0 && can("payment.record"))
      setPay({ open: true, kind: "invoice" });
    else if (m.caps.canRecordDeposit) setPay({ open: true, kind: "deposit" });
    nav({
      to: "/quotes/$id",
      params: { id },
      search: { ...search, pay: undefined },
      replace: true,
    });
  }, [search, m, invoice, can, nav, id]);

  // `?amendment=<id>`: open its review drawer (amendment links land here).
  useEffect(() => {
    if (!search.amendment || !isRoot) return;
    setDrawer({ kind: "review", amendmentId: search.amendment });
    nav({
      to: "/quotes/$id",
      params: { id },
      search: { ...search, amendment: undefined },
      replace: true,
    });
  }, [search, isRoot, nav, id]);

  if (error)
    return (
      <>
        <h1>{D.notFound}</h1>
        <p className="sub" style={{ color: "var(--late)" }}>
          {D.loadError}{" "}
          <Link className="link" to="/quotes">
            {D.back}
          </Link>
        </p>
      </>
    );
  if (isLoading || !q || !data || !m || !rootTarget || !docProps || !isRoot)
    return <p className="muted">{D.loading}</p>;

  const c = q.customers ?? {};
  const name = c.name ?? "";
  const { n, money, stage, caps } = m;
  const setTab = (t: QuoteDetailTab) =>
    nav({ to: "/quotes/$id", params: { id }, search: { ...search, tab: t }, replace: true });

  // ---- Writes (every one through its RPC wrapper) --------------------------------------------
  const openWay = (target: DocTarget, way: SendWay) => {
    const phone = (customer.whatsapp || customer.phone || "").replace(/\D/g, "");
    const what = target.amendment ? "Avenant" : "Devis";
    if (way === "whatsapp") {
      const lines = target.lines
        .map(
          (l) =>
            `- ${PRODUCT_TYPES[l.product_type] ?? l.product_type} - ${l.description ?? ""} (${l.quantity} ${UNITS[l.unit] ?? l.unit}) = ${formatTND(l.total)}`,
        )
        .join("\n");
      const msg =
        `*${what} ${target.number}*\n${data.company?.name ?? ""}\n\n` +
        `Bonjour ${name},\n\nVoici votre ${what.toLowerCase()} pour ${target.project || "votre projet"} :\n\n` +
        `${lines}\n\n*Total : ${formatTND(target.total)}*\n\nMerci pour votre confiance.`;
      window.open(`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`, "_blank", "noopener");
    } else if (way === "email") {
      const subject = `${what} ${target.number} · ${data.company?.name ?? ""}`;
      const body = `Bonjour ${name},\n\nVeuillez trouver ci-joint notre ${what.toLowerCase()} ${target.number} pour ${target.project || "votre projet"}, d'un montant de ${formatTND(target.total)}.\n\nCordialement,\n${data.company?.name ?? ""}`;
      window.location.href = `mailto:${c.email ?? ""}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    } else if (way === "print") setPrinting(true);
    // Opening an app records nothing: the status changes only on "Oui, … envoyé" (FR-026).
    setDrawer({ kind: "sent", target, way });
  };

  const confirmSent = async (target: DocTarget, method: CommunicationMethod, date: string) => {
    try {
      await offerQuoteRevision({
        quoteId: target.id,
        method,
        communicatedOn: date,
      });
      toast(D.sentToast(target.amendment));
      refresh();
      return true;
    } catch (e) {
      toast.error(errMsg(e));
      return false;
    }
  };

  const accept = async (target: DocTarget, v: AcceptValues) => {
    if (!target.revisionId) {
      toast.error(D.noRevision);
      return false;
    }
    try {
      const evidencePath =
        v.file && cid
          ? await uploadAcceptanceEvidence({ companyId: cid, quoteId: target.id, file: v.file })
          : null;
      await recordQuoteAcceptance({
        revisionId: target.revisionId,
        acceptanceDate: v.date,
        method: v.method,
        acceptingPerson: v.person,
        evidencePath,
        reconfirmedOn: needsReconfirm ? v.date : null,
        reconfirmationMethod: needsReconfirm ? v.method : null,
      });
      setNeedsReconfirm(false);
      toast(target.amendment ? D.amendmentAcceptToast : D.acceptToast);
      refresh();
      return true;
    } catch (e) {
      if ((e as QuoteRevisionError)?.code === "quote_expired_requires_reconfirmation")
        setNeedsReconfirm(true);
      toast.error(errMsg(e));
      return false;
    }
  };

  const refuse = async (target: DocTarget, reason: string) => {
    if (!target.revisionId) {
      toast.error(D.noRevision);
      return false;
    }
    try {
      await recordQuoteRejection({ revisionId: target.revisionId, reason });
      toast(D.refuseToast);
      refresh();
      return true;
    } catch (e) {
      toast.error(errMsg(e));
      return false;
    }
  };

  const run = async (fn: () => Promise<unknown>, message: string) => {
    try {
      await fn();
      toast(message);
      refresh();
      return true;
    } catch (e) {
      toast.error(errMsg(e));
      return false;
    }
  };

  const saveWork = (workStatus: string, date: string | null, label: string) =>
    run(
      () => setQuoteWorkStatus({ quoteId: id, workStatus, plannedInstallationDate: date }),
      D.trackToast(label),
    );

  const STAGE_LABEL: Record<string, string> = {
    not_started: D.stage.start,
    in_production: D.stage.prod,
    ready: D.stage.ready,
    installation_scheduled: D.stage.planned,
  };

  const runNext = () => {
    switch (n.id) {
      case "edit":
        return nav({ to: "/quotes/$id/edit", params: { id } });
      case "accept":
        return setDrawer({ kind: "accept", target: rootTarget });
      case "duplicate":
        return void duplicate();
      case "open-amendment":
        return setDrawer({ kind: "review", amendmentId: n.amendmentId! });
      case "open-invoice":
        return nav({ to: "/invoices/$id", params: { id: n.invoiceId! } });
      case "pay-invoice":
        return setPay({ open: true, kind: "invoice" });
      case "pay-advance":
        return setPay({ open: true, kind: "deposit" });
      case "stage":
        return void saveWork(n.to!, q.planned_installation_date, STAGE_LABEL[n.to!]);
      case "plan":
        return setDrawer({ kind: "track" });
      case "fulfil":
        return setDrawer({ kind: "fulfil" });
      case "prepare-invoice":
        return prepareInvoice();
      case "refund":
        return setRefundOpen(true);
    }
  };

  // ---- Pieces ----------------------------------------------------------------------------
  const stateChip = quoteListState({ status: m.status, archived_at: q.archived_at }, m.openAm);
  const STAGE_TEXT: Record<QuoteStage, string> = D.stage;
  const stageIndex = stage
    ? ["start", "prod", "ready", "planned", "done", "invoiced", "settled"].indexOf(stage)
    : -1;
  const steps: [string, boolean][] = [
    [D.step.draft, true],
    [D.step.sent, m.status !== "draft"],
    [
      m.status === "rejected" ? D.step.refused : D.step.accepted,
      ["accepted", "rejected"].includes(m.status),
    ],
    [D.step.advance, m.advGot > 0 || (m.status === "accepted" && !m.advReq)],
    [D.step.production, stageIndex >= 2],
    [D.step.delivery, stageIndex >= 4],
    [D.step.invoice, m.finalIssued],
    [D.step.paid, money.settled],
  ];
  const now = steps.findIndex(([, done]) => !done);
  const unc = money.uncovered;

  const moneyCard = (
    <div className="mcard card-pad">
      <div className="card-h">
        <h2>{D.money.title}</h2>
        <span className="muted">{m.cancelled ? D.money.retained : D.money.contract}</span>
      </div>
      <div style={{ fontSize: 24, fontWeight: 700, letterSpacing: "-.02em" }} className="num">
        {/* A cancelled job owes only its retained amount (cancel_job). */}
        <Money value={m.cancelled ? money.contract : m.contract} />
      </div>
      <div className="moneybar" aria-hidden="true">
        <i style={{ flex: money.collected || 0.0001, background: "var(--in)" }} />
        <i style={{ flex: money.pending || 0.0001, background: "var(--pend-mark)" }} />
        <i style={{ flex: unc || 0.0001, background: "#E5E5E5" }} />
      </div>
      <div className="mrow">
        <span>
          <i className="dot" style={{ background: "var(--in)" }} />
          {D.money.collected}
        </span>
        <b className="num">{tnd(money.collected)}</b>
      </div>
      <div className="mrow">
        <span>
          <i className="dot" style={{ background: "var(--pend-mark)" }} />
          {D.money.pending}
        </span>
        <b className="num">{tnd(money.pending)}</b>
      </div>
      <div className="mrow">
        <span>
          <i className="dot" style={{ background: "#D4D4D4" }} />
          {D.money.uncovered}
        </span>
        <b className="num">{tnd(unc)}</b>
      </div>
      {money.overpayment > 0 && (
        <div className="mrow">
          <span>
            <i className="dot" style={{ background: "var(--pend-mark)" }} />
            {D.money.overpayment}
          </span>
          <b className="num">{tnd(money.overpayment)}</b>
        </div>
      )}
      {money.refunded > 0 && (
        <div className="mrow">
          <span>{D.money.refunded}</span>
          <b className="num">− {tnd(money.refunded)}</b>
        </div>
      )}
      {money.refundPending > 0 && (
        <div className="mrow">
          <span>{D.money.refundPending}</span>
          <b className="num">{tnd(money.refundPending)}</b>
        </div>
      )}
      {m.advReq > 0 && !m.cancelled && (
        <div
          className="mrow"
          style={{ borderTop: "1px solid var(--line-2)", marginTop: 6, paddingTop: 10 }}
        >
          <span>{D.money.requested}</span>
          <b className="num">
            {tnd(m.advReq)}
            {m.advGot >= m.advReq && (
              <>
                {" "}
                <CircleCheck className="i" aria-hidden="true" />
              </>
            )}
          </b>
        </div>
      )}
      {m.advReq > 0 && money.advancePending > 0 && (
        <p className="muted" style={{ margin: "4px 0 0", fontSize: 13 }}>
          {D.money.advancePending(tnd(money.advancePending))}
        </p>
      )}
    </div>
  );

  const amIds = new Set(amendments.map((a) => a.id));
  const events = (timeline?.events ?? [])
    .map((e) => eventItem(e, amIds.has(e.document_id)))
    .filter((e): e is EventItem => !!e);
  const acceptance = history?.acceptance;
  const evidenceName = acceptance?.evidence_path
    ?.split("/")
    .pop()
    ?.replace(/^[0-9a-f-]{36}-/, "");

  const hint = quoteStepHint(n, {
    archived: m.archived,
    sentBy: m.last?.communicated_method ? METHOD_LABEL[m.last.communicated_method] : null,
    sentDays: m.last?.communicated_on ? days(m.last.communicated_on) : null,
    advanceRequested: tnd(m.advReq),
    fulfilment: fulfilment
      ? D.work.fulfilmentOn(
          D.fulfilKinds[fulfilment.kind as keyof typeof D.fulfilKinds] ?? D.stage.done,
          dfmt(fulfilment.business_date),
        )
      : null,
    invoiceRest: tnd(m.invoiceRest),
    settled: money.settled,
  });

  const trackable =
    stage === "start" || stage === "prod" || stage === "ready" || stage === "planned";
  const trackStage: TrackStage =
    stage === "prod"
      ? "in_production"
      : stage === "ready"
        ? "ready"
        : stage === "planned"
          ? "installation_scheduled"
          : "not_started";

  const body: Record<QuoteDetailTab, ReactNode> = {
    overview: (
      <div className="grid-2">
        <div className="stack">
          {m.status === "rejected" ? (
            <div className="banner">
              <CircleX className="i" aria-hidden="true" />
              <div className="grow">
                <b>{D.refused}</b>
                {D.refusedReason(m.refusal)}
              </div>
            </div>
          ) : (
            <div className="mcard card-pad">
              <div className="card-h">
                <h2>{D.nextStep}</h2>
                <StateChip
                  state={neutral(
                    m.status === "accepted" && stage ? STAGE_TEXT[stage] : stateChip.label,
                  )}
                />
              </div>
              <p style={{ margin: 0, color: "var(--ink-2)" }}>{hint}</p>
            </div>
          )}
          <div className="mcard card-pad">
            <h2 style={{ marginBottom: 10 }}>{D.activity}</h2>
            <ul className="tl">
              {events.map((e) => (
                <li key={e.id}>
                  <span className="ic">
                    <e.icon className="i" aria-hidden="true" />
                  </span>
                  <div>
                    {e.what}
                    {e.detail && (
                      <>
                        {" · "}
                        <span className="muted">{e.detail}</span>
                      </>
                    )}
                    <time dateTime={e.at}>
                      {dfmt(e.at)} · {e.at.slice(11, 16)}
                    </time>
                  </div>
                </li>
              ))}
              <li>
                <span className="ic">
                  <FilePlus className="i" aria-hidden="true" />
                </span>
                <div>
                  {D.created}
                  <time dateTime={q.created_at}>
                    {dfmt(q.created_at)}
                    {timeline?.creatorName ? ` · ${timeline.creatorName}` : ""}
                  </time>
                </div>
              </li>
            </ul>
          </div>
        </div>
        <div className="stack">
          <div className="mcard card-pad">
            <div className="card-h">
              <h2>{D.customer}</h2>
              <Link className="link" to="/customers/$id" params={{ id: q.customer_id }}>
                {D.open}
              </Link>
            </div>
            <div className="cust">
              <Logo name={name} lg />
              <div>
                {name}
                <small>{c.phone}</small>
              </div>
            </div>
            <dl className="dl" style={{ marginTop: 12 }}>
              <div>
                <dt>{D.site}</dt>
                <dd>{q.installation_address || "—"}</dd>
              </div>
              {Number(q.installation || 0) > 0 && (
                <div>
                  <dt>{D.planned}</dt>
                  <dd>{q.planned_installation_date ? dfmt(q.planned_installation_date) : "—"}</dd>
                </div>
              )}
              {acceptance && (
                <div>
                  <dt>{D.acceptedBy}</dt>
                  <dd>
                    {acceptance.accepting_person} ·{" "}
                    {METHOD_LABEL[acceptance.method] ?? acceptance.method}
                  </dd>
                </div>
              )}
            </dl>
          </div>
          {moneyCard}
        </div>
      </div>
    ),
    quote: (
      <>
        <div className="section-t" style={{ marginTop: 20 }}>
          <span className="muted">{D.quoteTab.lead}</span>
          <div className="head-actions">
            <Link className="btn" to="/settings">
              <Settings className="i" aria-hidden="true" />
              {D.quoteTab.layout}
            </Link>
            <button type="button" className="btn" onClick={() => setPrinting(true)}>
              <Printer className="i" aria-hidden="true" />
              {D.menu.print}
            </button>
          </div>
        </div>
        <DocSheet {...docProps} />
        <div className="section-t">
          <h2>{D.quoteTab.amendments}</h2>
          {canAmend && (
            <button type="button" className="btn" onClick={() => setDrawer({ kind: "amend" })}>
              <GitBranch className="i" aria-hidden="true" />
              {D.quoteTab.createAmendment}
            </button>
          )}
        </div>
        <table className="tbl">
          <tbody>
            <tr>
              <td>{D.quoteTab.initial(q.quote_number)}</td>
              <td className="m-hide doc">{dfmt(q.created_at)}</td>
              <td>
                <StateChip
                  state={
                    m.scopeId === q.id
                      ? chip(D.quoteTab.current, "collected")
                      : chip(D.quoteTab.replaced, "neutral")
                  }
                />
              </td>
              <td className="amt num">{tnd(q.total)}</td>
            </tr>
            {[...amendments].reverse().map((a) => (
              <tr key={a.id}>
                <td>{D.quoteTab.amendment(a.quote_number)}</td>
                <td className="m-hide doc">{dfmt(a.created_at)}</td>
                <td>
                  <StateChip
                    state={
                      a.id === m.scopeId
                        ? chip(D.quoteTab.current, "collected")
                        : a.archived_at
                          ? chip("Retiré", "neutral")
                          : a.status === "accepted"
                            ? QUOTE_STATE.superseded
                            : stateToken(QUOTE_STATE, a.status)
                    }
                  />
                </td>
                <td className="amt num">{tnd(a.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {acceptance?.evidence_path && (
          <>
            <div className="section-t">
              <h2>{D.quoteTab.evidence}</h2>
            </div>
            <button
              type="button"
              className="btn"
              onClick={async () => {
                try {
                  window.open(
                    await acceptanceEvidenceUrl(acceptance.evidence_path!),
                    "_blank",
                    "noopener",
                  );
                } catch (e) {
                  toast.error(errMsg(e) || D.quoteTab.evidenceMissing);
                }
              }}
            >
              <Paperclip className="i" aria-hidden="true" />
              {evidenceName || D.quoteTab.evidenceFile}
            </button>
          </>
        )}
      </>
    ),
    work: (
      <div className="grid-2">
        <div className="stack">
          <div className="mcard card-pad">
            <div className="card-h">
              <h2>{D.work.title}</h2>
              <StateChip state={neutral(stage ? STAGE_TEXT[stage] : "—")} />
            </div>
            {m.status !== "accepted" ? (
              <p className="muted" style={{ margin: 0 }}>
                {D.work.notAccepted}
              </p>
            ) : (
              <>
                <dl className="dl">
                  <div>
                    <dt>{D.work.progress}</dt>
                    <dd>{stage ? STAGE_TEXT[stage] : "—"}</dd>
                  </div>
                  <div>
                    <dt>{D.work.planned}</dt>
                    <dd>
                      {q.planned_installation_date
                        ? dfmt(q.planned_installation_date)
                        : D.work.notPlanned}
                    </dd>
                  </div>
                  {fulfilment && (
                    <div>
                      <dt>{D.work.fulfilment}</dt>
                      <dd>
                        {D.work.fulfilmentOn(
                          D.fulfilKinds[fulfilment.kind as keyof typeof D.fulfilKinds] ??
                            D.stage.done,
                          dfmt(fulfilment.business_date),
                        )}
                      </dd>
                    </div>
                  )}
                </dl>
                <div className="head-actions" style={{ marginTop: 14 }}>
                  {trackable && caps.canChangeWorkStatus && (
                    <button
                      type="button"
                      className="btn"
                      onClick={() => setDrawer({ kind: "track" })}
                    >
                      {D.work.update}
                    </button>
                  )}
                  {trackable && caps.canCompleteWork && (
                    <button
                      type="button"
                      className={stage === "planned" ? "btn btn-dark" : "btn"}
                      onClick={() => setDrawer({ kind: "fulfil" })}
                    >
                      <Hammer className="i" aria-hidden="true" />
                      {D.work.fulfil}
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
        <div className="mcard card-pad">
          <div className="card-h">
            <h2>{D.work.notes}</h2>
            {m.status === "accepted" && caps.canCreateDeliveryNote && (
              <button type="button" className="btn" onClick={() => setDrawer({ kind: "delivery" })}>
                <Plus className="i" aria-hidden="true" />
                {D.work.create}
              </button>
            )}
          </div>
          {notes.length ? (
            notes.map((b: Row) => (
              <Link
                key={b.id}
                to="/delivery-notes/$id"
                params={{ id: b.id }}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  padding: "10px 0",
                  borderBottom: "1px solid var(--line-2)",
                }}
              >
                <span>
                  {b.delivery_number}
                  <small className="muted" style={{ display: "block" }}>
                    {dfmt(b.delivery_date)}
                  </small>
                </span>
                <StateChip state={stateToken(DELIVERY_NOTE_STATE, b.status)} />
              </Link>
            ))
          ) : (
            <p className="muted" style={{ margin: 0 }}>
              {D.work.noNotes}
            </p>
          )}
        </div>
      </div>
    ),
    finance: (
      <div className="grid-2">
        <div className="stack">
          <div className="mcard card-pad">
            <div className="card-h">
              <h2>{D.finance.payments}</h2>
              <div className="head-actions">
                {money.refundable > 0 && can("refund.create") && (
                  <button type="button" className="btn" onClick={() => setRefundOpen(true)}>
                    {PAYMENTS_COPY.refundForm.cta}
                  </button>
                )}
                {m.obligation && can("followup.manage") && (
                  <button type="button" className="btn" onClick={() => setRelanceOpen(true)}>
                    <MessageCircle className="i" aria-hidden="true" />
                    {D.finance.relance}
                  </button>
                )}
                {/* Advances (record_quote_deposit) until the invoice is issued, then invoice payments. */}
                {m.status === "accepted" &&
                  caps.canRecordPayment &&
                  (m.finalIssued || caps.canRecordDeposit) && (
                    <button
                      type="button"
                      className="btn"
                      onClick={() =>
                        setPay({ open: true, kind: m.finalIssued ? "invoice" : "deposit" })
                      }
                    >
                      <Plus className="i" aria-hidden="true" />
                      {!m.finalIssued && money.advanceMissing > 0
                        ? D.finance.recordAdvance
                        : D.finance.recordPayment}
                    </button>
                  )}
              </div>
            </div>
            <PaymentRows
              payments={payments as never}
              onChanged={refresh}
              emptyText={D.finance.noPayments}
            />
            <RefundRows refunds={refunds} canManage={can("refund.complete")} onChanged={refresh} />
          </div>
        </div>
        <div className="stack">
          {moneyCard}
          {m.status === "accepted" && !m.archived && !m.cancelled && can("payment.record") && (
            <div className="mcard card-pad">
              <div className="card-h">
                <h2>{D.finance.deadlines}</h2>
              </div>
              <div className="form">
                <div className="row-2">
                  <div className="field">
                    <label htmlFor="advDue">{D.finance.advanceDue}</label>
                    <input
                      className="inp"
                      id="advDue"
                      type="date"
                      value={dueEdit?.advance ?? m.deadlines.advance_due_date ?? ""}
                      onChange={(e) =>
                        setDueEdit({
                          advance: e.target.value,
                          balance: dueEdit?.balance ?? m.deadlines.balance_due_date ?? "",
                        })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="balDue">{D.finance.balanceDue}</label>
                    <input
                      className="inp"
                      id="balDue"
                      type="date"
                      value={dueEdit?.balance ?? m.deadlines.balance_due_date ?? ""}
                      onChange={(e) =>
                        setDueEdit({
                          advance: dueEdit?.advance ?? m.deadlines.advance_due_date ?? "",
                          balance: e.target.value,
                        })
                      }
                    />
                  </div>
                </div>
                <span className="hint">{D.finance.deadlinesHint}</span>
              </div>
              {dueEdit && (
                <button
                  type="button"
                  className="btn"
                  style={{ marginTop: 12, width: "100%" }}
                  disabled={dueBusy}
                  onClick={async () => {
                    setDueBusy(true);
                    const ok = await run(
                      () =>
                        setQuotePaymentDeadlines({
                          quoteId: id,
                          advanceDueDate: dueEdit.advance || null,
                          balanceDueDate: dueEdit.balance || null,
                        }),
                      D.finance.deadlinesSaved,
                    );
                    setDueBusy(false);
                    if (ok) setDueEdit(null);
                  }}
                >
                  {D.finance.saveDeadlines}
                </button>
              )}
            </div>
          )}
          {m.status === "accepted" && !m.cancelled && can("job.cancel") && (
            <button type="button" className="btn" onClick={() => setCancelOpen(true)}>
              <Ban className="i" aria-hidden="true" />
              {PAYMENTS_COPY.cancelJob.menu}
            </button>
          )}
          <div className="mcard card-pad">
            <div className="card-h">
              <h2>{D.finance.invoice}</h2>
            </div>
            {invoice ? (
              <>
                <div className="mrow">
                  <span>{invoice.invoice_number || D.finance.draft}</span>
                  {m.invoiceState && <StateChip state={m.invoiceState} />}
                </div>
                <div className="mrow">
                  <span>{D.finance.rest}</span>
                  <b className="num">{tnd(money.uncovered + money.pending)}</b>
                </div>
                <Link
                  className="btn"
                  style={{ marginTop: 12, width: "100%" }}
                  to="/invoices/$id"
                  params={{ id: invoice.id }}
                >
                  {D.finance.openInvoice}
                </Link>
              </>
            ) : (
              <>
                <p className="muted" style={{ margin: "0 0 12px" }}>
                  {D.finance.noInvoice}
                </p>
                {(stage === "done" || stage === "settled") &&
                  caps.canCreateInvoice &&
                  can("invoice.draft") && (
                    <button
                      type="button"
                      className="btn btn-dark"
                      style={{ width: "100%" }}
                      onClick={prepareInvoice}
                    >
                      {D.finance.prepare}
                    </button>
                  )}
              </>
            )}
          </div>
        </div>
      </div>
    ),
  };

  const openAm = m.openAm;
  const target = drawer && "target" in drawer ? drawer.target : null;

  return (
    <>
      <div className="dhead">
        <div className="dtitle">
          <Logo name={name} lg />
          <div>
            <h1>{q.project_name || q.quote_number}</h1>
            <div className="meta">
              <span>
                {q.quote_number}
                {revisionLabel(m.revNo) && ` · ${revisionLabel(m.revNo)}`}
              </span>
              <StateChip state={stateChip} />
              <Link className="link" to="/customers/$id" params={{ id: q.customer_id }}>
                {name}
              </Link>
            </div>
          </div>
        </div>
        <div className="head-actions">
          {(m.status === "sent" || m.status === "follow_up") &&
            caps.canRejectQuote &&
            can("quote.reject") && (
              <button
                type="button"
                className="btn"
                onClick={() => setDrawer({ kind: "refuse", target: rootTarget })}
              >
                {D.refuse}
              </button>
            )}
          {m.status === "draft" && !m.archived && can("quote.offer") && (
            <button
              type="button"
              className="btn"
              disabled={!caps.canSendQuote}
              onClick={() => setDrawer({ kind: "send", target: rootTarget })}
            >
              <Send className="i" aria-hidden="true" />
              {D.send}
            </button>
          )}
          {n.allowed && (
            <button type="button" className="btn btn-dark" onClick={runNext}>
              {n.label}
            </button>
          )}
        </div>
      </div>
      <div className="steps" aria-label={D.steps}>
        {steps.map(([label, done], i) => (
          <div key={label} className={done ? "done" : i === now ? "now" : undefined}>
            {done ? (
              <CircleCheck className="i" aria-hidden="true" />
            ) : (
              <span className="dot" style={{ background: i === now ? "var(--ink)" : "#D4D4D4" }} />
            )}
            {label}
          </div>
        ))}
      </div>
      {m.cancelled && (
        <div className="banner warn" role="status">
          <Ban className="i" aria-hidden="true" />
          <div className="grow">
            <b>
              {PAYMENTS_COPY.cancelJob.banner(
                dfmt(q.cancellation_date),
                q.cancellation_reason ?? "",
              )}
            </b>{" "}
            {PAYMENTS_COPY.cancelJob.bannerRetained(tnd(q.retained_amount))}
          </div>
        </div>
      )}
      {openAm && (
        <div className="banner info">
          <GitBranch className="i" aria-hidden="true" />
          <div className="grow">
            <b>{D.amBanner(openAm.quote_number, openAm.status === "draft")}</b>
            {D.amBannerText(tnd(Number(openAm.total) - m.contract))}
          </div>
        </div>
      )}
      <BTabs
        label={D.title}
        items={[
          ["overview", D.tabs.overview],
          ["quote", D.tabs.quote],
          ["work", D.tabs.work],
          ["finance", D.tabs.finance, payments.length || null],
        ]}
        value={tab}
        onChange={setTab}
      />
      {body[tab]}

      <SendDrawer
        open={drawer?.kind === "send"}
        target={target}
        onClose={close}
        onWay={(way) => target && openWay(target, way)}
      />
      <SentDrawer
        open={drawer?.kind === "sent"}
        target={target}
        way={drawer?.kind === "sent" ? drawer.way : null}
        onClose={close}
        onNotYet={() => {
          close();
          toast(D.nothingRecorded);
        }}
        onConfirm={({ date, method }) =>
          drawer?.kind === "sent"
            ? confirmSent(drawer.target, method, date)
            : Promise.resolve(false)
        }
      />
      <AcceptDrawer
        open={drawer?.kind === "accept"}
        target={target}
        needsReconfirm={needsReconfirm}
        onClose={close}
        onSubmit={(v) => (target ? accept(target, v) : Promise.resolve(false))}
      />
      <RefuseDrawer
        open={drawer?.kind === "refuse"}
        target={target}
        onClose={close}
        onSubmit={(r) => (target ? refuse(target, r) : Promise.resolve(false))}
      />
      <ReviewDrawer
        open={drawer?.kind === "review"}
        amendmentId={drawer?.kind === "review" ? drawer.amendmentId : null}
        rootId={id}
        contract={m.contract}
        customer={customer}
        onClose={close}
        onWithdraw={(a) => setDrawer({ kind: "withdraw", ...a })}
        onSend={(t) => setDrawer({ kind: "send", target: t })}
        onAccept={(t) => setDrawer({ kind: "accept", target: t })}
        onRefuse={(t) => setDrawer({ kind: "refuse", target: t })}
      />
      <ConfirmDrawer
        open={drawer?.kind === "withdraw"}
        title={D.withdrawTitle}
        cancelLabel={D.withdrawKeep}
        okLabel={D.review.withdraw}
        danger
        onClose={close}
        onOk={() =>
          drawer?.kind === "withdraw"
            ? run(() => withdrawAmendment(drawer.id), D.withdrawToast)
            : undefined
        }
      >
        {drawer?.kind === "withdraw" && (
          <p style={{ margin: 0 }}>{D.withdrawText(drawer.number, drawer.sent, tnd(m.contract))}</p>
        )}
      </ConfirmDrawer>
      <ConfirmDrawer
        open={drawer?.kind === "amend"}
        title={D.amendTitle}
        okLabel={D.amendBtn}
        onClose={close}
        onOk={async () => {
          try {
            const newId = await createAmendment(id);
            toast(D.amendToast);
            refresh();
            nav({ to: "/quotes/$id/edit", params: { id: newId } });
            return true;
          } catch (e) {
            toast.error(errMsg(e));
            return false;
          }
        }}
      >
        <p style={{ margin: "0 0 12px" }}>{D.amendText}</p>
        <InfoBanner tone="info">{D.amendKeep(tnd(m.contract))}</InfoBanner>
      </ConfirmDrawer>
      <ConfirmDrawer
        open={drawer?.kind === "archive"}
        title={D.archiveTitle}
        okLabel={D.menu.archive}
        onClose={close}
        onOk={async () => {
          const ok = await run(() => archiveQuote(id), D.archiveToast);
          if (ok) nav({ to: "/quotes" });
          return ok;
        }}
      >
        <p style={{ margin: 0 }}>{D.archiveText(q.quote_number)}</p>
      </ConfirmDrawer>
      <ConfirmDrawer
        open={drawer?.kind === "blocked"}
        title={D.blockedTitle}
        cancelLabel={D.later}
        okLabel={D.openAmendment}
        onClose={close}
        onOk={() => {
          if (openAm) setDrawer({ kind: "review", amendmentId: openAm.id });
        }}
      >
        {openAm && (
          <InfoBanner tone="warn">
            <b>{D.blockedHead}</b>
            {D.blockedText(openAm.quote_number, tnd(openAm.total))}
          </InfoBanner>
        )}
      </ConfirmDrawer>
      <InvoiceDrawer
        open={drawer?.kind === "invoice"}
        contract={m.contract}
        collected={money.collected}
        defaultDue={defaultInvoiceDue({
          today: todayIso(),
          balanceDueDate: m.deadlines.balance_due_date,
          paymentTerms: data.company?.payment_terms,
        })}
        onClose={close}
        onSubmit={async (dueDate) => {
          try {
            const f = await createInvoiceFromQuote({ quoteId: id, dueDate });
            toast(D.invoiceToast);
            refresh();
            nav({ to: "/invoices/$id", params: { id: f.id } });
            return true;
          } catch (e) {
            toast.error(errMsg(e));
            return false;
          }
        }}
      />
      <TrackDrawer
        open={drawer?.kind === "track"}
        stage={trackStage}
        poseDate={q.planned_installation_date}
        onClose={close}
        onSubmit={({ stage: s, date }) => saveWork(s, date, STAGE_LABEL[s])}
      />
      <FulfilDrawer
        open={drawer?.kind === "fulfil"}
        onClose={close}
        onSubmit={({ kind, date, notes: text }) =>
          run(
            () => recordFulfilment({ rootQuoteId: id, kind, businessDate: date, notes: text }),
            D.fulfilToast,
          )
        }
      />
      <CreateDeliveryNoteDialog
        source={{ type: "quote", id }}
        companyId={cid}
        open={drawer?.kind === "delivery"}
        onOpenChange={(o) => !o && close()}
        defaultAddress={q.installation_address || c.address}
      />
      <RefundDialog
        quoteId={id}
        open={refundOpen}
        onOpenChange={setRefundOpen}
        onSuccess={refresh}
      />
      <CancelJobDialog
        quoteId={id}
        contract={m.contract}
        hasInvoice={!!invoice}
        openAmendment={!!m.openAm}
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        onDone={refresh}
      />
      <PaymentDialog
        deposit={
          pay.kind === "deposit"
            ? {
                quoteId: id,
                remaining: money.uncovered,
                total: m.contract,
                // D17.3: while the advance is the open obligation, prefill only its missing part.
                suggested: m.obligation?.kind === "advance" ? money.advanceMissing : undefined,
              }
            : undefined
        }
        invoice={
          pay.kind === "invoice" && invoice
            ? {
                id: invoice.id,
                total: Number(invoice.total || 0),
                paid: Number(invoice.paid || 0),
              }
            : undefined
        }
        open={pay.open}
        onOpenChange={(o) => setPay((p) => ({ ...p, open: o }))}
        onSuccess={refresh}
      />
      {relanceOpen && m.obligation && cid && (
        <RelanceDrawer
          open={relanceOpen}
          onOpenChange={setRelanceOpen}
          target={{
            quoteId: id,
            invoiceId: m.finalIssued ? (invoice?.id ?? null) : null,
            number: (m.finalIssued && invoice?.invoice_number) || q.quote_number,
            customer: {
              id: q.customer_id,
              name,
              address: c.address ?? null,
              phone: c.phone ?? null,
              whatsapp: c.whatsapp ?? null,
            },
            rest: Math.round(m.relanceRest * 1000) / 1000,
            dueDate: m.obligation.deadline,
            issuedAt: null,
            kind: m.finalIssued ? "invoice" : m.obligation.kind,
          }}
          latest={m.latestFollowUp}
          companyId={cid}
          companyName={data.company?.name ?? ""}
          canManage={can("followup.manage")}
          canRecord={can("contact.record")}
          onSaved={refresh}
        />
      )}
      <QuotePrintArea {...docProps} open={printing} onDone={() => setPrinting(false)} />
    </>
  );
}

// ---- Timeline (document_events) --------------------------------------------------------------

type EventItem = { id: string; at: string; what: string; detail: string; icon: LucideIcon };

const KIND: Record<string, string> = D.fulfilKinds;
const STAGES: Record<string, string> = {
  not_started: D.stage.start,
  materials_purchase: D.stage.prod,
  in_production: D.stage.prod,
  ready: D.stage.ready,
  installation_scheduled: D.stage.planned,
};

function eventItem(e: TimelineEvent, amendment: boolean): EventItem | null {
  const md = (e.metadata ?? {}) as Record<string, any>;
  const base = { id: e.id, at: e.created_at };
  const amount = md.amount != null ? `${tnd(md.amount)} TND` : "";
  switch (e.event_type) {
    case "quote_sent":
      return {
        ...base,
        what: D.ev.sent(amendment),
        detail: [METHOD_LABEL[md.method] ?? "", revisionLabel(md.revision_no)]
          .filter(Boolean)
          .join(" · "),
        icon: Send,
      };
    case "quote_accepted":
      return {
        ...base,
        what: D.ev.accepted(amendment),
        detail: METHOD_LABEL[md.method] ?? "",
        icon: CircleCheck,
      };
    case "quote_rejected":
      return { ...base, what: D.ev.refused(amendment), detail: e.reason ?? "", icon: CircleX };
    case "revision_started":
      return {
        ...base,
        what: D.ev.revision,
        detail: revisionLabel(md.next_revision_no),
        icon: FilePen,
      };
    case "work_status_updated":
      return {
        ...base,
        what: D.ev.work,
        detail:
          (STAGES[md.work_status] ?? "") +
          (md.work_status === "installation_scheduled" && md.planned_installation_date
            ? ` le ${dfmt(md.planned_installation_date)}`
            : ""),
        icon: Hammer,
      };
    case "fulfilment_recorded":
    case "work_completed":
      return { ...base, what: D.ev.completed, detail: KIND[md.kind] ?? "", icon: Hammer };
    case "amendment_withdrawn":
      return { ...base, what: D.ev.withdrawn, detail: md.quote_number ?? "", icon: GitBranch };
    case "draft_created":
      return { ...base, what: D.ev.invoiceDraft, detail: amount, icon: FileText };
    case "issued":
      return { ...base, what: D.ev.invoiceIssued, detail: md.invoice_number ?? "", icon: FileText };
    case "deposit_recorded":
      return { ...base, what: D.ev.advance, detail: amount, icon: Banknote };
    case "payment_collected":
      return {
        ...base,
        what: D.ev.collected,
        detail: [md.method ? methodLabel(md.method) : "", amount].filter(Boolean).join(" · "),
        icon: Banknote,
      };
    case "payment_rejected":
      return { ...base, what: D.ev.rejected, detail: e.reason ?? amount, icon: CircleX };
    case "payment_reversed":
    case "payment_voided":
      return { ...base, what: D.ev.corrected, detail: amount, icon: RotateCcw };
    case "overpayment_recorded":
      return {
        ...base,
        what: D.ev.overpayment,
        detail: md.overpayment != null ? `${tnd(md.overpayment)} TND` : "",
        icon: Banknote,
      };
    case "refund_recorded":
      return { ...base, what: D.ev.refundPlanned, detail: amount, icon: Banknote };
    case "refund_completed":
      return { ...base, what: D.ev.refunded, detail: amount, icon: Banknote };
    case "refund_cancelled":
      return { ...base, what: D.ev.refundCancelled, detail: md.reason ?? amount, icon: RotateCcw };
    case "job_cancelled":
      return { ...base, what: D.ev.cancelled, detail: md.reason ?? "", icon: Ban };
    default:
      return null;
  }
}
