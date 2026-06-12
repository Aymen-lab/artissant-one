import { supabase } from "@/integrations/supabase/client";
import type { FollowUpInsert, FollowUpRow } from "./follow-ups.types";

/** Open (unpaid) invoices that may need a follow-up. */
export async function fetchFollowUpInvoices(companyId: string) {
  const { data, error } = await supabase
    .from("invoices")
    .select(
      "id, invoice_number, total, balance, paid, due_date, status, customers(id,name,phone,whatsapp)",
    )
    .eq("company_id", companyId)
    .is("cancelled_at", null)
    .neq("status", "paid");
  if (error) throw error;
  return data ?? [];
}

/** Sent quotes awaiting a client response. */
export async function fetchFollowUpQuotes(companyId: string) {
  const { data, error } = await supabase
    .from("quotes")
    .select("id, quote_number, total, status, created_at, customers(id,name,phone,whatsapp)")
    .eq("company_id", companyId)
    .is("archived_at", null)
    .eq("status", "sent");
  if (error) throw error;
  return data ?? [];
}

/** All logged follow-ups for a company, newest first. */
export async function fetchFollowUps(companyId: string): Promise<FollowUpRow[]> {
  const { data, error } = await supabase
    .from("follow_ups")
    .select("*")
    .eq("company_id", companyId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as FollowUpRow[];
}

/** Create a follow-up using secure RPC (enforces company access control). */
export async function createFollowUp(payload: FollowUpInsert) {
  // Note: TypeScript types will be regenerated after migrations run
  const { data, error } = await (supabase as any).rpc("create_follow_up", {
    p_company_id: payload.company_id,
    p_customer_id: payload.customer_id,
    p_status: payload.status,
    p_priority: payload.priority || "medium",
    p_channel: payload.channel || "whatsapp",
    p_message: payload.message || null,
    p_note: payload.note || null,
    p_promised_date: payload.promised_date || null,
    p_next_action_date: payload.next_action_date || null,
    p_invoice_id: payload.invoice_id || null,
    p_quote_id: payload.quote_id || null,
    p_language: payload.language || null,
    p_tone: payload.tone || null,
  });

  if (error) throw error;
  if (!data) throw new Error("Failed to create follow-up");
  return data;
}

/** Update an existing follow-up using secure RPC. */
export async function updateFollowUp(
  followUpId: string,
  updates: Partial<Omit<FollowUpInsert, "company_id" | "customer_id">>,
) {
  const { data, error } = await (supabase as any).rpc("update_follow_up", {
    p_followup_id: followUpId,
    p_status: updates.status || null,
    p_priority: updates.priority || null,
    p_message: updates.message || null,
    p_note: updates.note || null,
    p_promised_date: updates.promised_date || null,
    p_next_action_date: updates.next_action_date || null,
    p_sent_at: updates.sent_at || null,
  });

  if (error) throw error;
  if (!data) throw new Error("Failed to update follow-up");
  return data;
}

/** Delete a follow-up using secure RPC. */
export async function deleteFollowUp(followUpId: string) {
  const { error } = await (supabase as any).rpc("delete_follow_up", {
    p_followup_id: followUpId,
  });

  if (error) throw error;
}
