import { supabase } from "@/integrations/supabase/client";
import type { FollowUpInsert, FollowUpRow } from "./follow-ups.types";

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
  const { data, error } = await supabase.rpc("create_follow_up", {
    p_company_id: payload.company_id,
    p_customer_id: payload.customer_id,
    p_status: payload.status,
    p_priority: payload.priority || "medium",
    p_channel: payload.channel || "whatsapp",
    p_message: payload.message || undefined,
    p_note: payload.note || undefined,
    p_promised_date: payload.promised_date || undefined,
    p_next_action_date: payload.next_action_date || undefined,
    p_invoice_id: payload.invoice_id || undefined,
    p_quote_id: payload.quote_id || undefined,
    p_language: payload.language || undefined,
    p_tone: payload.tone || undefined,
  });

  if (error) throw error;
  if (!data) throw new Error("Failed to create follow-up");
  return data;
}

/**
 * Records a contact the user confirmed ("Contact effectué ? Oui"): a follow-up row, then its
 * sent time (create_follow_up has no sent_at argument).
 */
export async function recordContact(payload: FollowUpInsert) {
  const row = await createFollowUp(payload);
  const id = (row as { id?: string }).id;
  if (id) await updateFollowUp(id, { sent_at: new Date().toISOString() });
  return row;
}

/** Update an existing follow-up using secure RPC. */
export async function updateFollowUp(
  followUpId: string,
  updates: Partial<Omit<FollowUpInsert, "company_id" | "customer_id">>,
) {
  const { data, error } = await supabase.rpc("update_follow_up", {
    p_followup_id: followUpId,
    p_status: updates.status || undefined,
    p_priority: updates.priority || undefined,
    p_message: updates.message || undefined,
    p_note: updates.note || undefined,
    p_promised_date: updates.promised_date || undefined,
    p_next_action_date: updates.next_action_date || undefined,
    p_sent_at: updates.sent_at || undefined,
  });

  if (error) throw error;
  if (!data) throw new Error("Failed to update follow-up");
  return data;
}

/** Delete a follow-up using secure RPC. */
export async function deleteFollowUp(followUpId: string) {
  const { error } = await supabase.rpc("delete_follow_up", {
    p_followup_id: followUpId,
  });

  if (error) throw error;
}
