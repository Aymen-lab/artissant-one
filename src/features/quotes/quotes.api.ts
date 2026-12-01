import { supabase } from "@/integrations/supabase/client";
import { throwRpcError } from "@/shared/lib/rpc-errors";
import { sqlNull } from "@/integrations/supabase/rpc-args";
import type { Json } from "@/integrations/supabase/types";
import type {
  AdvanceRequestMode,
  QuoteCustomerOption,
  QuoteDetails,
  QuoteFormInitialValues,
  QuoteFormValues,
  QuoteLineDraft,
  QuoteRef,
  QuoteTotals,
  QuoteType,
} from "./quote.types";
import type { QuoteStatus } from "./quote-status";
import { ACTIVE_QUOTE_WORK_STATUSES, type QuoteWorkStatus } from "./quote-workflow";

export async function fetchQuotes(companyId: string) {
  const { data: quotes, error } = await supabase
    .from("quotes")
    .select("*")
    .eq("company_id", companyId)
    .order("created_at", { ascending: false });

  if (error) throw error;
  const rows = quotes ?? [];
  if (!rows.length) return [];

  const customerIds = [...new Set(rows.map((quote) => quote.customer_id).filter(Boolean))];
  const quoteIds = rows.map((quote) => quote.id);
  const [customersRes, invoicesRes, depositsRes] = await Promise.all([
    customerIds.length
      ? supabase.from("customers").select("id, name, phone").in("id", customerIds)
      : Promise.resolve({ data: [], error: null }),
    quoteIds.length
      ? supabase
          .from("invoices")
          .select("id, quote_id, invoice_number, status, balance, paid, cancelled_at, issue_state")
          .eq("company_id", companyId)
          .in("quote_id", quoteIds)
      : Promise.resolve({ data: [], error: null }),
    // Advances drive the list's next step ("Enregistrer un acompte").
    supabase
      .from("payments")
      .select("quote_id, amount, status, voided_at")
      .eq("company_id", companyId)
      .eq("payment_type", "deposit")
      .in("quote_id", quoteIds),
  ]);

  if (customersRes.error) throw customersRes.error;
  if (invoicesRes.error) throw invoicesRes.error;
  if (depositsRes.error) throw depositsRes.error;
  const depositsByQuoteId = new Map<
    string,
    { amount: number; status: string | null; voided_at: string | null }[]
  >();
  for (const deposit of depositsRes.data ?? []) {
    if (!deposit.quote_id) continue;
    depositsByQuoteId.set(deposit.quote_id, [
      ...(depositsByQuoteId.get(deposit.quote_id) ?? []),
      deposit,
    ]);
  }

  const customersById = new Map(
    (customersRes.data ?? []).map((customer) => [customer.id, customer]),
  );
  const invoicesByQuoteId = new Map<string, any[]>();
  for (const invoice of invoicesRes.data ?? []) {
    if (!invoice.quote_id) continue;
    const current = invoicesByQuoteId.get(invoice.quote_id) ?? [];
    current.push(invoice);
    invoicesByQuoteId.set(invoice.quote_id, current);
  }

  return rows.map((quote) => ({
    ...quote,
    customers: customersById.get(quote.customer_id) ?? null,
    invoices: invoicesByQuoteId.get(quote.id) ?? [],
    deposits: depositsByQuoteId.get(quote.id) ?? [],
  }));
}

export async function fetchActiveWorkCount(companyId: string) {
  const { count, error } = await supabase
    .from("quotes")
    .select("id", { count: "exact", head: true })
    .eq("company_id", companyId)
    .eq("status", "accepted")
    .is("archived_at", null)
    .in("work_status", ACTIVE_QUOTE_WORK_STATUSES);

  if (error) throw error;
  return count ?? 0;
}

