// Home money block and ranked actions, a pure mirror of the prototype selectors
// (design/full-ui/data.js `money()` and `actions()`) over real rows. Only collected money is paid;
// pending cheques and traites cover an amount without being cash (FR-037, FR-039).
// Money owed is tracked per accepted root quote (quote-settlement.ts), not per invoice: the
// invoice is the fiscal document, issued independently of payment.
import { days, dfmt, revisionLabel } from "@/shared/lib/format";
import { methodLabel, normalizeMethod } from "@/features/payments/payment-states";
import {
  quoteObligation,
  quoteSettlement,
  type ObligationKind,
  type QuoteObligation,
  type QuoteSettlement,
} from "@/features/payments/quote-settlement";
import { roundTnd, subtractTnd, sumTnd } from "@/shared/lib/money";
import { FULFILMENT_STATE } from "@/shared/lib/state-tokens";
import type { FollowUpRow, FollowUpStatus } from "@/features/follow-ups/follow-ups.types";
import { FOLLOW_UP_STATUS_LABEL } from "@/features/follow-ups/follow-ups.copy";
import type {
  HomeCustomer,
  HomeData,
  HomeInvoice,
  HomePayment,
  HomeQuote,
} from "./dashboard.types";
import { DASHBOARD_COPY as C } from "./dashboard.copy";

export type ActionKind = "relance" | "cheque" | "rejet" | "decision" | "invoice" | "overpayment";
/** Prototype `.st` tones. */
export type Tone = "fault" | "pending" | "neutral" | "info" | "ok" | "ghost";
export type Bucket = "today" | "week" | "later";

/** Where "Ouvrir le dossier" (and the follow-up step) leads. */
export type ActionTarget =
  | { to: "/invoices/$id"; id: string }
  | { to: "/quotes/$id"; id: string; tab?: "overview" | "finance" };

/** The financial obligation behind a "relance" action (what the relance drawer records on). */
export type ActionObligation = QuoteObligation & {
  /** Root quote (null only for an invoice without a quote). */
  quoteId: string | null;
  invoiceId: string | null;
  /** Document shown in the relance: issued invoice number, else the quote number. */
  label: string;
};

/**
 * Daily queue groups (D06.6, D17.8):
 * - urgent: money already late or at risk today (overdue relance, broken promise, rejected or
 *   due cheque, money owed back to the customer);
 * - upcoming: something to do this week or blocking the next step (decision awaited, invoice to
 *   prepare or issue, dated relance or cheque within 7 days);
 * - routine: amounts "à encaisser" without deadline and later cheques.
 */
export type ActionGroup = "urgent" | "upcoming" | "routine";
const GROUP_ORDER: Record<ActionGroup, number> = { urgent: 0, upcoming: 1, routine: 2 };

export type HomeAction = {
  id: string;
  kind: ActionKind;
  rank: number;
  tone: Tone;
  title: string;
  customer: HomeCustomer;
  doc: string;
  detail: string;
  short: string;
  amount: number;
  cta: string;
  target: ActionTarget;
  /** Next follow-up date (ISO). */
  next: string;
  prio: [label: string, tone: Tone];
  follow: string;
  promise: string | null;
  bucket: Bucket;
  group: ActionGroup;
  /** No deadline and no planned follow-up date: show "Sans échéance", never `next` (a sort key). */
  undated: boolean;
  invoice?: HomeInvoice;
  payment?: HomePayment;
  quote?: HomeQuote;
  /** Latest logged follow-up of the obligation (by quote or invoice). */
  followUp?: FollowUpRow;
  obligation?: ActionObligation;
};

const addDays = (iso: string, n: number) => {
  const [y, m, d] = iso.split("-").map(Number);
  const x = new Date(Date.UTC(y, m - 1, d + n));
  return x.toISOString().slice(0, 10);
};

