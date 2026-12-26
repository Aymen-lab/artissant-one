import { supabase } from "@/integrations/supabase/client";
import { fetchFollowUps } from "@/features/follow-ups/follow-ups.api";
import { paymentState } from "@/features/payments/payment-states";
import type { SettlementPayment, SettlementRefund } from "@/features/payments/quote-settlement";
import { sumTnd } from "@/shared/lib/money";
import type {
  DashboardActions,
  DeliveryInvoiceActionItem,
  DeliveryNoteActionItem,
  HomeCustomer,
  HomeData,
  HomeInvoice,
  HomePayment,
  HomeQuote,
  PendingInstrumentItem,
  OverdueInvoiceItem,
  QuoteActionItem,
} from "./dashboard.types";

const CUSTOMER = "customers(id, name, address, phone, whatsapp)";

type RawCustomer = {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
  whatsapp: string | null;
} | null;

const customerOf = (c: RawCustomer): HomeCustomer | null =>
  c
    ? {
        id: c.id,
        name: c.name,
        address: c.address,
        phone: c.phone,
        whatsapp: c.whatsapp,
      }
    : null;

/**
 * Everything Home and Actions derive their money block and ranked actions from (prototype
 * data.js D.money() / D.actions()): open invoices, pending and rejected instruments, six months of
 * collected money, quotes awaiting a decision or an invoice, and the follow-up log. Read-only.
 */
