// Home money block and ranked actions, a pure mirror of the prototype selectors
// (design/full-ui/data.js `money()` and `actions()`) over real rows. Only collected money is paid;
// pending cheques and traites cover an amount without being cash (FR-037, FR-039).
import { days, dfmt } from "@/shared/bplus";
import { methodLabel, normalizeMethod } from "@/features/payments/payment-states";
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

export type ActionKind = "relance" | "cheque" | "rejet" | "decision" | "invoice";
/** Prototype `.st` tones. */
export type Tone = "fault" | "pending" | "neutral" | "info" | "ok" | "ghost";
export type Bucket = "today" | "week" | "later";

/** Where "Ouvrir le dossier" (and the follow-up step) leads. */
export type ActionTarget =
  | { to: "/invoices/$id"; id: string }
  | { to: "/quotes/$id"; id: string; tab?: "overview" | "finance" };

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
  invoice?: HomeInvoice;
  payment?: HomePayment;
  quote?: HomeQuote;
  /** Latest logged follow-up of the invoice (relance). */
  followUp?: FollowUpRow;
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
export function instrumentLabel(p: Pick<HomePayment, "method" | "bank" | "reference">) {
  return [methodLabel(p.method), p.bank, p.reference ? `n° ${p.reference}` : null]
    .filter(Boolean)
    .join(" ");
}

/** Pending instruments that cover an invoice: its own, plus advances on its quote. */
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

const isDoneUninvoiced = (q: HomeQuote) =>
  q.status === "accepted" && q.type !== "amendment" && q.workStatus === "completed" && !q.invoiced;

/** Latest follow-up per invoice (the log is newest first). */
function latestByInvoice(followUps: FollowUpRow[]) {
  const map = new Map<string, FollowUpRow>();
  for (const f of followUps) if (f.invoice_id && !map.has(f.invoice_id)) map.set(f.invoice_id, f);
  return map;
}

/** Ranked actions for Home and Actions (prototype D.actions()). */
export function buildActions(d: HomeData, today: string): HomeAction[] {
  const A = C.actions;
  const out: Omit<HomeAction, "next" | "prio" | "follow" | "promise" | "bucket">[] = [];
  const fuByInvoice = latestByInvoice(d.followUps);

  for (const f of d.invoices) {
    if (f.issueState !== "issued" || !f.dueDate || f.dueDate >= today || f.balance <= 0) continue;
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
      amount: f.balance,
      cta: A.relance.cta,
      target: { to: "/invoices/$id", id: f.id },
      invoice: f,
      followUp: fuByInvoice.get(f.id),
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
    if (p.status !== "rejected" || p.handledAt || p.replaced) continue;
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
        (am ? A.decision.amendment : q.revision && q.revision.no > 1 ? ` · R${q.revision.no}` : ""),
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

  for (const q of d.quotes) {
    if (!isDoneUninvoiced(q)) continue;
    const kind = q.fulfilment ? FULFILMENT_KIND[q.fulfilment.kind] : undefined;
    const how = kind ? FULFILMENT_STATE[kind].label : A.prepare.done;
    out.push({
      id: `a-${q.id}`,
      kind: "invoice",
      rank: 5,
      tone: "neutral",
      title: A.prepare.title,
      customer: q.customer ?? noCustomer(),
      doc: q.number,
      detail: A.prepare.detail(how, dfmt(q.fulfilment?.date)),
      short: A.prepare.done,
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
  return out
    .map((a): HomeAction => {
      const fu = a.followUp;
      const next =
        a.kind === "relance"
          ? fu?.next_action_date && fu.next_action_date > today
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
      const prio: HomeAction["prio"] =
        a.kind === "relance" || a.kind === "rejet" || (a.kind === "cheque" && next <= today)
          ? [A.prio.high, "fault"]
          : a.kind === "cheque"
            ? [A.prio.low, "neutral"]
            : [A.prio.medium, "pending"];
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
      };
    })
    .sort((a, b) => a.rank - b.rank);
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
 * One money selector for Home and Actions (prototype D.money()): "En retard" is always the full
 * remaining amount of overdue invoices; the bar splits it so the parts add up to "Reste à payer".
 */
export function buildMoney(d: HomeData, today: string): HomeMoney {
  const [y, m] = today.split("-").map(Number);
  const cash: CashMonth[] = [];
  for (let i = 5; i >= 0; i--) {
    const at = new Date(y, m - 1 - i, 1);
    const key = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}`;
    cash.push({
      m: C.months[at.getMonth()],
      v: sumTnd(d.collected.filter((p) => p.at.startsWith(key)).map((p) => p.amount)),
      ...(i === 0 ? { current: true } : {}),
    });
  }
  const pend = d.payments.filter((p) => p.status === "pending");
  const issued = d.invoices
    .filter((f) => f.issueState === "issued" && f.balance > 0)
    .map((f) => ({ f, m: invoiceMoney(f, d.payments) }));
  const late = issued.filter((x) => !!x.f.dueDate && x.f.dueDate < today);
  const toInv = d.quotes.filter(isDoneUninvoiced);
  const last = cash[4];
  return {
    collected: cash[5].v,
    prevMonth: last.m,
    prev: last.v,
    pending: sumTnd(pend.map((p) => p.amount)),
    pendingCount: pend.length,
    overdue: sumTnd(late.map((x) => x.m.rest)),
    overduePending: sumTnd(late.map((x) => x.m.pending)),
    overdueCount: late.length,
    lateUncovered: sumTnd(late.map((x) => x.m.uncovered)),
    notDue: sumTnd(
      issued.filter((x) => !x.f.dueDate || x.f.dueDate >= today).map((x) => x.m.uncovered),
    ),
    toInvoice: sumTnd(toInv.map((q) => Math.max(0, subtractTnd(q.contract, q.collected)))),
    toInvoiceCount: toInv.length,
    cash,
  };
}