const noCustomer = (): HomeCustomer => ({
  id: "",
  name: C.actions.unknownCustomer,
  address: null,
  phone: null,
  whatsapp: null,
});

/** quote_fulfilments.kind → "Retiré" / "Livré" / "Posé". */
const FULFILMENT_KIND: Record<string, keyof typeof FULFILMENT_STATE | undefined> = {
  pickup: "retired",
  delivery: "delivered",
  installation: "installed",
};

const isTraite = (method: string | null) => normalizeMethod(method) === "traite";

/** "Chèque BIAT n° 0912337" (prototype `${p.method} ${p.bank} n° ${p.ref}`). */
function instrumentLabel(p: Pick<HomePayment, "method" | "bank" | "reference">) {
  return [methodLabel(p.method), p.bank, p.reference ? `n° ${p.reference}` : null]
    .filter(Boolean)
    .join(" ");
}

/** Pending instruments that cover an invoice without a loaded quote: its own, plus its quote's advances. */
function invoicePending(f: HomeInvoice, payments: HomePayment[]) {
  return sumTnd(
    payments
      .filter(
        (p) =>
          p.status === "pending" &&
          (p.invoiceId === f.id ||
            (!p.invoiceId &&
              !!f.quoteId &&
              p.quoteId === f.quoteId &&
              p.paymentType === "deposit")),
      )
      .map((p) => p.amount),
  );
}

function invoiceMoney(f: HomeInvoice, payments: HomePayment[]) {
  const rest = roundTnd(f.balance);
  const pending = Math.min(invoicePending(f, payments), rest);
  return { rest, pending, uncovered: Math.max(0, subtractTnd(rest, pending)) };
}

const isAcceptedRoot = (q: HomeQuote) => q.status === "accepted" && q.type !== "amendment";

/** An open rejet action: rejected, not marked handled and not replaced. */
const isOpenRejet = (p: HomePayment) => p.status === "rejected" && !p.handledAt && !p.replaced;

export type QuoteMoney = {
  q: HomeQuote;
  s: QuoteSettlement;
  o: QuoteObligation | null;
  fu?: FollowUpRow;
  /** Open rejected instruments of this quote (handled by their own "rejet" action). */
  rejectedOpen: number;
};

/**
 * Settlement and obligation of every accepted root quote. The follow-up history is merged by
 * quote_id OR invoice_id, so issuing the invoice keeps the obligation and its history.
 */
export function quoteMoneyList(d: HomeData, today: string): QuoteMoney[] {
  return d.quotes.filter(isAcceptedRoot).map((q) => {
    const invoiceId = q.invoice?.id ?? null;
    const fu = d.followUps.find(
      (f) => f.quote_id === q.id || (!!invoiceId && f.invoice_id === invoiceId),
    );
    const s = quoteSettlement({
      contract: q.contract,
      status: q.status,
      quoteType: q.type,
      advanceRequested: q.advanceRequested,
      payments: q.payments ?? (q.collected ? [{ amount: q.collected, status: "collected" }] : []),
      refunds: q.refunds,
      retained: q.retained ?? null,
      invoice: q.invoice
        ? {
            id: q.invoice.id,
            issue_state: q.invoice.issueState,
            due_date: q.invoice.dueDate,
            total: q.invoice.total,
          }
        : null,
    });
    const o = quoteObligation(s, {
      today,
      workStatus: q.workStatus,
      fulfilled: !!q.fulfilment,
      advanceDueDate: q.advanceDueDate,
      balanceDueDate: q.balanceDueDate,
      invoiceDueDate: q.invoice?.dueDate,
      promisedDate: fu?.promised_date,
    });
    const rejectedOpen = sumTnd(
      d.payments
        .filter(
          (p) =>
            isOpenRejet(p) && (p.quoteId === q.id || (!!invoiceId && p.invoiceId === invoiceId)),
        )
        .map((p) => p.amount),
    );
    return { q, s, o, fu, rejectedOpen };
  });
}

