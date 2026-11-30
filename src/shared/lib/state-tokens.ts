import {
  AlertTriangle,
  Ban,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  FilePen,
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

// T131: one state map (design-system §3, §9) for every commercial, payment, fulfilment,
// invoice and follow-up state. Every state carries a text label and an icon; colour is never the
// only carrier. Commercial and fulfilment states are neutral (FR-048). Money tones: collected =
// teal, pending = amber, fault = red (rejected / overdue only), blocked = dashed.

export type StateTone = "neutral" | "collected" | "pending" | "fault" | "blocked" | "void";

export type StateToken = {
  label: string;
  tone: StateTone;
  icon: LucideIcon;
};

/** Chip/badge classes per tone: full border plus tint, no side bars (§6). */
export const TONE_CLASSES: Record<StateTone, string> = {
  neutral: "border-line-strong bg-paper text-ink",
  collected: "border-teal bg-teal-soft text-teal-ink",
  pending: "border-amber bg-amber-soft text-amber-ink",
  fault: "border-red bg-red-soft text-red",
  blocked: "border-dashed border-line-strong bg-ground text-muted-foreground",
  void: "border-line bg-ground text-muted-foreground line-through",
};

/** Icon tile classes per tone (the 28 px leading state tile on rows). */
export const TONE_TILE_CLASSES: Record<StateTone, string> = {
  neutral: "bg-ground text-ink",
  collected: "bg-teal-soft text-teal-ink",
  pending: "bg-amber-soft text-amber-ink",
  fault: "bg-red-soft text-red",
  blocked: "border border-dashed border-line-strong bg-ground text-muted-foreground",
  void: "bg-ground text-muted-foreground",
};

const t = (label: string, tone: StateTone, icon: LucideIcon): StateToken => ({ label, tone, icon });

export const QUOTE_STATE = {
  draft: t("Brouillon", "neutral", PencilLine),
  sent: t("Envoyé", "neutral", Send),
  follow_up: t("Relancé", "neutral", MessageCircle),
  accepted: t("Accepté", "neutral", CheckCircle2),
  rejected: t("Refusé", "neutral", XCircle),
  superseded: t("Remplacé", "neutral", RotateCcw),
  archived: t("Archivé", "void", Package),
} as const satisfies Record<string, StateToken>;

export const QUOTE_TYPE_STATE = {
  amendment: t("Avenant", "neutral", FilePen),
  duplicate: t("Copie", "neutral", FileText),
} as const satisfies Record<string, StateToken>;

/** Display states of `getInvoiceDisplayStatus` (invoice-domain.ts). */
export const INVOICE_STATE = {
  draft: t("Brouillon", "neutral", PencilLine),
  issued: t("Émise", "neutral", FileText),
  sent: t("Envoyée", "neutral", Send),
  partially_paid: t("Paiement partiel", "neutral", Clock),
  paid: t("Payée", "collected", Check),
  overdue: t("En retard", "fault", AlertTriangle),
  cancelled: t("Annulée", "void", Ban),
  // Raw `invoices.status` values used by lists and the customer workspace
  unpaid: t("Non payée", "neutral", Circle),
  partial: t("Paiement partiel", "neutral", Clock),
  blocked: t("Facture bloquée", "blocked", Lock),
} as const satisfies Record<string, StateToken>;

/** Money instrument states (payments, advances, cheques, traites). */
export const PAYMENT_STATE = {
  collected: t("Encaissé", "collected", Check),
  pending: t("En attente", "pending", Clock),
  rejected: t("Rejeté", "fault", XOctagon),
  overdue: t("En retard", "fault", AlertTriangle),
  uncovered: t("Non couvert", "neutral", Circle),
  reversed: t("Annulé (correction)", "void", RotateCcw),
} as const satisfies Record<string, StateToken>;

/** Legacy production statuses (read-only after D11.2) and the launch fulfilment events. */
export const FULFILMENT_STATE = {
  not_started: t("À démarrer", "neutral", Circle),
  materials_purchase: t("Achat des matériaux", "neutral", Package),
  in_production: t("En production", "neutral", Hammer),
  ready: t("Prêt pour pose", "neutral", CheckCircle2),
  installation_scheduled: t("Pose planifiée", "neutral", Clock),
  completed: t("Terminé", "neutral", Check),
  cancelled: t("Annulé", "void", Ban),
  retired: t("Retiré", "neutral", Package),
  delivered: t("Livré", "neutral", Truck),
  installed: t("Posé", "neutral", Hammer),
} as const satisfies Record<string, StateToken>;

export const DELIVERY_NOTE_STATE = {
  draft: t("Brouillon", "neutral", PencilLine),
  delivered: t("Livré", "neutral", Truck),
  cancelled: t("Annulé", "void", Ban),
} as const satisfies Record<string, StateToken>;

export const FOLLOW_UP_STATE = {
  new: t("Nouveau", "neutral", Circle),
  waiting: t("En attente", "neutral", Clock),
  promise: t("Promesse", "neutral", MessageCircle),
  partial: t("Partiel", "neutral", Clock),
  escalated: t("Escaladé", "neutral", AlertTriangle),
  closed: t("Clôturé", "neutral", Check),
} as const satisfies Record<string, StateToken>;

/** Priority groups are neutral text with an icon (preview review §6a #15). */
export const PRIORITY_STATE = {
  high: t("Haute", "neutral", AlertTriangle),
  medium: t("Moyenne", "neutral", Clock),
  low: t("Basse", "neutral", Circle),
} as const satisfies Record<string, StateToken>;

export const CUSTOMER_STATE = {
  lead: t("Prospect", "neutral", Circle),
  active: t("Actif", "neutral", CheckCircle2),
  inactive: t("Inactif", "void", Ban),
} as const satisfies Record<string, StateToken>;

export const CUSTOMER_RISK_STATE = {
  low: t("Risque faible", "neutral", Circle),
  medium: t("Risque moyen", "neutral", Clock),
  high: t("Risque élevé", "neutral", AlertTriangle),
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

/** Labels only, for selects and filters. */
export function stateLabels<M extends Record<string, StateToken>>(map: M) {
  return Object.fromEntries(Object.entries(map).map(([key, token]) => [key, token.label])) as {
    [K in keyof M]: string;
  };
}
