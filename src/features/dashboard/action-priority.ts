// Home / Actions ranking (FR-067, FR-068, T106). The obligations come from `v_obligations` (one row per
// obligation_key); this module only groups and orders them.
export type ObligationKind =
  | "invoice_uncovered"
  | "payment_collection"
  | "payment_rejected"
  | "refund_pending"
  | "overpayment"
  | "quote_response"
  | "amendment_resolution"
  | "fulfilment"
  | "invoicing"
  | "fiscal_readiness";

export type Obligation = {
  key: string;
  kind: ObligationKind;
  amount: number;
  /** Due date (invoice), expected collection date (instrument) or follow-up date, ISO yyyy-mm-dd. */
  dueDate: string | null;
  /** Blocks a downstream step (final invoice, issuance, collection). */
  isBlocker: boolean;
};

export type ActionGroup = "urgent" | "upcoming" | "routine";

export const UPCOMING_WINDOW_DAYS = 7;

const FINANCIAL: readonly ObligationKind[] = [
  "invoice_uncovered",
  "payment_collection",
  "payment_rejected",
  "refund_pending",
  "overpayment",
];
const REFUND_LIABILITY: readonly ObligationKind[] = [
  "refund_pending",
  "overpayment",
  "payment_rejected",
];

const dayNumber = (iso: string) =>
  Math.floor(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / 86_400_000);

/**
 * Urgent: overdue financial obligations, pending refund liabilities (including a rejected instrument
 * to replace) and workflow blockers. Upcoming: due within the next seven days. Routine: the rest.
 */
export function actionGroup(obligation: Obligation, today: string): ActionGroup {
  const due = obligation.dueDate ? dayNumber(obligation.dueDate) - dayNumber(today) : null;
  if (obligation.isBlocker) return "urgent";
  if (REFUND_LIABILITY.includes(obligation.kind)) return "urgent";
  if (FINANCIAL.includes(obligation.kind) && due !== null && due < 0) return "urgent";
  if (due !== null && due <= UPCOMING_WINDOW_DAYS) return "upcoming";
  return "routine";
}

/** Within a group: blockers first, then higher financial impact, then earlier due dates. */
export function compareActions(a: Obligation, b: Obligation): number {
  if (a.isBlocker !== b.isBlocker) return a.isBlocker ? -1 : 1;
  if (a.amount !== b.amount) return b.amount - a.amount;
  if (a.dueDate !== b.dueDate) {
    if (!a.dueDate) return 1;
    if (!b.dueDate) return -1;
    return a.dueDate < b.dueDate ? -1 : 1;
  }
  return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
}

export type RankedActions = Record<ActionGroup, Obligation[]>;

/** One action per obligation key (FR-068); duplicates keep the first occurrence. */
export function rankActions(obligations: Obligation[], today: string): RankedActions {
  const seen = new Set<string>();
  const ranked: RankedActions = { urgent: [], upcoming: [], routine: [] };
  for (const obligation of obligations) {
    if (seen.has(obligation.key)) continue;
    seen.add(obligation.key);
    ranked[actionGroup(obligation, today)].push(obligation);
  }
  for (const group of Object.values(ranked)) group.sort(compareActions);
  return ranked;
}