/** Facture à émettre: realised or settled root without any invoice (drafts have their own action). */
const needsInvoice = ({ q, s }: QuoteMoney) =>
  !s.cancelled &&
  s.fiscal === "none" &&
  !q.invoiced &&
  s.contract > 0 &&
  (q.workStatus === "completed" || s.settled);

/** Ranked actions for Home and Actions (prototype D.actions()). */
export function buildActions(d: HomeData, today: string): HomeAction[] {
  const A = C.actions;
  const O = A.obligation;
  const out: Omit<
    HomeAction,
    "next" | "prio" | "follow" | "promise" | "bucket" | "group" | "undated"
  >[] = [];
  const money = quoteMoneyList(d, today);
  const rootIds = new Set(money.map((x) => x.q.id));

  // One obligation per accepted root quote, keyed `q-<root>` so it survives the invoice issue.
  // Rule against double counting: rejected cheques/traites are inside `uncovered`, and their open
  // "rejet" action is the handling action. The obligation shows only the rest beyond them and is
  // omitted when the open rejections explain the whole amount.
  for (const { q, s, o, fu, rejectedOpen } of money) {
    // Trop-perçu (contract lowered below collected money) or the refundable part of a cancelled job:
    // a customer liability to regularise, never a collection reminder. Pending refunds already
    // reserve their part; nothing is refunded automatically.
    if (s.refundable > 0) {
      const R = s.cancelled ? A.cancelRefund : A.overpayment;
      out.push({
        id: `o-${q.id}`,
        kind: "overpayment",
        rank: 2,
        tone: "pending",
        title: R.title,
        customer: q.customer ?? noCustomer(),
        doc: q.number,
        detail: R.detail,
        short: R.short,
        amount: s.refundable,
        cta: R.cta,
        target: { to: "/quotes/$id", id: q.id, tab: "finance" },
        quote: q,
      });
    }
    if (!o) continue;
    const amount = Math.max(0, subtractTnd(o.due, rejectedOpen));
    if (amount <= 0) continue;
    const issued = s.fiscal === "issued" ? q.invoice : null;
    const late = o.deadline && o.overdue ? days(o.deadline, today) : 0;
    const title: Record<ObligationKind, string> = {
      advance: O.advance,
      promise: O.promise,
      balance: issued && o.overdue ? A.relance.title : O.balance,
    };
    const detail = o.overdue
      ? o.kind === "promise"
        ? O.promisedLate(dfmt(o.deadline), late)
        : A.relance.detail(dfmt(o.deadline), late)
      : o.deadline
        ? O.expected(dfmt(o.deadline))
        : O.noDeadline;
    const label = issued?.number ?? q.number;
    out.push({
      id: `q-${q.id}`,
      kind: "relance",
      rank: o.overdue ? 1 : 6,
      tone: o.overdue ? "fault" : "neutral",
      title: title[o.kind],
      customer: q.customer ?? noCustomer(),
      doc: label,
      detail,
      short: o.overdue ? A.relance.short(late) : o.deadline ? dfmt(o.deadline) : O.toCollect,
      amount,
      cta: A.relance.cta,
      target: issued
        ? { to: "/invoices/$id", id: issued.id }
        : { to: "/quotes/$id", id: q.id, tab: "finance" },
      invoice: issued ? d.invoices.find((f) => f.id === issued.id) : undefined,
      quote: q,
      followUp: fu,
      obligation: { ...o, quoteId: q.id, invoiceId: issued?.id ?? null, label },
    });
  }

  // Issued invoices without a loaded root quote keep the invoice relance (amount excludes pending).
  const fuByInvoice = new Map<string, FollowUpRow>();
  for (const f of d.followUps)
    if (f.invoice_id && !fuByInvoice.has(f.invoice_id)) fuByInvoice.set(f.invoice_id, f);
  for (const f of d.invoices) {
    if (f.quoteId && rootIds.has(f.quoteId)) continue;
    if (f.issueState !== "issued" || !f.dueDate || f.dueDate >= today || f.balance <= 0) continue;
    const { uncovered } = invoiceMoney(f, d.payments);
    if (uncovered <= 0) continue;
    const late = days(f.dueDate, today);
    out.push({
      id: `a-${f.id}`,
      kind: "relance",
      rank: 1,
      tone: "fault",
      title: A.relance.title,
      customer: f.customer ?? noCustomer(),
      doc: f.number ?? "—",
      detail: A.relance.detail(dfmt(f.dueDate), late),
      short: A.relance.short(late),
      amount: uncovered,
      cta: A.relance.cta,
      target: { to: "/invoices/$id", id: f.id },
      invoice: f,
      followUp: fuByInvoice.get(f.id),
      obligation: {
        kind: "balance",
        due: uncovered,
        pending: invoiceMoney(f, d.payments).pending,
        overdue: true,
        deadline: f.dueDate,
        quoteId: f.quoteId,
        invoiceId: f.id,
        label: f.number ?? "—",
      },
    });
  }

  const target = (p: HomePayment, tab?: "finance"): ActionTarget =>
    p.invoiceId
      ? { to: "/invoices/$id", id: p.invoiceId }
      : { to: "/quotes/$id", id: p.quoteId ?? "", tab };

  for (const p of d.payments) {
    if (p.status !== "pending") continue;
    const expected = p.expectedAt ?? today;
    const due = expected <= today;
    out.push({
      id: `a-${p.id}`,
      kind: "cheque",
      rank: due ? 2 : 6,
      tone: "pending",
      title: A.cheque.title(isTraite(p.method)),
      customer: p.customer ?? noCustomer(),
      doc: instrumentLabel(p),
      detail: due ? A.cheque.today : A.cheque.on(dfmt(expected)),
      short: due ? A.cheque.shortToday : dfmt(expected),
      amount: p.amount,
      cta: A.cheque.cta,
      target: target(p),
      payment: p,
    });
  }

  // A rejected cheque or traite puts money back to "non couvert": contact the customer until the
  // action is marked handled or a replacement payment is recorded (or the invoice is settled).
  const openInvoices = new Set(d.invoices.map((f) => f.id));
  for (const p of d.payments) {
    if (!isOpenRejet(p)) continue;
    if (p.invoiceId && !openInvoices.has(p.invoiceId)) continue;
    if (!p.invoiceId && !p.quoteId) continue;
    const traite = isTraite(p.method);
    out.push({
      id: `a-${p.id}`,
      kind: "rejet",
      rank: 1,
      tone: "fault",
      title: A.rejet.title(methodLabel(p.method), traite),
      customer: p.customer ?? noCustomer(),
      doc: instrumentLabel(p),
      detail: A.rejet.detail(traite, p.rejectionReason),
      short: A.rejet.short(traite),
      amount: p.amount,
      cta: A.rejet.cta,
      target: target(p, "finance"),
      payment: p,
    });
  }

  for (const q of d.quotes) {
    if (q.status !== "sent" && q.status !== "follow_up") continue;
    const am = q.type === "amendment";
    const sentOn = (q.revision?.on ?? q.createdAt).slice(0, 10);
    const n = Math.max(0, days(sentOn, today));
    const method = q.revision?.method ? (C.sentBy[q.revision.method] ?? null) : null;
    out.push({
      id: `a-${q.id}`,
      kind: "decision",
      rank: am ? 4 : 3,
      tone: "neutral",
      title: am ? A.decision.amendmentTitle : A.decision.title,
      customer: q.customer ?? noCustomer(),
      doc:
        q.number +
        (am
          ? A.decision.amendment
          : q.revision && q.revision.no > 1
            ? ` · ${revisionLabel(q.revision.no)}`
            : ""),
      detail: A.decision.detail(method, n),
      short: A.decision.short(n),
      amount: q.total,
      cta: am ? A.decision.amendmentCta : A.decision.cta,
      target: { to: "/quotes/$id", id: am && q.parentId ? q.parentId : q.id, tab: "overview" },
      quote: {
        ...q,
        revision: q.revision ? { ...q.revision, on: sentOn } : { no: 1, on: sentOn, method: null },
      },
    });
  }

  // Facture à émettre: a separate action, independent of payment.
  for (const x of money) {
    if (!needsInvoice(x)) continue;
    const { q } = x;
    const kind = q.fulfilment ? FULFILMENT_KIND[q.fulfilment.kind] : undefined;
    const how = kind ? FULFILMENT_STATE[kind].label : A.prepare.done;
    const realised = q.workStatus === "completed";
    out.push({
      id: `a-${q.id}`,
      kind: "invoice",
      rank: 5,
      tone: "neutral",
      title: A.prepare.title,
      customer: q.customer ?? noCustomer(),
      doc: q.number,
      detail: realised ? A.prepare.detail(how, dfmt(q.fulfilment?.date)) : A.prepare.settled,
      short: realised ? A.prepare.done : A.prepare.settled,
      amount: q.contract,
      cta: A.prepare.cta,
      target: { to: "/quotes/$id", id: q.id, tab: "finance" },
      quote: q,
    });
  }

  for (const f of d.invoices) {
    if (f.issueState !== "draft") continue;
    out.push({
      id: `a-${f.id}`,
      kind: "invoice",
      rank: 5,
      tone: "neutral",
      title: A.issue.title,
      customer: f.customer ?? noCustomer(),
      doc: A.issue.doc(f.quoteNumber ?? "—"),
      detail: A.issue.detail,
      short: A.issue.short,
      amount: f.total,
      cta: A.issue.cta,
      target: { to: "/invoices/$id", id: f.id },
      invoice: f,
    });
  }

  // Follow-up fields: priority, follow-up status, next date and when-bucket.
  const week = addDays(today, 7);
  return (
    out
      .map((a): HomeAction => {
        const fu = a.followUp;
        const toCollect = a.kind === "relance" && a.obligation?.overdue === false;
        const next =
          a.kind === "relance"
            ? toCollect
              ? (fu?.next_action_date ?? a.obligation?.deadline ?? week)
              : fu?.next_action_date && fu.next_action_date > today
                ? fu.next_action_date
                : today
            : a.kind === "cheque"
              ? (a.payment?.expectedAt ?? today)
              : a.kind === "decision"
                ? (() => {
                    const x = addDays(a.quote?.revision?.on ?? today, 7);
                    return x < today ? today : x;
                  })()
                : today;
        // An amount "à encaisser" with neither a deadline nor a planned follow-up date is routine
        // ("Plus tard", D17.12); its `next` only defaults to a week out for sorting.
        const undated = toCollect && !a.obligation?.deadline && !fu?.next_action_date;
        const group: ActionGroup =
          (a.kind === "relance" && !toCollect) ||
          a.kind === "rejet" ||
          a.kind === "overpayment" ||
          (a.kind === "cheque" && next <= today)
            ? "urgent"
            : a.kind === "decision" || a.kind === "invoice" || (!undated && next <= week)
              ? "upcoming"
              : "routine";
        // Priority is the group, so the two can never disagree.
        const prio: HomeAction["prio"] =
          group === "urgent"
            ? [A.prio.high, "fault"]
            : group === "upcoming"
              ? [A.prio.medium, "pending"]
              : [A.prio.low, "neutral"];
        const follow =
          a.kind === "relance"
            ? (FOLLOW_UP_STATUS_LABEL[(fu?.status as FollowUpStatus) ?? "new"] ??
              FOLLOW_UP_STATUS_LABEL.new)
            : a.kind === "decision"
              ? A.follow.decision
              : a.kind === "cheque"
                ? A.follow.cheque
                : a.kind === "rejet"
                  ? A.follow.rejet
                  : A.follow.todo;
        return {
          ...a,
          next,
          prio,
          follow,
          promise: a.kind === "relance" ? (fu?.promised_date ?? null) : null,
          bucket: next <= today ? "today" : next <= week ? "week" : "later",
          group,
          undated,
        };
      })
      // Urgent first, then by rank, then the earliest date, then the largest amount.
      .sort(
        (a, b) =>
          GROUP_ORDER[a.group] - GROUP_ORDER[b.group] ||
          a.rank - b.rank ||
          a.next.localeCompare(b.next) ||
          b.amount - a.amount,
      )
  );
}

