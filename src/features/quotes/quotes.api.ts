import { supabase } from "@/integrations/supabase/client";
import type {
  QuoteCustomerOption,
  QuoteFormInitialValues,
  QuoteFormValues,
  QuoteLineDraft,
  QuoteRef,
  QuoteTotals,
  QuoteType,
} from "./quote.types";
import type { QuoteStatus } from "./quote-status";

export async function fetchQuotes(companyId: string) {
  const { data, error } = await supabase
    .from("quotes")
    .select("*, customers(name, phone)")
    .eq("company_id", companyId)
    .is("archived_at", null)
    .order("created_at", { ascending: false });

  if (error) throw error;
  return data ?? [];
}

function linesForRpc(lines: QuoteLineDraft[]) {
  return lines.map((line) => ({
    category: line.category,
    product_type: line.product_type,
    description: line.description,
    width: line.width,
    height: line.height,
    quantity: line.quantity,
    unit: line.unit,
    unit_price: line.unit_price,
  }));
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
      .select("id, invoice_number, status, balance, paid, cancelled_at")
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
}: {
  companyId: string;
  customerId: string;
  project: string;
  notes: string;
  conditions: string;
  discount: number;
  transport: number;
  installation: number;
  taxRate: number;
  lines: QuoteLineDraft[];
  totals: QuoteTotals;
  createdBy?: string;
  quoteType?: QuoteType;
  parentQuoteId?: string | null;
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
    p_tax_rate: taxRate,
    p_created_by: createdBy ?? null,
    p_quote_type: quoteType,
    p_parent_quote_id: parentQuoteId,
    p_lines: linesForRpc(lines),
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
    project: quote.project_name ?? "",
    notes: quote.notes ?? "",
    conditions: quote.conditions ?? "",
    discount: Number(quote.discount ?? 0),
    transport: Number(quote.transport ?? 0),
    installation: Number(quote.installation ?? 0),
    taxRate: Number(quote.tax_rate ?? 19),
    status: quote.status,
    quoteType: (quote.quote_type ?? "initial") as QuoteType,
    parentQuoteId: quote.parent_quote_id ?? null,
    archivedAt: quote.archived_at ?? null,
    hasInvoice: !!invoiceResult.data,
    lines: (lines ?? []).map((line) => ({
      category: line.category ?? "Cuisine",
      product_type: line.product_type,
      description: line.description ?? "",
      width: Number(line.width ?? 0),
      height: Number(line.height ?? 0),
      quantity: Number(line.quantity ?? 1),
      unit: line.unit,
      unit_price: Number(line.unit_price ?? 0),
    })),
  };
}

export async function archiveQuote(id: string, reason?: string) {
  const { data, error } = await supabase.rpc("archive_quote", {
    p_quote_id: id,
    p_reason: reason?.trim() || null,
  });

  if (error) throw error;
  return data;
}

export async function setQuoteStatus(id: string, status: QuoteStatus) {
  const { data, error } = await supabase.rpc("set_quote_status", {
    p_quote_id: id,
    p_status: status,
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
    p_tax_rate: values.taxRate,
    p_lines: linesForRpc(values.lines),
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

  if (error) throw error;
  if (!invoice) throw new Error("Impossible de creer la facture");

  return invoice;
}

export async function createAmendmentQuote({
  originalQuoteId,
  companyId,
  createdBy,
}: {
  originalQuoteId: string;
  companyId: string;
  createdBy?: string;
}): Promise<string> {
  const { data: orig, error: origError } = await supabase
    .from("quotes")
    .select("*")
    .eq("id", originalQuoteId)
    .single();

  if (origError) throw origError;
  if (!orig) throw new Error("Devis original introuvable");

  const amendmentNotes = `Avenant lie au devis ${orig.quote_number}${orig.notes ? `\n\n${orig.notes}` : ""}`;
  const { data: newQuote, error } = await supabase.rpc("create_quote_with_lines", {
    p_company_id: companyId,
    p_customer_id: orig.customer_id,
    p_project_name: orig.project_name,
    p_notes: amendmentNotes,
    p_conditions: orig.conditions,
    p_discount: 0,
    p_transport: 0,
    p_installation: 0,
    p_tax_rate: orig.tax_rate,
    p_created_by: createdBy ?? null,
    p_quote_type: "amendment" as QuoteType,
    p_parent_quote_id: originalQuoteId,
    p_lines: [
      {
        category: "Cuisine",
        product_type: "fenetres",
        description: "",
        width: 0,
        height: 0,
        quantity: 1,
        unit: "m2",
        unit_price: 0,
      },
    ],
  });

  if (error) throw error;
  if (!newQuote) throw new Error("Impossible de creer l'avenant");

  return newQuote.id;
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
    p_project_name: orig.project_name,
    p_notes: orig.notes,
    p_conditions: orig.conditions,
    p_discount: orig.discount,
    p_transport: orig.transport,
    p_installation: orig.installation,
    p_tax_rate: orig.tax_rate,
    p_created_by: createdBy ?? null,
    p_quote_type: "duplicate" as QuoteType,
    p_parent_quote_id: null,
    p_lines: (origLines ?? []).map(
      ({ id: _id, quote_id: _quoteId, total: _total, position: _position, ...line }) => line,
    ),
  });

  if (error) throw error;
  if (!newQuote) throw new Error("Impossible de dupliquer le devis");

  return newQuote.id;
}

export async function fetchChildAmendments(parentQuoteId: string): Promise<QuoteRef[]> {
  const { data, error } = await supabase
    .from("quotes")
    .select("id, quote_number, quote_type, status, total, created_at")
    .eq("parent_quote_id", parentQuoteId)
    .eq("quote_type", "amendment")
    .is("archived_at", null)
    .order("created_at", { ascending: false });

  if (error) throw error;
  return (data ?? []) as QuoteRef[];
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
