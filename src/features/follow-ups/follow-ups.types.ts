export type FollowUpRow = {
  id: string;
  company_id: string;
  customer_id: string;
  invoice_id: string | null;
  quote_id: string | null;
  status: string;
  priority?: string;
  channel?: string;
  language: string | null;
  tone: string | null;
  message: string | null;
  note: string | null;
  promised_date: string | null;
  next_action_date: string | null;
  sent_at: string | null;
  created_by?: string | null;
  created_at: string;
  updated_at?: string;
  [key: string]: unknown;
};

/** Customer shown in the relance and "Contact effectué ?" drawers. */
export type ContactCustomer = {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
  whatsapp: string | null;
};

export type FollowUpStatus = "new" | "waiting" | "promise" | "partial" | "escalated" | "closed";

export type FollowUpCustomer = {
  id: string;
  name: string;
  phone?: string | null;
  whatsapp?: string | null;
};

export type Target = {
  kind: "invoice" | "quote";
  id: string;
  ref: string;
  customer: FollowUpCustomer;
  amount: number;
  partialPaid?: number;
  date: string | null; // due_date or quote created
  daysOverdue: number;
  priority: "high" | "medium" | "low";
  suggested: string;
  latest?: FollowUpRow; // latest follow_up row
};

export type FollowUpInsert = {
  company_id: string;
  customer_id: string;
  invoice_id: string | null;
  quote_id: string | null;
  status: string;
  priority?: string;
  channel?: string;
  language?: string | null;
  tone?: string | null;
  message?: string | null;
  note?: string | null;
  promised_date?: string | null;
  next_action_date?: string | null;
  sent_at?: string;
};