export type CashMonth = { m: string; v: number; current?: boolean };

export type HomeMoney = {
  collected: number;
  prevMonth: string;
  prev: number;
  pending: number;
  pendingCount: number;
  overdue: number;
  overduePending: number;
  overdueCount: number;
  lateUncovered: number;
  notDue: number;
  toInvoice: number;
  toInvoiceCount: number;
  cash: CashMonth[];
};

/**
 * One money selector for Home and Actions (prototype D.money()), from the same quote settlement
 * and obligations as the actions: "En retard" is the full remaining amount (uncovered + pending)
 * of overdue obligations; the bar splits it so the parts add up to "Reste à payer".
 */
export function buildMoney(d: HomeData, today: string): HomeMoney {
  const [y, m] = today.split("-").map(Number);
  const cash: CashMonth[] = [];
  for (let i = 5; i >= 0; i--) {
    const at = new Date(y, m - 1 - i, 1);
    const key = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}`;
    cash.push({
      m: C.months[at.getMonth()],
      v: subtractTnd(
        sumTnd(d.collected.filter((p) => p.at.startsWith(key)).map((p) => p.amount)),
        sumTnd((d.refunded ?? []).filter((r) => r.at.startsWith(key)).map((r) => r.amount)),
      ),
      ...(i === 0 ? { current: true } : {}),
    });
  }
  const pend = d.payments.filter((p) => p.status === "pending");
  const money = quoteMoneyList(d, today);
  const rootIds = new Set(money.map((x) => x.q.id));
  // "Pas encore échu" is every uncovered amount of the accepted contracts that is not overdue
  // (balance during the work included), so "Reste à payer" = contract − collected, as for Clients.
  const notDue: number[] = [];
  const late: QuoteObligation[] = [];
  for (const { s, o } of money) {
    if (o?.overdue) {
      late.push(o);
      notDue.push(subtractTnd(s.uncovered, o.due));
    } else notDue.push(s.uncovered);
  }
  // Issued invoices without a loaded root quote (same fallback as the actions).
  for (const f of d.invoices) {
    if (f.quoteId && rootIds.has(f.quoteId)) continue;
    if (f.issueState !== "issued" || f.balance <= 0) continue;
    const im = invoiceMoney(f, d.payments);
    if (f.dueDate && f.dueDate < today)
      late.push({
        kind: "balance",
        due: im.uncovered,
        pending: im.pending,
        overdue: true,
        deadline: f.dueDate,
      });
    else notDue.push(im.uncovered);
  }
  const toInv = money.filter(needsInvoice);
  const last = cash[4];
  return {
    collected: cash[5].v,
    prevMonth: last.m,
    prev: last.v,
    pending: sumTnd(pend.map((p) => p.amount)),
    pendingCount: pend.length,
    overdue: sumTnd(late.map((o) => sumTnd([o.due, o.pending]))),
    overduePending: sumTnd(late.map((o) => o.pending)),
    overdueCount: late.length,
    lateUncovered: sumTnd(late.map((o) => o.due)),
    notDue: sumTnd(notDue),
    toInvoice: sumTnd(toInv.map(({ s }) => Math.max(0, subtractTnd(s.contract, s.collected)))),
    toInvoiceCount: toInv.length,
    cash,
  };
}
