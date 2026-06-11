export const QUOTE_STATUSES = {
  draft: "Brouillon",
  sent: "Envoyé",
  follow_up: "Relance",
  accepted: "Accepté",
  rejected: "Refusé",
} as const;

export type QuoteStatus = keyof typeof QUOTE_STATUSES;

export const QUOTE_LIFECYCLE_STEPS = ["Brouillon", "Envoyé", "Accepté", "Facturé", "Payé"];