export async function fetchAcceptedQuoteCases(companyId: string) {
  const { data: quotes, error } = await supabase
    .from("quotes")
    .select("*, customers(name, phone)")
    .eq("company_id", companyId)
    .eq("status", "accepted")
    .is("archived_at", null)
    .order("updated_at", { ascending: false });

  if (error) throw error;

  const cases = await Promise.all(
    (quotes ?? []).map(async (quote) => {
      const [linesRes, depositsRes, notesRes, invoiceRes] = await Promise.all([
        supabase.from("quote_lines").select("id, quantity").eq("quote_id", quote.id),
        (supabase as any)
          .from("payments")
          .select("*")
          .eq("quote_id", quote.id)
          .eq("payment_type", "deposit")
          .order("paid_at", { ascending: false }),
        (supabase as any)
          .from("delivery_notes")
          .select("*, delivery_note_lines(*)")
          .eq("quote_id", quote.id)
          .order("created_at", { ascending: false }),
        supabase
          .from("invoices")
          .select("id, invoice_number, status, balance, paid, cancelled_at")
          .eq("quote_id", quote.id)
          .is("cancelled_at", null)
          .maybeSingle(),
      ]);

      if (linesRes.error) throw linesRes.error;
      if (depositsRes.error) throw depositsRes.error;
      if (notesRes.error) throw notesRes.error;
      if (invoiceRes.error) throw invoiceRes.error;

      return {
        quote: {
          ...quote,
          work_status: quote.work_status as QuoteWorkStatus | string,
        },
        lines: linesRes.data ?? [],
        deposits: depositsRes.data ?? [],
        deliveryNotes: notesRes.data ?? [],
        invoice: invoiceRes.data,
      };
    }),
  );

  return cases;
}

// A line carrying any *_mm value is stored in millimetres (mm_entry); otherwise width/height are metres.
function linesForRpc(lines: QuoteLineDraft[]) {
  return lines.map((line) => ({
    product_id: line.product_id ?? null,
    category: line.category,
    product_type: line.product_type,
    description: line.description,
    width: line.width,
    height: line.height,
    width_mm: line.width_mm ?? null,
    height_mm: line.height_mm ?? null,
    length_mm: line.length_mm ?? null,
    location_label: line.location_label ?? null,
    quantity: line.quantity,
    unit: line.unit,
    unit_price: line.unit_price,
  }));
}

function detailsForRpc(details: QuoteDetails | undefined): Json {
  return Object.fromEntries(
    Object.entries(details ?? {}).filter(([, value]) => value !== undefined),
  ) as Json;
}

/** Chantier, notes and validity fields of a stored quote, as sent back in p_details. */
function quoteDetailsFromRow(quote: {
  project_label: string | null;
  installation_address: string | null;
  site_contact_name: string | null;
  site_contact_phone: string | null;
  internal_notes: string | null;
  internal_site_notes: string | null;
  customer_notes: string | null;
  valid_until: string | null;
  advance_request_mode: string;
  advance_request_value: number | null;
}): QuoteDetails {
  return {
    project_label: quote.project_label,
    installation_address: quote.installation_address,
    site_contact_name: quote.site_contact_name,
    site_contact_phone: quote.site_contact_phone,
    internal_notes: quote.internal_notes,
    internal_site_notes: quote.internal_site_notes,
    customer_notes: quote.customer_notes,
    valid_until: quote.valid_until,
    advance_request_mode: quote.advance_request_mode as AdvanceRequestMode,
    advance_request_value: quote.advance_request_value,
  };
}

export async function fetchQuoteCustomers(companyId: string): Promise<QuoteCustomerOption[]> {
  const { data, error } = await supabase
    .from("customers")
    .select("id,name")
    .eq("company_id", companyId)
    .is("archived_at", null)
    .order("name");

  if (error) throw error;
  return data ?? [];
}

