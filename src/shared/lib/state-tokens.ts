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

/** Status classes per tone (prototype `.st`): borderless tint, 6 px radius. */
export const TONE_CLASSES: Record<StateTone, string> = {
  neutral: "border-transparent bg-neutral-soft text-ink-2",
  info: "border-transparent bg-info-soft text-info",
  collected: "border-transparent bg-teal-soft text-teal",
  pending: "border-transparent bg-amber-soft text-amber-ink",
  fault: "border-transparent bg-red-soft text-red",
  blocked: "border-dashed border-[#D4D4D4] bg-transparent text-muted-foreground",
  void: "border-transparent bg-neutral-soft text-muted-foreground",
};

/** Icon tile classes per tone (the leading state tile on rows and timelines). */
export const TONE_TILE_CLASSES: Record<StateTone, string> = {
  neutral: "bg-neutral-soft text-ink-2",
  info: "bg-info-soft text-info",
  collected: "bg-teal-soft text-teal",
  pending: "bg-amber-soft text-amber-ink",
  fault: "bg-red-soft text-red",
  blocked: "border border-dashed border-[#D4D4D4] bg-paper text-muted-foreground",
  void: "bg-neutral-soft text-muted-foreground",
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

export const QUOTE_TYPE_STATE = {
  amendment: t("Avenant", "neutral", FilePen),
  duplicate: t("Copie", "neutral", FileText),
} as const satisfies Record<string, StateToken>;

/** Display states of `getInvoiceDisplayStatus` (invoice-domain.ts). */
export const INVOICE_STATE = {
  draft: t("Brouillon", "blocked", PencilLine),
  issued: t("Émise", "info", FileText),
  sent: t("Envoyée", "info", Send),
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
  uncovered: t("Non couvert", "neutral", Circle),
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
