import { supabase } from "@/integrations/supabase/client";
import { summarizeDelivery } from "@/features/quotes/quote-workflow";
import type { DeliveryCandidate, DeliveryNote, DeliveryProgress } from "./delivery-notes.types";

const NOTE_SELECT =
  "*, customers(name, phone, address), invoices(invoice_number), quotes(quote_number), delivery_note_lines(*)";

export async function fetchDeliveryNotes(companyId: string): Promise<DeliveryNote[]> {
  const { data, error } = await (supabase as any)
    .from("delivery_notes")
    .select("*, customers(name), invoices(invoice_number), quotes(quote_number)")
    .eq("company_id", companyId)
    .order("created_at", { ascending: false });

  if (error) throw error;
  return (data ?? []) as DeliveryNote[];
}

export async function fetchDeliveryNote(id: string): Promise<DeliveryNote> {
  const { data, error } = await (supabase as any)
    .from("delivery_notes")
    .select(NOTE_SELECT)
    .eq("id", id)
    .single();

  if (error) throw error;
  if (!data) throw new Error("Bon de livraison introuvable");
  return data as DeliveryNote;
}

export async function fetchInvoiceDeliveryNotes(invoiceId: string): Promise<DeliveryNote[]> {
  const { data: invoice, error: invoiceError } = await supabase
    .from("invoices")
    .select("quote_id")
    .eq("id", invoiceId)
    .single();

  if (invoiceError) throw invoiceError;
  if (invoice?.quote_id) return fetchQuoteDeliveryNotes(invoice.quote_id);

  const { data, error } = await (supabase as any)
    .from("delivery_notes")
    .select("*, delivery_note_lines(*)")
    .eq("invoice_id", invoiceId)
    .order("created_at", { ascending: false });

  if (error) throw error;
  return (data ?? []) as DeliveryNote[];
}

export async function fetchQuoteDeliveryNotes(quoteId: string): Promise<DeliveryNote[]> {
  const { data, error } = await (supabase as any)
    .from("delivery_notes")
    .select("*, invoices(invoice_number), delivery_note_lines(*)")
    .eq("quote_id", quoteId)
    .order("created_at", { ascending: false });

  if (error) throw error;
  return (data ?? []) as DeliveryNote[];
}

export async function fetchCustomerDeliveryNotes(customerId: string): Promise<DeliveryNote[]> {
  const { data, error } = await (supabase as any)
    .from("delivery_notes")
    .select("*, invoices(invoice_number)")
    .eq("customer_id", customerId)
    .order("created_at", { ascending: false });

  if (error) throw error;
  return (data ?? []) as DeliveryNote[];
}

export async function fetchDeliveryCandidates(invoiceId: string): Promise<DeliveryCandidate[]> {
  const { data, error } = await (supabase as any).rpc("get_invoice_delivery_candidates", {
    p_invoice_id: invoiceId,
  });

  if (error) throw error;
  return (data ?? []) as DeliveryCandidate[];
}

export async function fetchQuoteDeliveryCandidates(quoteId: string): Promise<DeliveryCandidate[]> {
  const { data, error } = await (supabase as any).rpc("get_quote_delivery_candidates", {
    p_quote_id: quoteId,
  });

  if (error) throw error;
  return (data ?? []) as DeliveryCandidate[];
}

export async function createDeliveryNoteFromInvoice(params: {
  invoiceId: string;
  lines: { source_quote_line_id: string; quantity: number }[];
  deliveryAddress?: string;
  notes?: string;
}) {
  const { data, error } = await (supabase as any).rpc("create_delivery_note_from_invoice", {
    p_invoice_id: params.invoiceId,
    p_lines: params.lines,
    p_delivery_address: params.deliveryAddress?.trim() || null,
    p_notes: params.notes?.trim() || null,
  });

  if (error) throw error;
  if (!data) throw new Error("Impossible de creer le bon de livraison");
  return data as string;
}

export async function createDeliveryNoteFromQuote(params: {
  quoteId: string;
  lines: { source_quote_line_id: string; quantity: number }[];
  deliveryAddress?: string;
  notes?: string;
}) {
  const { data, error } = await (supabase as any).rpc("create_delivery_note_from_quote", {
    p_quote_id: params.quoteId,
    p_lines: params.lines,
    p_delivery_address: params.deliveryAddress?.trim() || null,
    p_notes: params.notes?.trim() || null,
  });

  if (error) throw error;
  if (!data) throw new Error("Impossible de creer le bon de livraison");
  return data as string;
}

export async function markDeliveryNoteDelivered(id: string, receivedBy?: string) {
  const { data, error } = await (supabase as any).rpc("mark_delivery_note_delivered", {
    p_delivery_note_id: id,
    p_received_by: receivedBy?.trim() || null,
  });

  if (error) throw error;
  return data as DeliveryNote;
}

export async function cancelDeliveryNote(id: string, reason?: string) {
  const { data, error } = await (supabase as any).rpc("cancel_delivery_note", {
    p_delivery_note_id: id,
    p_reason: reason?.trim() || null,
  });

  if (error) throw error;
  return data as DeliveryNote;
}

export function calculateDeliveryProgress(notes: DeliveryNote[]): DeliveryProgress {
  const orderedByLine = new Map<string, number>();

  for (const line of notes.flatMap((note) => note.delivery_note_lines ?? [])) {
    const key = line.source_quote_line_id ?? line.id;
    orderedByLine.set(key, Number(line.ordered_quantity ?? line.quantity ?? 0));
  }

  const ordered = [...orderedByLine.values()].reduce((sum, value) => sum + value, 0);
  const delivered = summarizeDelivery(notes).confirmedDeliveredQuantity;

  return {
    ordered,
    delivered,
    status: delivered <= 0 ? "none" : ordered > 0 && delivered >= ordered ? "delivered" : "partial",
  };
}
