import {
  AlertTriangle,
  Ban,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  FileText,
  Hammer,
  Lock,
  MessageCircle,
  Package,
  PencilLine,
  RotateCcw,
  Send,
  Truck,
  XCircle,
  XOctagon,
  type LucideIcon,
} from "lucide-react";

// T131: one state map for every commercial, payment, fulfilment, invoice and follow-up state.
// Every state carries a text label; colour is never the only carrier. Tones follow the B+
// prototype (design/full-ui/data.js): collected = green, pending = amber, fault = red,
// info = blue (sent), blocked = dashed ghost (drafts), neutral = grey.

export type StateTone = "neutral" | "info" | "collected" | "pending" | "fault" | "blocked" | "void";

export type StateToken = {
  label: string;
  tone: StateTone;
  icon: LucideIcon;
};

const t = (label: string, tone: StateTone, icon: LucideIcon): StateToken => ({ label, tone, icon });

export const QUOTE_STATE = {
  draft: t("Brouillon", "blocked", PencilLine),
  sent: t("Envoyé", "info", Send),
  follow_up: t("Relancé", "info", MessageCircle),
  accepted: t("Accepté", "collected", CheckCircle2),
  rejected: t("Refusé", "neutral", XCircle),
  superseded: t("Remplacé", "neutral", RotateCcw),
  archived: t("Archivé", "neutral", Package),
} as const satisfies Record<string, StateToken>;

/** Display states of `getInvoiceDisplayStatus` (invoice-domain.ts). */
export const INVOICE_STATE = {
  draft: t("Brouillon", "blocked", PencilLine),
  issued: t("Émise", "info", FileText),
  // No sending is recorded for an invoice: an issued, unpaid invoice reads "Émise" (I5).
  sent: t("Émise", "info", FileText),
  partially_paid: t("Paiement partiel", "pending", Clock),
  paid: t("Payée", "collected", Check),
  overdue: t("En retard", "fault", AlertTriangle),
  cancelled: t("Annulée", "neutral", Ban),
  // Raw `invoices.status` values used by lists and the customer workspace
  unpaid: t("Non payée", "info", Circle),
  partial: t("Paiement partiel", "pending", Clock),
  blocked: t("Facture bloquée", "blocked", Lock),
} as const satisfies Record<string, StateToken>;

/** Money instrument states (payments, advances, cheques, traites). */
export const PAYMENT_STATE = {
  collected: t("Encaissé", "collected", Check),
  pending: t("En attente", "pending", Clock),
  rejected: t("Rejeté", "fault", XOctagon),
  overdue: t("En retard", "fault", AlertTriangle),
  uncovered: t("Reste à encaisser", "neutral", Circle),
  voided: t("Corrigé", "neutral", RotateCcw),
  reversed: t("Corrigé", "neutral", RotateCcw),
} as const satisfies Record<string, StateToken>;

/** Legacy production statuses (read-only after D11.2) and the launch fulfilment events. */
export const FULFILMENT_STATE = {
  not_started: t("À démarrer", "neutral", Circle),
  materials_purchase: t("Achat des matériaux", "neutral", Package),
  in_production: t("En production", "neutral", Hammer),
  ready: t("Prêt", "neutral", CheckCircle2),
  installation_scheduled: t("Pose prévue", "info", Clock),
  completed: t("Réalisé", "collected", Check),
  cancelled: t("Annulé", "void", Ban),
  retired: t("Retiré", "neutral", Package),
  delivered: t("Livré", "neutral", Truck),
  installed: t("Posé", "neutral", Hammer),
} as const satisfies Record<string, StateToken>;

export const DELIVERY_NOTE_STATE = {
  draft: t("Brouillon", "blocked", PencilLine),
  delivered: t("Livré", "collected", Truck),
  cancelled: t("Annulé", "neutral", Ban),
} as const satisfies Record<string, StateToken>;

export const FOLLOW_UP_STATE = {
  new: t("Nouveau", "neutral", Circle),
  waiting: t("En attente", "neutral", Clock),
  promise: t("Promesse", "neutral", MessageCircle),
  partial: t("Partiel", "neutral", Clock),
  escalated: t("Escaladé", "neutral", AlertTriangle),
  closed: t("Clôturé", "neutral", Check),
} as const satisfies Record<string, StateToken>;

export const CUSTOMER_STATE = {
  lead: t("Prospect", "neutral", Circle),
  active: t("Actif", "neutral", CheckCircle2),
  inactive: t("Inactif", "void", Ban),
} as const satisfies Record<string, StateToken>;

/** Platform subscription status (`subscription_status_at`, decision D15.3). */
export const SUBSCRIPTION_STATE = {
  trialing: t("Essai", "info", Clock),
  active: t("Actif", "collected", CheckCircle2),
  past_due: t("Paiement attendu", "pending", AlertTriangle),
  expired: t("Expiré", "fault", XCircle),
  cancelled: t("Résilié", "void", Ban),
  suspended: t("Suspendu", "fault", Lock),
  complimentary: t("Offert", "neutral", Check),
} as const satisfies Record<string, StateToken>;

/** Platform subscription payments: declared, confirmed by the operator, or closed. */
export const SUBSCRIPTION_PAYMENT_STATE = {
  pending: t("En attente de confirmation", "pending", Clock),
  confirmed: t("Confirmé", "collected", CheckCircle2),
  rejected: t("Refusé", "fault", XCircle),
  cancelled: t("Retiré", "void", Ban),
  reversed: t("Annulé par correction", "void", RotateCcw),
} as const satisfies Record<string, StateToken>;

const UNKNOWN: StateToken = t("Inconnu", "neutral", Circle);

/** Look up a state token with a neutral fallback that still shows the raw value. */
export function stateToken<M extends Record<string, StateToken>>(
  map: M,
  key: string | null | undefined,
): StateToken {
  if (key && key in map) return map[key as keyof M];
  return key ? { ...UNKNOWN, label: key } : UNKNOWN;
}
