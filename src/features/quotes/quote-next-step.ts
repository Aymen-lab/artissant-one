import { can, type ActionKey, type AppRole } from "@/shared/lib/permissions";
import { ago } from "@/shared/lib/format";
import { NEXT_STEP_TEXT } from "@/shared/lib/next-action";
import { QUOTE_STATE, stateToken, type StateToken } from "@/shared/lib/state-tokens";
import { normalizeWorkStatus, type QuoteWorkStatus } from "./quote-workflow";
import { QUOTE_DETAIL_COPY } from "./quotes.copy";

/** Prototype quoteStatus(): an open amendment shows instead of the quote state. */
export function quoteListState(
  q: { status: string; archived_at: string | null },
  amendment?: { status: string } | null,
): StateToken {
  if (q.archived_at) return QUOTE_STATE.archived;
  if (amendment)
    return {
      ...QUOTE_STATE.sent,
      label:
        amendment.status === "draft"
          ? QUOTE_DETAIL_COPY.amendmentState.draft
          : QUOTE_DETAIL_COPY.amendmentState.sent,
    };
  return stateToken(QUOTE_STATE, q.status);
}

// Prototype D.nextStep (design/full-ui/data.js) on real quote data: one next step per root quote,
// shared by the Devis list ("Action" column), the detail primary button and "Prochaine étape".
// Permissions mirror next-action.ts: a step the role may not run is returned with `allowed: false`
// and never replaced by a lower-priority one.

/** Prototype work stages of an accepted quote (D.STAGES), plus "settled" (Soldé). */
export type QuoteStage = "start" | "prod" | "ready" | "planned" | "done" | "invoiced" | "settled";

export function quoteStage(input: {
  status: string;
  workStatus?: string | null;
  /** An issued (fiscal) invoice exists. */
  hasInvoice: boolean;
  /** The quote settlement is complete (collected ≥ contract, nothing pending). */
  settled?: boolean;
}): QuoteStage | null {
  if (input.status !== "accepted") return null;
  const work = normalizeWorkStatus(input.workStatus);
  if (work === "completed")
    return input.settled ? "settled" : input.hasInvoice ? "invoiced" : "done";
  if (work === "in_production" || work === "materials_purchase") return "prod";
  if (work === "ready") return "ready";
  if (work === "installation_scheduled") return "planned";
  if (work === "cancelled") return null;
  return "start";
}

export type QuoteStepId =
  | "edit"
  | "accept"
  | "duplicate"
  | "open-amendment"
  | "open-invoice"
  | "pay-invoice"
  | "pay-advance"
  | "stage"
  | "plan"
  | "fulfil"
  | "prepare-invoice"
  | "refund"
  | "none";

const QUOTE_STEP_LABEL: Record<QuoteStepId, string> = {
  edit: "Continuer le devis",
  accept: "Enregistrer l'acceptation",
  duplicate: "Dupliquer le devis",
  "open-amendment": "Ouvrir l'avenant",
  "open-invoice": "Émettre la facture",
  "pay-invoice": "Encaisser",
  "pay-advance": "Enregistrer un acompte",
  stage: "Démarrer le travail",
  plan: "Planifier la pose",
  fulfil: "Enregistrer la réalisation",
  "prepare-invoice": "Préparer la facture finale",
  refund: "Rembourser le client",
  none: "Voir le devis",
};

const PERMISSION: Partial<Record<QuoteStepId, ActionKey>> = {
  edit: "quote.draft",
  accept: "quote.accept",
  duplicate: "quote.draft",
  "pay-invoice": "payment.record",
  "pay-advance": "payment.record",
  stage: "fulfilment.record",
  plan: "fulfilment.record",
  fulfil: "fulfilment.record",
  "prepare-invoice": "invoice.draft",
  refund: "refund.create",
};

export type QuoteNextStep = {
  id: QuoteStepId;
  label: string;
  /** False when the role may not run it: show the hint, no primary button. */
  allowed: boolean;
  amendmentId?: string;
  invoiceId?: string;
  /** Work status set by the "stage" step. */
  to?: QuoteWorkStatus;
};

export type QuoteNextStepInput = {
  status: string;
  archived?: boolean;
  workStatus?: string | null;
  openAmendmentId?: string | null;
  /** "draft" or "sent": names the avenant step. */
  openAmendmentStatus?: string | null;
  invoice?: { id: string; issue_state?: string | null; balance?: number | string | null } | null;
  /** Advance requested on the current scope (TTC). */
  advanceRequested?: number | null;
  /** Advances recorded and not rejected or corrected (collected + pending). */
  advanceRecorded?: number;
  /**
   * Quote settlement (quote-settlement.ts). When given, the payment steps follow it rather than
   * the invoice balance: pending cheques/traites are not "to collect".
   */
  uncovered?: number;
  settled?: boolean;
  /** Job cancelled with cancel_job (I2): only the refund of what is owed back remains. */
  cancelled?: boolean;
  /** Money still to pay back to the customer (quote-settlement `refundable`). */
  refundable?: number;
  role: AppRole | null;
};

