import { can, type AppRole } from "@/shared/lib/permissions";
import { normalizeWorkStatus } from "./quote-workflow";

export type QuoteCapabilityInput = {
  quoteStatus: string;
  workStatus?: string | null;
  archivedAt?: string | null;
  hasInvoice: boolean;
  invoiceStatus?: string | null;
  invoiceBalance?: number | string | null;
  /**
   * Fiscal status of the invoice (quote-settlement.ts). Advances are refused only once the
   * invoice is issued (a draft still accepts them). Omitted: any invoice counts as issued.
   */
  fiscal?: "none" | "draft" | "issued";
  /** Quote settlement complete: nothing left to record. Omitted: the invoice balance decides. */
  settled?: boolean;
  hasPhone?: boolean;
  readyToSend?: boolean;
  /** Hides actions the role may not run (the RPCs refuse them anyway). Omitted: no role filter. */
  role?: AppRole | null;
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
  const issued = input.fiscal ? input.fiscal === "issued" : input.hasInvoice;
  const settled = input.settled ?? invoicePaid;
  const allowed = (action: Parameters<typeof can>[0]) =>
    input.role === undefined || can(action, input.role);
  const money = allowed("payment.record");
  const fulfilment = allowed("fulfilment.record");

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
    canRecordDeposit: money && !archived && accepted && !issued,
    canStartWork: fulfilment && !archived && accepted && workStatus === "not_started",
    canChangeWorkStatus:
      fulfilment &&
      !archived &&
      accepted &&
      workStatus !== "completed" &&
      workStatus !== "cancelled",
    canCreateDeliveryNote:
      fulfilment &&
      !archived &&
      accepted &&
      workStatus !== "completed" &&
      workStatus !== "cancelled",
    canCreateInvoice: allowed("invoice.draft") && !archived && accepted && !input.hasInvoice,
    canCompleteWork:
      fulfilment &&
      !archived &&
      accepted &&
      workStatus !== "completed" &&
      workStatus !== "cancelled",
    canCancelWork:
      allowed("job.cancel") &&
      !archived &&
      accepted &&
      workStatus !== "completed" &&
      workStatus !== "cancelled",
    // Accepted root, invoice or not: record_quote_deposit until the invoice is issued, then
    // create_payment on the invoice.
    canRecordPayment: money && !archived && accepted && !settled,
  };
}
