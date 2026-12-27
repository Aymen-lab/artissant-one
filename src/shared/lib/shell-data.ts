import { supabase } from "@/integrations/supabase/client";

// Data for the shell drawers: global search (Ctrl K) and "Enregistrer un paiement" (pay-any),
// mirroring design/full-ui/app.js ACT.search and finance.js ACT["pay-any"].

export type SearchHit = {
  kind: "customer" | "quote" | "invoice";
  id: string;
  label: string;
};

/** PostgREST filter values are comma/parenthesis separated; keep only plain text. */
function clean(text: string) {
  return text.replace(/[,()%*\\]/g, " ").trim();
}

export async function searchEverything(companyId: string, text: string): Promise<SearchHit[]> {
  const t = clean(text);
  if (!t) return [];
  const like = `%${t}%`;
  const [customers, quotes, invoices] = await Promise.all([
    supabase
      .from("customers")
      .select("id, name")
      .eq("company_id", companyId)
      .is("archived_at", null)
      .ilike("name", like)
      .limit(8),
    supabase
      .from("quotes")
      .select("id, quote_number, project_name, parent_quote_id")
      .eq("company_id", companyId)
      .or(`quote_number.ilike.${like},project_name.ilike.${like}`)
      .limit(8),
    supabase
      .from("invoices")
      .select("id, invoice_number")
      .eq("company_id", companyId)
      .ilike("invoice_number", like)
      .limit(8),
  ]);
  for (const res of [customers, quotes, invoices]) if (res.error) throw res.error;
  return [
    ...(customers.data ?? []).map((c) => ({ kind: "customer" as const, id: c.id, label: c.name })),
    ...(quotes.data ?? []).map((q) => ({
      kind: "quote" as const,
      id: q.parent_quote_id ?? q.id,
      label: [q.quote_number, q.project_name].filter(Boolean).join(" · "),
    })),
    ...(invoices.data ?? [])
      .filter((f) => f.invoice_number)
      .map((f) => ({ kind: "invoice" as const, id: f.id, label: f.invoice_number as string })),
  ].slice(0, 8);
}

export type PayTarget = {
  kind: "invoice" | "quote";
  id: string;
  number: string;
  customer: string;
  customerId: string | null;
  /** Not yet covered by collected or pending money. */
  uncovered: number;
};

const OPEN_STATES = ["rejected", "voided", "reversed"];

export async function fetchPayTargets(companyId: string): Promise<PayTarget[]> {
  const [invoices, quotes] = await Promise.all([
    supabase
      .from("invoices")
      .select("id, invoice_number, balance, customer_id, customers(name), payments(amount, status)")
      .eq("company_id", companyId)
      .is("cancelled_at", null)
      .eq("issue_state", "issued")
      .gt("balance", 0)
      .order("due_date"),
    supabase
      .from("quotes")
      .select(
        "id, quote_number, total, current_contract_amount, customer_id, customers(name), payments(amount, status), invoices!invoices_quote_id_fkey(id, cancelled_at)",
      )
      .eq("company_id", companyId)
      .is("archived_at", null)
      // A cancelled job takes no payment (cancel_job).
      .is("cancelled_at", null)
      .eq("status", "accepted")
      .neq("quote_type", "amendment"),
  ]);
  if (invoices.error) throw invoices.error;
  if (quotes.error) throw quotes.error;
  type Pay = { amount: number | null; status: string | null };
  const sum = (list: Pay[] | null | undefined, keep: (p: Pay) => boolean) =>
    (list ?? []).filter(keep).reduce((s, p) => s + Number(p.amount || 0), 0);

  const fromInvoices: PayTarget[] = (invoices.data ?? []).map((f) => ({
    kind: "invoice",
    id: f.id,
    number: f.invoice_number ?? "",
    customer: (f.customers as { name: string } | null)?.name ?? "",
    customerId: f.customer_id,
    uncovered: Number(f.balance || 0) - sum(f.payments as Pay[], (p) => p.status === "pending"),
  }));
  const fromQuotes: PayTarget[] = (quotes.data ?? [])
    .filter(
      (q) =>
        !((q.invoices ?? []) as { cancelled_at: string | null }[]).some((i) => !i.cancelled_at),
    )
    .map((q) => ({
      kind: "quote",
      id: q.id,
      number: q.quote_number ?? "",
      customer: (q.customers as { name: string } | null)?.name ?? "",
      customerId: q.customer_id,
      // The current contract (accepted avenants included), as everywhere else.
      uncovered:
        Number(q.current_contract_amount ?? q.total ?? 0) -
        sum(q.payments as Pay[], (p) => !OPEN_STATES.includes(p.status ?? "")),
    }));
  return [...fromInvoices, ...fromQuotes].filter((t) => t.uncovered > 0.0005);
}
