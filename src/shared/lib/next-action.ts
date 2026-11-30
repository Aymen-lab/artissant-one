import type { QuoteCapabilities } from "@/features/quotes/quote-capabilities";
import { normalizeWorkStatus } from "@/features/quotes/quote-workflow";
import { can, type ActionKey, type AppRole } from "./permissions";

// T135 (R-17, UXR-002): the single source of the quote workspace's primary action. The header
// button and the "Prochaine étape" text both come from `nextStep()`, so they cannot disagree.
// The function is pure: callers pass the capabilities (quote-capabilities.ts) and the role.

export type NextActionId =
  | "continue_draft"
  | "offer"
  | "accept"
  | "duplicate"
  | "start_work"
  | "mark_ready"
  | "plan_installation"
  | "complete_work"
  | "create_invoice"
  | "collect_payment";

/** Which sheet or dialog the action opens; null when it navigates or acts directly. */
export type NextActionSheet =
  | "mark_sent"
  | "accept"
  | "plan_installation"
  | "complete_work"
  | "create_invoice";

export type NextAction = { id: NextActionId; label: string; sheet: NextActionSheet | null };

export const NEXT_ACTION_LABEL: Record<NextActionId, string> = {
  continue_draft: "Continuer le devis",
  offer: "Marquer comme envoyé",
  accept: "Accepter",
  duplicate: "Dupliquer le devis",
  start_work: "Démarrer le travail",
  mark_ready: "Marquer comme prêt",
  plan_installation: "Planifier la pose",
  complete_work: "Enregistrer la réalisation",
  create_invoice: "Préparer la facture finale",
  collect_payment: "Encaisser",
};

const SHEET: Record<NextActionId, NextActionSheet | null> = {
  continue_draft: null,
  offer: "mark_sent",
  accept: "accept",
  duplicate: null,
  start_work: null,
  mark_ready: null,
  plan_installation: "plan_installation",
  complete_work: "complete_work",
  create_invoice: "create_invoice",
  collect_payment: null,
};

/** The permission each action needs (contracts/authorization-matrix.md). */
export const NEXT_ACTION_PERMISSION: Record<NextActionId, ActionKey> = {
  continue_draft: "quote.draft",
  offer: "quote.offer",
  accept: "quote.accept",
  duplicate: "quote.draft",
  start_work: "fulfilment.record",
  mark_ready: "fulfilment.record",
  plan_installation: "fulfilment.record",
  complete_work: "fulfilment.record",
  create_invoice: "invoice.draft",
  collect_payment: "payment.record",
};

export type NextActionInput = {
  quoteStatus: string;
  workStatus?: string | null;
  hasInvoice: boolean;
  capabilities: QuoteCapabilities;
  role: AppRole | null;
};

function make(id: NextActionId): NextAction {
  return { id, label: NEXT_ACTION_LABEL[id], sheet: SHEET[id] };
}

/** Candidate actions in priority order for the current state; the first permitted one wins. */
function candidates({ quoteStatus, workStatus, hasInvoice, capabilities: c }: NextActionInput) {
  const list: [NextActionId, boolean][] = [];
  const work = normalizeWorkStatus(workStatus);
  if (quoteStatus === "draft") {
    list.push(["offer", c.canSendQuote], ["continue_draft", c.canEditQuote]);
  } else if (quoteStatus === "sent" || quoteStatus === "follow_up") {
    list.push(["accept", c.canAcceptQuote]);
  } else if (quoteStatus === "rejected") {
    list.push(["duplicate", c.canDuplicateQuote]);
  } else if (quoteStatus === "accepted") {
    if (work === "not_started") list.push(["start_work", c.canStartWork]);
    if (work === "in_production") list.push(["mark_ready", c.canChangeWorkStatus]);
    if (work === "ready") list.push(["plan_installation", c.canChangeWorkStatus]);
    if (work === "installation_scheduled") list.push(["complete_work", c.canCompleteWork]);
    if (work === "completed") list.push(["collect_payment", c.canRecordPayment]);
    if (!hasInvoice) list.push(["create_invoice", c.canCreateInvoice]);
  }
  return list;
}

/** Exactly one primary action or none; never one the state or the role forbids. */
export function nextAction(input: NextActionInput): NextAction | null {
  for (const [id, allowedByState] of candidates(input)) {
    if (!allowedByState) continue;
    // A forbidden role stops here rather than promoting a lower-priority action.
    if (!can(NEXT_ACTION_PERMISSION[id], input.role)) return null;
    return make(id);
  }
  return null;
}

export const NEXT_STEP_TEXT = {
  roleLimited: "La prochaine étape revient au propriétaire ou à un administrateur",
  draftIncomplete: "Compléter le devis avant l'envoi",
  rejected: "Aucune action commerciale requise",
  archived: "Devis archivé : consultation seule",
  waiting: "En attente de l'étape suivante",
} as const;

/**
 * The visible next step for the header. When there is a primary action, the text is its label;
 * otherwise it says why there is none. `fallback` is the operational description shown for
 * accepted jobs without an available action.
 */
export function nextStep(input: NextActionInput & { archived?: boolean; fallback?: string }): {
  action: NextAction | null;
  text: string;
} {
  const action = input.archived ? null : nextAction(input);
  if (action) return { action, text: action.label };
  if (input.archived) return { action, text: NEXT_STEP_TEXT.archived };
  const blockedByRole = candidates(input).some(
    ([id, allowed]) => allowed && !can(NEXT_ACTION_PERMISSION[id], input.role),
  );
  if (blockedByRole) return { action, text: NEXT_STEP_TEXT.roleLimited };
  if (input.quoteStatus === "draft") return { action, text: NEXT_STEP_TEXT.draftIncomplete };
  if (input.quoteStatus === "rejected") return { action, text: NEXT_STEP_TEXT.rejected };
  return { action, text: input.fallback ?? NEXT_STEP_TEXT.waiting };
}
