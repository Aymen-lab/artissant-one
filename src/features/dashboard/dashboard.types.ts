export type DashboardStats = {
  activeCustomers: number;
  activeQuotes: number;
  monthQuotes: number;
  accepted: number;
  sentFollowUp: number;
  openCount: number;
  openAmount: number;
  overdueAmt: number;
  overdueCount: number;
  paidCount: number;
  partialCount: number;
  unpaidCount: number;
  cash: number;
};

export type OverdueInvoiceItem = {
  id: string;
  invoice_number: string;
  balance: number;
  due_date: string | null;
  customers: { name: string | null; phone: string | null; whatsapp: string | null } | null;
};

export type QuoteActionItem = {
  id: string;
  quote_number: string;
  total: number;
  project_name: string | null;
  customers: { name: string | null } | null;
};

export type DeliveryInvoiceActionItem = {
  id: string;
  invoice_number: string;
  customers: { name: string | null } | null;
};

export type DeliveryNoteActionItem = {
  id: string;
  delivery_number: string;
  customers: { name: string | null } | null;
};

export type DashboardActions = {
  overdueInvoices: OverdueInvoiceItem[];
  acceptedQuotes: QuoteActionItem[];
  pendingQuotes: QuoteActionItem[];
  undeliveredInvoices: DeliveryInvoiceActionItem[];
  partiallyDeliveredInvoices: DeliveryInvoiceActionItem[];
  draftDeliveryNotes: DeliveryNoteActionItem[];
};