export async function fetchQuoteDetail(quoteId: string, companyId: string) {
  const [quoteResult, linesResult, companyResult, invoiceResult] = await Promise.all([
    supabase.from("quotes").select("*, customers(*)").eq("id", quoteId).single(),
    supabase.from("quote_lines").select("*").eq("quote_id", quoteId).order("position"),
    supabase.from("companies").select("*").eq("id", companyId).single(),
    supabase
      .from("invoices")
      .select(
        "id, invoice_number, status, total, balance, paid, due_date, created_at, cancelled_at, issue_state",
      )
      .eq("quote_id", quoteId)
      .is("cancelled_at", null)
      .maybeSingle(),
  ]);

  if (quoteResult.error) throw quoteResult.error;
  if (linesResult.error) throw linesResult.error;
  if (companyResult.error) throw companyResult.error;
  if (invoiceResult.error) throw invoiceResult.error;

  return {
    q: quoteResult.data,
    lines: linesResult.data ?? [],
    company: companyResult.data,
    existingInvoice: invoiceResult.data,
  };
}

export async function fetchQuoteStatusEvents(quoteId: string) {
  const { data, error } = await supabase
    .from("document_events")
    .select("event_type, created_at, metadata")
    .eq("document_type", "quote")
    .eq("document_id", quoteId)
    .in("event_type", ["quote_sent", "quote_accepted", "quote_rejected", "status_changed"])
    .order("created_at", { ascending: false });

  if (error) throw error;
  return data ?? [];
}

export async function createQuoteWithLines({
  companyId,
  customerId,
  project,
  notes,
  conditions,
  discount,
  transport,
  installation,
  taxRate,
  lines,
  totals,
  createdBy,
  quoteType = "initial",
  parentQuoteId = null,
  details,
}: {
  companyId: string;
  customerId: string;
  project: string;
  /** Internal notes (A-02). */
  notes: string;
  conditions: string;
  discount: number;
  transport: number;
  installation: number;
  /** null: the RPC uses companies.default_tax, and refuses when it is not configured. */
  taxRate: number | null;
  lines: QuoteLineDraft[];
  totals: QuoteTotals;
  createdBy?: string;
  quoteType?: QuoteType;
  parentQuoteId?: string | null;
  details?: QuoteDetails;
}) {
  const { data: quote, error } = await supabase.rpc("create_quote_with_lines", {
    p_company_id: companyId,
    p_customer_id: customerId,
    p_project_name: project,
    p_notes: notes,
    p_conditions: conditions,
    p_discount: discount,
    p_transport: transport,
    p_installation: installation,
    p_tax_rate: sqlNull(taxRate),
    p_created_by: sqlNull(createdBy),
    p_quote_type: quoteType,
    p_parent_quote_id: sqlNull(parentQuoteId),
    p_lines: linesForRpc(lines),
    p_details: detailsForRpc(details),
  });

  if (error) throw error;
  if (!quote) throw new Error("Impossible de creer le devis");

  return quote;
}

export async function getQuoteWithLines(id: string): Promise<QuoteFormInitialValues | null> {
  const [{ data: quote, error: quoteError }, { data: lines, error: linesError }, invoiceResult] =
    await Promise.all([
      supabase.from("quotes").select("*").eq("id", id).single(),
      supabase.from("quote_lines").select("*").eq("quote_id", id).order("position"),
      supabase.from("invoices").select("id").eq("quote_id", id).maybeSingle(),
    ]);

  if (quoteError) throw quoteError;
  if (linesError) throw linesError;
  if (invoiceResult.error) throw invoiceResult.error;
  if (!quote) return null;

  return {
    id: quote.id,
    customerId: quote.customer_id,
    project: quote.project_label ?? quote.project_name ?? "",
    notes: quote.internal_notes ?? "",
    conditions: quote.conditions ?? "",
    discount: Number(quote.discount ?? 0),
    transport: Number(quote.transport ?? 0),
    installation: Number(quote.installation ?? 0),
    taxRate: Number(quote.tax_rate),
    status: quote.status,
    quoteType: (quote.quote_type ?? "initial") as QuoteType,
    parentQuoteId: quote.parent_quote_id ?? null,
    archivedAt: quote.archived_at ?? null,
    hasInvoice: !!invoiceResult.data,
    details: quoteDetailsFromRow(quote),
    lines: (lines ?? []).map((line) => ({
      product_id: line.product_id ?? null,
      category: line.category ?? "Cuisine",
      product_type: line.product_type,
      description: line.description ?? "",
      width: Number(line.width ?? 0),
      height: Number(line.height ?? 0),
      quantity: Number(line.quantity ?? 1),
      unit: line.unit,
      unit_price: Number(line.unit_price ?? 0),
      width_mm: line.width_mm,
      height_mm: line.height_mm,
      length_mm: line.length_mm,
      location_label: line.location_label,
      dimension_source: line.dimension_source as QuoteLineDraft["dimension_source"],
    })),
  };
}

