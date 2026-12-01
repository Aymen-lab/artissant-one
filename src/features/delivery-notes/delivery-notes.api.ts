import { supabase } from "@/integrations/supabase/client";
import { sqlNull } from "@/integrations/supabase/rpc-args";
import type { DeliveryCandidate, DeliveryNote } from "./delivery-notes.types";

const NOTE_SELECT =
  "*, customers(name, phone, address), invoices(invoice_number), quotes(quote_number), delivery_note_lines(*)";

export async function fetchDeliveryNotes(companyId: string): Promise<DeliveryNote[]> {
  const { data, error } = await supabase
    .from("delivery_notes")
    .select("*, customers(name), invoices(invoice_number), quotes(quote_number)")
    .eq("company_id", companyId)
    .order("created_at", { ascending: false });

  if (error) throw error;
  return (data ?? []) as DeliveryNote[];
}

export async function fetchDeliveryNote(id: string): Promise<DeliveryNote> {
  const { data, error } = await supabase
    .from("delivery_notes")
    .select(NOTE_SELECT)
    .eq("id", id)
    .single();

  if (error) throw error;
  if (!data) throw new Error("Bon de livraison introuvable");
  return data as DeliveryNote;
}

export async function fetchQuoteDeliveryNotes(quoteId: string): Promise<DeliveryNote[]> {
  const { data, error } = await supabase
    .from("delivery_notes")
    .select("*, invoices(invoice_number), delivery_note_lines(*)")
    .eq("quote_id", quoteId)
    .order("created_at", { ascending: false });

  if (error) throw error;
  return (data ?? []) as DeliveryNote[];
}

export async function fetchDeliveryCandidates(invoiceId: string): Promise<DeliveryCandidate[]> {
  const { data, error } = await supabase.rpc("get_invoice_delivery_candidates", {
    p_invoice_id: invoiceId,
  });

  if (error) throw error;
  return (data ?? []) as DeliveryCandidate[];
}

export async function fetchQuoteDeliveryCandidates(quoteId: string): Promise<DeliveryCandidate[]> {
  const { data, error } = await supabase.rpc("get_quote_delivery_candidates", {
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
  const { data, error } = await supabase.rpc("create_delivery_note_from_invoice", {
    p_invoice_id: params.invoiceId,
    p_lines: params.lines,
    p_delivery_address: sqlNull(params.deliveryAddress?.trim() || null),
    p_notes: sqlNull(params.notes?.trim() || null),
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
  const { data, error } = await supabase.rpc("create_delivery_note_from_quote", {
    p_quote_id: params.quoteId,
    p_lines: params.lines,
    p_delivery_address: sqlNull(params.deliveryAddress?.trim() || null),
    p_notes: sqlNull(params.notes?.trim() || null),
  });

  if (error) throw error;
  if (!data) throw new Error("Impossible de creer le bon de livraison");
  return data as string;
}

export async function markDeliveryNoteDelivered(id: string, receivedBy?: string) {
  const { data, error } = await supabase.rpc("mark_delivery_note_delivered", {
    p_delivery_note_id: id,
    p_received_by: sqlNull(receivedBy?.trim() || null),
  });

  if (error) throw error;
  return data as DeliveryNote;
}

export async function cancelDeliveryNote(id: string, reason?: string) {
  const { data, error } = await supabase.rpc("cancel_delivery_note", {
    p_delivery_note_id: id,
    p_reason: sqlNull(reason?.trim() || null),
  });

  if (error) throw error;
  return data as DeliveryNote;
}
