import type { QuoteCapabilities } from "./quote-capabilities";
import type { QuoteStatus } from "./quote-status";

export type QuoteCommercialAction =
  | "edit"
  | "mark_sent"
  | "accept"
  | "reject"
  | "start_work"
  | "advance_work"
  | "create_delivery"
  | "create_invoice"
  | "record_payment"
  | "duplicate"
  | null;

export type RecommendedQuoteAction = {
  description: string;
  primary: QuoteCommercialAction;
  secondary?: QuoteCommercialAction;
};

export type QuoteSendValidationInput = {
  quoteStatus: string;
  archivedAt?: string | null;
  customerId?: string | null;
  total?: number | string | null;
  quoteLines: {
    quantity?: number | string | null;
    unit_price?: number | string | null;
    total?: number | string | null;
  }[];
};

export function canSendQuote(input: QuoteSendValidationInput) {
  if (input.quoteStatus !== "draft") return false;
  if (input.archivedAt) return false;
  if (!input.customerId) return false;
  if (Number(input.total || 0) <= 0) return false;

  return input.quoteLines.some(
    (line) =>
      Number(line.quantity || 0) > 0 &&
      Number(line.unit_price || 0) > 0 &&
      Number(line.total || 0) > 0,
  );
}

export function getRecommendedQuoteAction({
  quoteStatus,
  capabilities,
  operationalDescription,
}: {
  quoteStatus: QuoteStatus;
  capabilities: QuoteCapabilities;
  operationalDescription: string;
}): RecommendedQuoteAction {
  if (quoteStatus === "draft") {
    if (capabilities.canSendQuote) {
      return {
        description: "Envoyer le devis au client",
        primary: "mark_sent",
        secondary: capabilities.canEditQuote ? "edit" : undefined,
      };
    }

    return {
      description: "Finaliser le devis avant l'envoi",
      primary: capabilities.canEditQuote ? "edit" : null,
    };
  }

  if (quoteStatus === "sent" || quoteStatus === "follow_up") {
    return {
      description: "Enregistrer la décision du client",
      primary: capabilities.canAcceptQuote ? "accept" : null,
      secondary: capabilities.canRejectQuote ? "reject" : undefined,
    };
  }

  if (quoteStatus === "rejected") {
    return {
      description: "Aucune action commerciale requise",
      primary: capabilities.canDuplicateQuote ? "duplicate" : null,
    };
  }

  return {
    description: operationalDescription,
    primary: null,
  };
}