export async function archiveQuote(id: string, reason?: string) {
  const { data, error } = await supabase.rpc("archive_quote", {
    p_quote_id: id,
    p_reason: reason?.trim() || undefined,
  });

  if (error) throw error;
  return data;
}

/**
 * @deprecated Since Phase 3 (T055) the RPC refuses every change with `invalid_state`: use
 * offerQuoteRevision, recordQuoteAcceptance, recordQuoteRejection or startQuoteRevision
 * (quote-revisions.api.ts). Kept so the current screens show the French refusal instead of crashing.
 */
export async function setQuoteStatus(id: string, status: QuoteStatus, reason?: string) {
  const { data, error } = await supabase.rpc("set_quote_status", {
    p_quote_id: id,
    p_status: status,
    p_reason: reason?.trim() || undefined,
  });

  if (error) throw error;
  return data;
}

export async function setQuoteWorkStatus({
  quoteId,
  workStatus,
  plannedInstallationDate,
}: {
  quoteId: string;
  workStatus: string;
  plannedInstallationDate: string | null;
}) {
  const { data, error } = await supabase.rpc("set_quote_work_status", {
    p_quote_id: quoteId,
    p_work_status: workStatus,
    p_planned_installation_date: plannedInstallationDate ?? undefined,
  });

  if (error) throw error;
  return data;
}

export async function updateQuoteWithLines({
  quoteId,
  values,
}: {
  quoteId: string;
  values: QuoteFormValues;
}) {
  const { data: quote, error } = await supabase.rpc("update_quote_with_lines", {
    p_quote_id: quoteId,
    p_customer_id: values.customerId,
    p_project_name: values.project,
    p_notes: values.notes,
    p_conditions: values.conditions,
    p_discount: values.discount,
    p_transport: values.transport,
    p_installation: values.installation,
    p_tax_rate: sqlNull(values.taxRate),
    p_lines: linesForRpc(values.lines),
    p_details: detailsForRpc(values.details),
  });

  if (error) throw error;

  return { id: quote?.id ?? quoteId };
}

export async function createInvoiceFromQuote({
  quoteId,
  dueDate,
}: {
  quoteId: string;
  dueDate: string;
}) {
  const { data: invoice, error } = await supabase.rpc("create_invoice_from_quote", {
    p_quote_id: quoteId,
    p_due_date: dueDate,
  });

  if (error) throwRpcError(error);
  if (!invoice) throw new Error("Impossible de creer la facture");

  return invoice;
}

/**
 * Open an amendment draft: a full copy of the current agreed scope (root or latest accepted amendment).
 * Refused while another amendment is unresolved or once the final invoice is issued (T078).
 */
export async function createAmendment(rootQuoteId: string): Promise<string> {
  const { data, error } = await supabase.rpc("create_amendment", { p_root_quote_id: rootQuoteId });
  if (error) throwRpcError(error);
  return data!.id;
}

/** Abandon a draft or offered amendment; no financial effect, history kept. */
export async function withdrawAmendment(amendmentId: string, reason?: string) {
  const { error } = await supabase.rpc("withdraw_amendment", {
    p_amendment_id: amendmentId,
    p_reason: reason?.trim() || undefined,
  });
  if (error) throwRpcError(error);
}