export async function fetchHomeData(companyId: string): Promise<HomeData> {
  const now = new Date();
  const since = toLocalDate(new Date(now.getFullYear(), now.getMonth() - 5, 1));

  const [invoicesRes, openRes, replacedRes, collectedRes, quotesRes, followUps] = await Promise.all(
    [
      supabase
        .from("invoices")
        .select(
          `id, invoice_number, quote_id, total, balance, due_date, issue_state, issued_at, ${CUSTOMER}, quotes!invoices_quote_id_fkey(quote_number)`,
        )
        .eq("company_id", companyId)
        .is("cancelled_at", null)
        .or("issue_state.eq.draft,balance.gt.0"),
      supabase
        .from("payments")
        .select(
          `id, amount, method, status, payment_type, paid_at, expected_collection_date, reference, bank_name, rejection_reason, rejection_handled_at, invoice_id, quote_id, ${CUSTOMER}`,
        )
        .eq("company_id", companyId)
        .in("status", ["pending", "rejected"])
        .order("expected_collection_date", { ascending: true, nullsFirst: false }),
      supabase
        .from("payments")
        .select("replacement_of_payment_id")
        .eq("company_id", companyId)
        .not("replacement_of_payment_id", "is", null),
      // Collected money is dated by its collection (cheques and traites), else by its receipt.
      supabase
        .from("payments")
        .select("amount, collected_at, paid_at")
        .eq("company_id", companyId)
        .eq("status", "collected")
        .or(`collected_at.gte.${since},and(collected_at.is.null,paid_at.gte.${since})`),
      supabase
        .from("quotes")
        .select(
          `id, quote_number, status, quote_type, parent_quote_id, total, current_contract_amount, work_status, created_at, advance_request_amount, advance_due_date, balance_due_date, cancelled_at, retained_amount, ${CUSTOMER}, invoices!invoices_quote_id_fkey(id, invoice_number, issue_state, due_date, total, issued_at, cancelled_at), quote_revisions!quote_revisions_quote_id_fkey(revision_no, status, communicated_on, communicated_method), quote_fulfilments(kind, business_date, voided_at)`,
        )
        .eq("company_id", companyId)
        .is("archived_at", null)
        // Every accepted quote whose work is not cancelled: its money is owed until settled. A job
        // cancelled with cancel_job stays loaded: what it owes back is a regularisation action.
        .or(
          "status.in.(sent,follow_up),and(status.eq.accepted,work_status.neq.cancelled),and(status.eq.accepted,cancelled_at.not.is.null)",
        ),
      fetchFollowUps(companyId),
    ],
  );

  for (const res of [invoicesRes, openRes, replacedRes, collectedRes, quotesRes]) {
    if (res.error) throw res.error;
  }

  type RawInvoice = {
    id: string;
    invoice_number: string | null;
    quote_id: string | null;
    total: number;
    balance: number;
    due_date: string | null;
    issue_state: string;
    issued_at: string | null;
    customers: RawCustomer;
    quotes: { quote_number: string | null } | null;
  };
  const invoices: HomeInvoice[] = ((invoicesRes.data ?? []) as unknown as RawInvoice[]).map(
    (f) => ({
      id: f.id,
      number: f.invoice_number,
      quoteId: f.quote_id,
      quoteNumber: f.quotes?.quote_number ?? null,
      customer: customerOf(f.customers),
      total: Number(f.total || 0),
      balance: Number(f.balance || 0),
      dueDate: f.due_date,
      issueState: f.issue_state,
      issuedAt: f.issued_at,
    }),
  );

  const replaced = new Set(
    ((replacedRes.data ?? []) as { replacement_of_payment_id: string | null }[]).map(
      (r) => r.replacement_of_payment_id,
    ),
  );
  type RawPayment = {
    id: string;
    amount: number;
    method: string | null;
    status: string;
    payment_type: string | null;
    paid_at: string | null;
    expected_collection_date: string | null;
    reference: string | null;
    bank_name: string | null;
    rejection_reason: string | null;
    rejection_handled_at: string | null;
    invoice_id: string | null;
    quote_id: string | null;
    customers: RawCustomer;
  };
  const payments: HomePayment[] = ((openRes.data ?? []) as unknown as RawPayment[]).map((p) => ({
    id: p.id,
    amount: Number(p.amount || 0),
    method: p.method,
    status: p.status,
    paymentType: p.payment_type,
    paidAt: p.paid_at,
    expectedAt: p.expected_collection_date,
    reference: p.reference,
    bank: p.bank_name,
    rejectionReason: p.rejection_reason,
    handledAt: p.rejection_handled_at,
    invoiceId: p.invoice_id,
    quoteId: p.quote_id,
    customer: customerOf(p.customers),
    replaced: replaced.has(p.id),
  }));

  const collected = (
    (collectedRes.data ?? []) as {
      amount: number;
      collected_at: string | null;
      paid_at: string | null;
    }[]
  ).map((p) => ({
    amount: Number(p.amount || 0),
    at: (p.collected_at ?? p.paid_at ?? "").slice(0, 10),
  }));

  type RawQuote = {
    id: string;
    quote_number: string;
    status: string;
    quote_type: string | null;
    parent_quote_id: string | null;
    total: number;
    current_contract_amount: number | null;
    work_status: string;
    created_at: string;
    advance_request_amount: number | null;
    // Not yet in the generated DB types (columns landing with set_quote_payment_deadlines).
    advance_due_date?: string | null;
    balance_due_date?: string | null;
    cancelled_at: string | null;
    retained_amount: number | null;
    customers: RawCustomer;
    invoices:
      | {
          id: string;
          invoice_number: string | null;
          issue_state: string;
          due_date: string | null;
          total: number;
          issued_at: string | null;
          cancelled_at: string | null;
        }[]
      | null;
    quote_revisions:
      | {
          revision_no: number;
          status: string;
          communicated_on: string | null;
          communicated_method: string | null;
        }[]
      | null;
    quote_fulfilments: { kind: string; business_date: string; voided_at: string | null }[] | null;
  };
  const rawQuotes = (quotesRes.data ?? []) as unknown as RawQuote[];

  // Every payment of the accepted root quotes, any state: their settlement (quote-settlement.ts).
  // Invoice payments carry the root quote_id, advances too.
  const rootIds = rawQuotes
    .filter((q) => q.status === "accepted" && q.quote_type !== "amendment")
    .map((q) => q.id);
  const byQuote = new Map<string, SettlementPayment[]>();
  const refundsByQuote = new Map<string, SettlementRefund[]>();
  for (let i = 0; i < rootIds.length; i += 150) {
    const ids = rootIds.slice(i, i + 150);
    const [{ data, error }, refundsRes] = await Promise.all([
      supabase
        .from("payments")
        .select("id, quote_id, invoice_id, amount, status, voided_at, payment_type")
        .eq("company_id", companyId)
        .in("quote_id", ids),
      supabase
        .from("customer_refunds")
        .select("root_quote_id, amount, status")
        .eq("company_id", companyId)
        .in("root_quote_id", ids),
    ]);
    if (error) throw error;
    if (refundsRes.error) throw refundsRes.error;
    for (const p of data ?? []) {
      if (!p.quote_id) continue;
      const list = byQuote.get(p.quote_id) ?? [];
      list.push(p);
      byQuote.set(p.quote_id, list);
    }
    for (const r of refundsRes.data ?? []) {
      const list = refundsByQuote.get(r.root_quote_id) ?? [];
      list.push(r);
      refundsByQuote.set(r.root_quote_id, list);
    }
  }

  const quotes: HomeQuote[] = rawQuotes.map((q) => {
    const revision = [...(q.quote_revisions ?? [])].sort(
      (a, b) => b.revision_no - a.revision_no,
    )[0];
    const fulfilment = (q.quote_fulfilments ?? [])
      .filter((x) => !x.voided_at)
      .sort((a, b) => (a.business_date < b.business_date ? 1 : -1))[0];
    const invoice = (q.invoices ?? []).find((i) => !i.cancelled_at);
    const payments = byQuote.get(q.id) ?? [];
    return {
      id: q.id,
      number: q.quote_number,
      status: q.status,
      type: q.quote_type ?? "initial",
      parentId: q.parent_quote_id,
      total: Number(q.total || 0),
      contract: Number(q.current_contract_amount ?? q.total ?? 0),
      workStatus: q.work_status,
      createdAt: q.created_at,
      customer: customerOf(q.customers),
      revision: revision
        ? {
            no: revision.revision_no,
            on: revision.communicated_on,
            method: revision.communicated_method,
          }
        : null,
      fulfilment: fulfilment ? { kind: fulfilment.kind, date: fulfilment.business_date } : null,
      invoiced: !!invoice,
      collected: sumTnd(
        payments.filter((p) => paymentState(p) === "collected").map((p) => p.amount ?? 0),
      ),
      advanceRequested: Number(q.advance_request_amount || 0),
      advanceDueDate: q.advance_due_date ?? null,
      balanceDueDate: q.balance_due_date ?? null,
      payments,
      refunds: refundsByQuote.get(q.id) ?? [],
      retained: q.cancelled_at ? Number(q.retained_amount ?? 0) : null,
      invoice: invoice
        ? {
            id: invoice.id,
            number: invoice.invoice_number,
            issueState: invoice.issue_state,
            dueDate: invoice.due_date,
            total: Number(invoice.total || 0),
            issuedAt: invoice.issued_at,
          }
        : null,
    };
  });

  // Completed refunds leave the cash on their completion date (D06.5); pending ones change nothing.
  const refundedRes = await supabase
    .from("customer_refunds")
    .select("amount, completed_on")
    .eq("company_id", companyId)
    .eq("status", "completed")
    .gte("completed_on", since);
  if (refundedRes.error) throw refundedRes.error;
  const refunded = (refundedRes.data ?? []).map((r) => ({
    amount: Number(r.amount || 0),
    at: (r.completed_on ?? "").slice(0, 10),
  }));

  return { invoices, payments, collected, refunded, quotes, followUps };
}