function step(id: QuoteStepId, role: AppRole | null, extra: Partial<QuoteNextStep> = {}) {
  const perm = PERMISSION[id];
  return {
    id,
    label: extra.label ?? QUOTE_STEP_LABEL[id],
    allowed: id !== "none" && (!perm || can(perm, role)),
    ...extra,
  } satisfies QuoteNextStep;
}

export function quoteNextStep(input: QuoteNextStepInput): QuoteNextStep {
  const { role } = input;
  if (input.archived) return { ...step("none", role), allowed: false };
  if (input.status === "draft") return step("edit", role);
  if (input.status === "sent" || input.status === "follow_up") return step("accept", role);
  if (input.status !== "accepted") return step("duplicate", role);
  if (input.cancelled)
    return (input.refundable ?? 0) > 0
      ? step("refund", role)
      : { ...step("none", role), allowed: false };
  // I4: one entry for the avenant, named after what is left to do on it (draft: finish and send it,
  // sent: record the customer's answer). The drawer opens on the root page, no navigation.
  if (input.openAmendmentId)
    return step("open-amendment", role, {
      amendmentId: input.openAmendmentId,
      label: input.openAmendmentStatus === "draft" ? "Finaliser l'avenant" : "Réponse à l'avenant",
    });
  const f = input.invoice;
  if (f) {
    if (f.issue_state === "draft") return step("open-invoice", role, { invoiceId: f.id });
    if (Number(input.uncovered ?? f.balance ?? 0) > 0)
      return step("pay-invoice", role, { invoiceId: f.id });
    return step("open-invoice", role, { invoiceId: f.id, label: "Voir la facture" });
  }
  const stage = quoteStage({
    status: input.status,
    workStatus: input.workStatus,
    hasInvoice: false,
    settled: input.settled,
  });
  const req = Number(input.advanceRequested ?? 0);
  if (req > 0 && (input.advanceRecorded ?? 0) < req && stage === "start")
    return step("pay-advance", role);
  if (stage === "start") return step("stage", role, { to: "in_production" });
  if (stage === "prod") return step("stage", role, { to: "ready", label: "Marquer comme prêt" });
  if (stage === "ready") return step("plan", role);
  if (stage === "planned") return step("fulfil", role);
  // Realised without an issued invoice: "Facture à émettre", settled or not.
  if (stage === "done" || stage === "settled") return step("prepare-invoice", role);
  return { ...step("none", role), allowed: false };
}

/** "Prochaine étape" text (prototype nextHint), with the role and archive reasons of next-action.ts. */
export function quoteStepHint(
  n: QuoteNextStep,
  ctx: {
    archived?: boolean;
    sentBy?: string | null;
    sentDays?: number | null;
    advanceRequested?: string;
    fulfilment?: string | null;
    invoiceRest?: string;
    settled?: boolean;
  },
) {
  if (ctx.archived) return NEXT_STEP_TEXT.archived;
  if (!n.allowed && n.id !== "none") return NEXT_STEP_TEXT.roleLimited;
  switch (n.id) {
    case "edit":
      return "Le brouillon n'est pas encore envoyé au client.";
    case "accept":
      return ctx.sentBy
        ? `Envoyé par ${ctx.sentBy} ${ago(ctx.sentDays ?? 0)}. Enregistrez la réponse du client.`
        : "Enregistrez la réponse du client.";
    case "pay-advance":
      // D17.2: a recommended target, never a gate — production may start without it.
      return `Acompte demandé : ${ctx.advanceRequested} TND, conseillé avant la production.`;
    case "stage":
      return "Faites avancer le chantier quand l'étape est terminée.";
    case "plan":
      return "Le travail est prêt : fixez la date de pose avec le client.";
    case "fulfil":
      return "Une fois livré ou posé, enregistrez la réalisation pour préparer la facture.";
    case "prepare-invoice":
      return ctx.settled
        ? "Soldé. La facture finale reste à émettre."
        : `${ctx.fulfilment || "Réalisé"}. La facture finale peut être préparée.`;
    case "open-invoice":
      return ctx.settled ? "Soldé." : "La facture est prête à être vérifiée.";
    case "pay-invoice":
      return `Reste ${ctx.invoiceRest} TND à encaisser sur la facture.`;
    case "refund":
      return "Chantier annulé : remboursez au client ce qui n'est pas conservé.";
    case "open-amendment":
      return n.label === "Finaliser l'avenant"
        ? "Un avenant est en brouillon : vérifiez-le puis envoyez-le au client."
        : "Un avenant attend la réponse du client.";
    default:
      return "Aucune action requise.";
  }
}