/** Id of the quote holding the current agreed scope (latest accepted amendment, else the root). */
export async function fetchCurrentScopeQuoteId(rootQuoteId: string): Promise<string> {
  const { data, error } = await supabase.rpc("current_scope_quote_id", {
    p_root_quote_id: rootQuoteId,
  });
  if (error) throw error;
  return data as string;
}

export type FulfilmentKind = "pickup" | "delivery" | "installation";

/** Record the single completion of an accepted job (T080, T081). */
export async function recordFulfilment(params: {
  rootQuoteId: string;
  kind: FulfilmentKind;
  businessDate?: string;
  notes?: string;
}) {
  const { data, error } = await supabase.rpc("record_fulfilment", {
    p_root_quote_id: params.rootQuoteId,
    p_kind: params.kind,
    p_business_date: params.businessDate || undefined,
    p_notes: params.notes?.trim() || undefined,
  });
  if (error) throwRpcError(error);
  return data;
}

export async function fetchFulfilment(rootQuoteId: string) {
  const { data, error } = await supabase
    .from("quote_fulfilments")
    .select("*")
    .eq("root_quote_id", rootQuoteId)
    .is("voided_at", null)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function duplicateQuote({
  originalQuoteId,
  companyId,
  createdBy,
}: {
  originalQuoteId: string;
  companyId: string;
  createdBy?: string;
}): Promise<string> {
  const [{ data: orig, error: origError }, { data: origLines, error: linesError }] =
    await Promise.all([
      supabase.from("quotes").select("*").eq("id", originalQuoteId).single(),
      supabase.from("quote_lines").select("*").eq("quote_id", originalQuoteId).order("position"),
    ]);

  if (origError) throw origError;
  if (linesError) throw linesError;
  if (!orig) throw new Error("Devis original introuvable");

  const { data: newQuote, error } = await supabase.rpc("create_quote_with_lines", {
    p_company_id: companyId,
    p_customer_id: orig.customer_id,
    p_project_name: sqlNull(orig.project_name),
    p_notes: sqlNull(orig.internal_notes),
    p_conditions: sqlNull(orig.conditions),
    p_discount: orig.discount,
    p_transport: orig.transport,
    p_installation: orig.installation,
    p_tax_rate: orig.tax_rate,
    p_created_by: sqlNull(createdBy),
    p_quote_type: "duplicate" as QuoteType,
    p_parent_quote_id: sqlNull<string>(null),
    p_lines: (origLines ?? []).map(
      ({ id: _id, quote_id: _quoteId, total: _total, position: _position, ...line }) => line,
    ),
    // Same chantier and notes; a fresh validity date from today.
    p_details: { ...quoteDetailsFromRow(orig), valid_until: null },
  });

  if (error) throw error;
  if (!newQuote) throw new Error("Impossible de dupliquer le devis");

  return newQuote.id;
}

export type AmendmentRef = QuoteRef & {
  archived_at: string | null;
  current_revision_id: string | null;
};

/** Every amendment of a root quote, newest first; withdrawn ones (archived) stay in the history. */
export async function fetchChildAmendments(parentQuoteId: string): Promise<AmendmentRef[]> {
  const { data, error } = await supabase
    .from("quotes")
    .select(
      "id, quote_number, quote_type, status, total, created_at, archived_at, current_revision_id",
    )
    .eq("parent_quote_id", parentQuoteId)
    .eq("quote_type", "amendment")
    .order("created_at", { ascending: false });

  if (error) throw error;
  return (data ?? []) as AmendmentRef[];
}

/** An amendment is open (blocks the final invoice) while it is a draft or offered and not withdrawn. */
export const isOpenAmendment = (a: { status: string; archived_at?: string | null }) =>
  !a.archived_at && (a.status === "draft" || a.status === "sent");

/** Deposits and invoice payments of a quote case, newest first (one list for the Finance tab). */
export async function fetchQuotePayments(quoteId: string, invoiceId?: string | null) {
  const { data, error } = await supabase
    .from("payments")
    .select("*")
    .or(invoiceId ? `quote_id.eq.${quoteId},invoice_id.eq.${invoiceId}` : `quote_id.eq.${quoteId}`)
    .order("paid_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export type TimelineEvent = {
  id: string;
  document_type: string;
  document_id: string;
  event_type: string;
  created_at: string;
  reason: string | null;
  metadata: Record<string, unknown>;
};

/** document_events of the quote, its amendments, its invoice and its payments (Activité récente). */
export async function fetchQuoteTimeline(documentIds: string[], createdBy: string | null) {
  const [events, creator] = await Promise.all([
    supabase
      .from("document_events")
      .select("id, document_type, document_id, event_type, created_at, reason, metadata")
      .in("document_id", documentIds)
      .order("created_at", { ascending: false })
      .limit(30),
    createdBy
      ? supabase.from("profiles").select("full_name").eq("id", createdBy).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (events.error) throw events.error;
  return {
    events: (events.data ?? []) as TimelineEvent[],
    // Creator name is a nicety: profiles of other members may be hidden by RLS.
    creatorName: (creator.data as { full_name: string | null } | null)?.full_name ?? null,
  };
}

/** Amendment under review with the agreed scope it changes (T078, full diff). */
export async function fetchAmendmentReview(amendmentId: string, rootQuoteId: string) {
  const [amendment, lines] = await Promise.all([
    supabase.from("quotes").select("*").eq("id", amendmentId).single(),
    supabase.from("quote_lines").select("*").eq("quote_id", amendmentId).order("position"),
  ]);
  if (amendment.error) throw amendment.error;
  if (lines.error) throw lines.error;
  // Before it is accepted, the amendment is compared with the current agreed scope.
  const scopeId =
    amendment.data.status === "accepted" ? null : await fetchCurrentScopeQuoteId(rootQuoteId);
  const sourceIds = (lines.data ?? []).map((l) => l.source_line_id).filter(Boolean) as string[];
  const [scope, scopeLines, revisions] = await Promise.all([
    scopeId
      ? supabase
          .from("quotes")
          .select("discount, transport, installation, tax_rate, total")
          .eq("id", scopeId)
          .single()
      : Promise.resolve({ data: null, error: null }),
    scopeId
      ? supabase.from("quote_lines").select("*").eq("quote_id", scopeId).order("position")
      : supabase
          .from("quote_lines")
          .select("*")
          .in("id", sourceIds.length ? sourceIds : ["00000000-0000-0000-0000-000000000000"]),
    supabase
      .from("quote_revisions")
      .select("communicated_method, communicated_on, revision_no")
      .eq("quote_id", amendmentId)
      .order("revision_no", { ascending: false })
      .limit(1),
  ]);
  if (scope.error) throw scope.error;
  if (scopeLines.error) throw scopeLines.error;
  if (revisions.error) throw revisions.error;
  return {
    amendment: amendment.data,
    lines: lines.data ?? [],
    agreed: scopeLines.data ?? [],
    agreedTotals: scope.data,
    lastRevision: revisions.data?.[0] ?? null,
  };
}

/** The current agreed scope's document (latest accepted amendment) for the Devis tab and print. */
export async function fetchScopeDocument(rootQuoteId: string) {
  const scopeId = await fetchCurrentScopeQuoteId(rootQuoteId);
  if (scopeId === rootQuoteId) return null;
  const [quote, lines] = await Promise.all([
    supabase.from("quotes").select("*, customers(*)").eq("id", scopeId).single(),
    supabase.from("quote_lines").select("*").eq("quote_id", scopeId).order("position"),
  ]);
  if (quote.error) throw quote.error;
  if (lines.error) throw lines.error;
  return { q: quote.data, lines: lines.data ?? [] };
}

export async function fetchParentQuote(parentQuoteId: string): Promise<QuoteRef | null> {
  const { data, error } = await supabase
    .from("quotes")
    .select("id, quote_number, quote_type, status, total, created_at")
    .eq("id", parentQuoteId)
    .maybeSingle();

  if (error) throw error;
  return data as QuoteRef | null;
}
