import { normalizeWorkStatus } from "./quote-workflow";

export type QuoteCapabilityInput = {
  quoteStatus: string;
  workStatus?: string | null;
  archivedAt?: string | null;
  hasInvoice: boolean;
  invoiceStatus?: string | null;
  invoiceBalance?: number | string | null;
  hasPhone?: boolean;
  readyToSend?: boolean;
};

export type QuoteCapabilities = ReturnType<typeof getQuoteCapabilities>;

export function getQuoteCapabilities(input: QuoteCapabilityInput) {
  const archived = Boolean(input.archivedAt);
  const accepted = input.quoteStatus === "accepted";
  const draft = input.quoteStatus === "draft";
  const sent = input.quoteStatus === "sent" || input.quoteStatus === "follow_up";
  const rejected = input.quoteStatus === "rejected";
  const workStatus = normalizeWorkStatus(input.workStatus);
  const invoiceBalance = Number(input.invoiceBalance || 0);
  const invoicePaid = input.invoiceStatus === "paid" || (input.hasInvoice && invoiceBalance <= 0);

  return {
    canEditQuote: !archived && !accepted && !input.hasInvoice,
    canSendQuote: !archived && draft && Boolean(input.readyToSend),
    canMarkSent: !archived && draft && Boolean(input.readyToSend),
    canAcceptQuote: !archived && sent,
    canRejectQuote: !archived && sent,
    canReopenQuote: !archived && rejected,
    canArchiveQuote: !archived && !accepted && !input.hasInvoice,
    canDuplicateQuote: !archived,
    canCreateAmendment: !archived && accepted,
    canRecordDeposit: !archived && accepted && !input.hasInvoice,
    canStartWork: !archived && accepted && workStatus === "not_started",
    canChangeWorkStatus:
      !archived && accepted && workStatus !== "completed" && workStatus !== "cancelled",
    canCreateDeliveryNote:
      !archived && accepted && workStatus !== "completed" && workStatus !== "cancelled",
    canCreateInvoice: !archived && accepted && !input.hasInvoice,
    canCompleteWork:
      !archived && accepted && workStatus !== "completed" && workStatus !== "cancelled",
    canCancelWork:
      !archived && accepted && workStatus !== "completed" && workStatus !== "cancelled",
    canRecordPayment: !archived && input.hasInvoice && !invoicePaid,
  };
}
