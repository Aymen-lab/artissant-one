import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import type { FollowUpInsert, FollowUpRow } from "./follow-ups.types";

type FollowUpInsertRow = Database["public"]["Tables"]["follow_ups"]["Insert"];

/** Open (unpaid) invoices that may need a follow-up. */
export async function fetchFollowUpInvoices(companyId: string) {
  const { data } = await supabase
    .from("invoices")
    .select(
      "id, invoice_number, total, balance, paid, due_date, status, customers(id,name,phone,whatsapp)",
    )
    .eq("company_id", companyId)
    .is("cancelled_at", null)
    .neq("status", "paid");
  return data ?? [];
}

/** Sent quotes awaiting a client response. */
export async function fetchFollowUpQuotes(companyId: string) {
  const { data } = await supabase
    .from("quotes")
    .select("id, quote_number, total, status, created_at, customers(id,name,phone,whatsapp)")
    .eq("company_id", companyId)
    .is("archived_at", null)
    .eq("status", "sent");
  return data ?? [];
}

/** All logged follow-ups for a company, newest first. */
export async function fetchFollowUps(companyId: string): Promise<FollowUpRow[]> {
  const { data } = await supabase
    .from("follow_ups")
    .select("*")
    .eq("company_id", companyId)
    .order("created_at", { ascending: false });
  return (data ?? []) as FollowUpRow[];
}

export async function insertFollowUp(payload: FollowUpInsert) {
  // customer_id may be undefined at call sites (preserved legacy behavior);
  // cast at the Supabase boundary instead of leaking `any` into the page.
  return supabase.from("follow_ups").insert(payload as FollowUpInsertRow);
}