/** Legacy cockpit items; the shell sidebar still counts them (use `useActionList` instead). */
export async function fetchDashboardActions(companyId: string): Promise<DashboardActions> {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayDate = toLocalDate(today);

  const [
    overdueRes,
    acceptedRes,
    pendingRes,
    deliveryInvoicesRes,
    draftDeliveryNotesRes,
    instrumentsRes,
  ] = await Promise.all([
    supabase
      .from("invoices")
      .select("id,invoice_number,balance,due_date,customers(name,phone,whatsapp)")
      .eq("company_id", companyId)
      .is("cancelled_at", null)
      // issue_state/balance, not the stale invoices.status.
      .eq("issue_state", "issued")
      .gt("balance", 0)
      .lt("due_date", todayDate)
      .order("due_date")
      .limit(5),
    supabase
      .from("quotes")
      .select("id,quote_number,total,project_name,customers(name)")
      .eq("company_id", companyId)
      .is("archived_at", null)
      .eq("status", "accepted")
      .order("created_at", { ascending: false })
      .limit(5),
    supabase
      .from("quotes")
      .select("id,quote_number,total,project_name,customers(name)")
      .eq("company_id", companyId)
      .is("archived_at", null)
      .in("status", ["sent", "follow_up"])
      .order("created_at", { ascending: false })
      .limit(5),
    supabase
      .from("invoices")
      .select(
        "id, invoice_number, customers(name), quotes!invoices_quote_id_fkey(quote_lines(id, quantity)), delivery_notes(status, delivery_note_lines(source_quote_line_id, quantity))",
      )
      .eq("company_id", companyId)
      .is("cancelled_at", null)
      .limit(25),
    supabase
      .from("delivery_notes")
      .select("id, delivery_number, customers(name)")
      .eq("company_id", companyId)
      .eq("status", "draft")
      .order("created_at", { ascending: false })
      .limit(5),
    // Cheques and traites to present or follow up, due first.
    supabase
      .from("payments")
      .select(
        "id,amount,method,reference,expected_collection_date,invoice_id,quote_id,customers(name)",
      )
      .eq("company_id", companyId)
      .eq("status", "pending")
      .order("expected_collection_date", { ascending: true, nullsFirst: false })
      .limit(5),
  ]);

  if (overdueRes.error) throw overdueRes.error;
  if (acceptedRes.error) throw acceptedRes.error;
  if (pendingRes.error) throw pendingRes.error;
  if (deliveryInvoicesRes.error) throw deliveryInvoicesRes.error;
  if (draftDeliveryNotesRes.error) throw draftDeliveryNotesRes.error;
  if (instrumentsRes.error) throw instrumentsRes.error;

  const undeliveredInvoices: DeliveryInvoiceActionItem[] = [];
  const partiallyDeliveredInvoices: DeliveryInvoiceActionItem[] = [];
  for (const invoice of deliveryInvoicesRes.data ?? []) {
    const quoteLines = invoice.quotes?.quote_lines ?? [];
    const ordered = quoteLines.reduce(
      (sum: number, line: any) => sum + Number(line.quantity || 0),
      0,
    );
    const delivered = (invoice.delivery_notes ?? [])
      .filter((note) => note.status !== "cancelled")
      .flatMap((note) => note.delivery_note_lines ?? [])
      .reduce((sum: number, line: any) => sum + Number(line.quantity || 0), 0);

    if (ordered <= 0) continue;
    const item = {
      id: invoice.id,
      invoice_number: invoice.invoice_number,
      customers: invoice.customers,
    };
    if (delivered <= 0) undeliveredInvoices.push(item);
    else if (delivered < ordered) partiallyDeliveredInvoices.push(item);
  }

  return {
    overdueInvoices: (overdueRes.data ?? []) as OverdueInvoiceItem[],
    acceptedQuotes: (acceptedRes.data ?? []) as QuoteActionItem[],
    pendingQuotes: (pendingRes.data ?? []) as QuoteActionItem[],
    undeliveredInvoices: undeliveredInvoices.slice(0, 5),
    partiallyDeliveredInvoices: partiallyDeliveredInvoices.slice(0, 5),
    draftDeliveryNotes: (draftDeliveryNotesRes.data ?? []) as DeliveryNoteActionItem[],
    pendingInstruments: (instrumentsRes.data ?? []) as PendingInstrumentItem[],
  };
}

function toLocalDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
