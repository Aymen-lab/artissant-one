-- I2 (owner 2026-12-26, D17.6 / D17.7; D06.5; resolves the refund part of D14.4):
-- job-specific customer refunds and job cancellation.
--
-- * customer_refunds: outbound money to the customer for one accepted root quote, never a payment row and
--   never part of invoices.paid, allocations or the payment cap. pending -> completed | cancelled; completed
--   and cancelled refunds are immutable. A pending refund is a liability and changes no cash; a completed
--   refund reduces cash on completed_on.
-- * Refundable amount = collected - basis - (pending + completed refunds), where basis is the retained
--   amount of a cancelled job, else the issued invoice total, else the current contract. It is computed
--   under the root quote lock; a refund can never exceed it.
-- * cancel_job: explicit cancellation of an accepted root quote with a reason, a business date and an
--   explicitly entered retained amount (never inferred: the refundable amount is collected - retained).
--   Refused while an invoice exists (an issued invoice needs a credit note, G-FIS-08), an amendment is
--   unresolved or a cheque/traite is pending. A cancelled job takes no new payment, invoice, amendment,
--   fulfilment or delivery note, and its commercial and money columns are frozen.
-- * Reversing or un-collecting a payment can never leave refunds above the excess.
-- * Issued invoices are never modified (sync_invoice_totals and allocations ignore refunds).
-- Production start stays optional with an incomplete advance (D17.2): nothing here gates work status.
--
-- Rollback: drop the guard triggers and functions below, drop table customer_refunds, drop the quotes
-- cancellation columns (no data depends on them before this migration).

-- ---------------------------------------------------------------------------------------------------------
-- 1. Cancellation columns on the root quote.

alter table public.quotes
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancelled_by uuid references auth.users(id) on delete set null,
  add column if not exists cancellation_date date,
  add column if not exists cancellation_reason text,
  add column if not exists retained_amount numeric(13,3);

alter table public.quotes drop constraint if exists quotes_cancellation_check;
alter table public.quotes add constraint quotes_cancellation_check check (
  (cancelled_at is null and cancellation_date is null and cancellation_reason is null and retained_amount is null)
  or (cancelled_at is not null and cancellation_date is not null
      and cancellation_reason is not null and length(btrim(cancellation_reason)) > 0
      and retained_amount is not null and retained_amount >= 0 and retained_amount = round(retained_amount, 3))
);

-- ---------------------------------------------------------------------------------------------------------
-- 2. Refunds.

create table if not exists public.customer_refunds (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  customer_id uuid not null,
  root_quote_id uuid not null,
  source_payment_id uuid,
  reason text not null check (reason in ('overpayment', 'cancellation')),
  amount numeric(13,3) not null check (amount > 0 and amount = round(amount, 3)),
  method text not null check (method in ('cash', 'cheque', 'transfer', 'traite', 'card', 'other')),
  reference text,
  notes text,
  status text not null default 'pending' check (status in ('pending', 'completed', 'cancelled')),
  completed_on date,
  completed_at timestamptz,
  completed_by uuid references auth.users(id) on delete set null,
  cancelled_at timestamptz,
  cancelled_by uuid references auth.users(id) on delete set null,
  cancel_reason text,
  client_request_id uuid,
  recorded_by uuid references auth.users(id) on delete set null,
  recorded_at timestamptz not null default now(),
  constraint customer_refunds_id_company_key unique (id, company_id),
  constraint customer_refunds_customer_id_tenant_fkey foreign key (customer_id, company_id)
    references public.customers (id, company_id) on delete restrict,
  constraint customer_refunds_root_quote_id_tenant_fkey foreign key (root_quote_id, company_id)
    references public.quotes (id, company_id) on delete restrict,
  constraint customer_refunds_source_payment_id_tenant_fkey foreign key (source_payment_id, company_id)
    references public.payments (id, company_id) on delete restrict,
  constraint customer_refunds_state_check check (
    (status = 'pending' and completed_at is null and completed_on is null and cancelled_at is null)
    or (status = 'completed' and completed_at is not null and completed_on is not null and cancelled_at is null)
    or (status = 'cancelled' and cancelled_at is not null and completed_at is null
        and cancel_reason is not null and length(btrim(cancel_reason)) > 0)
  )
);

create unique index if not exists customer_refunds_client_request
  on public.customer_refunds (company_id, client_request_id) where client_request_id is not null;
create index if not exists customer_refunds_root_idx on public.customer_refunds (root_quote_id, company_id);
create index if not exists customer_refunds_customer_idx on public.customer_refunds (customer_id, company_id);
create index if not exists customer_refunds_completed_idx
  on public.customer_refunds (company_id, completed_on) where status = 'completed';

alter table public.customer_refunds enable row level security;
drop policy if exists "company read customer refunds" on public.customer_refunds;
create policy "company read customer refunds" on public.customer_refunds
  for select to authenticated using (company_id = public.current_company_id());
revoke all on public.customer_refunds from anon;
revoke insert, update, delete on public.customer_refunds from authenticated;
grant select on public.customer_refunds to authenticated;

-- Read-only subscriptions refuse business writes (D15.4).
drop trigger if exists trg_00_subscription_guard on public.customer_refunds;
create trigger trg_00_subscription_guard before insert or update or delete on public.customer_refunds
  for each row execute function public.enforce_subscription_write();

-- Completed and cancelled refunds are history; a pending one only moves forward. Never deleted.
create or replace function public.prevent_refund_change()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Un remboursement ne peut pas être supprimé.' using errcode = 'P0001', detail = 'refund_immutable';
  end if;
  if old.status <> 'pending'
     or new.id is distinct from old.id
     or new.company_id is distinct from old.company_id
     or new.customer_id is distinct from old.customer_id
     or new.root_quote_id is distinct from old.root_quote_id
     or new.source_payment_id is distinct from old.source_payment_id
     or new.reason is distinct from old.reason
     or new.amount is distinct from old.amount
     or new.method is distinct from old.method
     or new.recorded_at is distinct from old.recorded_at
     or new.recorded_by is distinct from old.recorded_by
     or new.client_request_id is distinct from old.client_request_id then
    raise exception 'Ce remboursement ne peut plus être modifié.' using errcode = 'P0001', detail = 'refund_immutable';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_customer_refunds_immutable on public.customer_refunds;
create trigger trg_customer_refunds_immutable before update or delete on public.customer_refunds
  for each row execute function public.prevent_refund_change();

-- ---------------------------------------------------------------------------------------------------------
-- 3. Money position of one root quote (internal).

create or replace function public.job_refund_position(p_root_quote_id uuid)
returns table (collected numeric, pending numeric, basis numeric, refunded numeric, refundable numeric)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with q as (
    select * from public.quotes where id = p_root_quote_id
  ), inv as (
    select i.id, i.total, i.issue_state from public.invoices i
    where i.quote_id = p_root_quote_id and i.cancelled_at is null
  ), pay as (
    select p.amount, p.status from public.payments p
    where (p.payment_type = 'deposit' and p.quote_id = p_root_quote_id)
       or (p.payment_type = 'invoice_payment' and p.invoice_id in (select id from inv))
  ), money as (
    select coalesce(sum(amount) filter (where status = 'collected'), 0) as collected,
           coalesce(sum(amount) filter (where status = 'pending'), 0) as pending
    from pay
  ), refunds as (
    select coalesce(sum(r.amount), 0) as refunded from public.customer_refunds r
    where r.root_quote_id = p_root_quote_id and r.status in ('pending', 'completed')
  ), base as (
    select case
             when q.cancelled_at is not null then q.retained_amount
             when exists (select 1 from inv where issue_state = 'issued')
               then (select total from inv where issue_state = 'issued' limit 1)
             else coalesce(q.current_contract_amount, q.total)
           end as basis
    from q
  )
  select money.collected, money.pending, base.basis, refunds.refunded,
         greatest(money.collected - base.basis - refunds.refunded, 0)
  from money, refunds, base
$$;
revoke execute on function public.job_refund_position(uuid) from public, anon, authenticated;

-- The same position for the caller's own job (the refund and cancellation drawers read it).
create or replace function public.refund_position(p_root_quote_id uuid)
returns table (collected numeric, pending numeric, basis numeric, refunded numeric, refundable numeric)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not exists (select 1 from public.quotes q
                 where q.id = p_root_quote_id and q.company_id = public.current_company_id()) then
    raise exception 'Devis introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  return query select * from public.job_refund_position(p_root_quote_id);
end;
$$;
revoke execute on function public.refund_position(uuid) from public, anon;
grant execute on function public.refund_position(uuid) to authenticated;

-- Root quote of a payment (advance: its quote; invoice payment: the invoice's quote).
create or replace function public.payment_root_quote_id(p_payment public.payments)
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case when p_payment.payment_type = 'deposit' then p_payment.quote_id
              else (select i.quote_id from public.invoices i where i.id = p_payment.invoice_id) end
$$;
revoke execute on function public.payment_root_quote_id(public.payments) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------
-- 4. Refund RPCs (owner/admin, D06.7).

create or replace function public.record_refund(
  p_root_quote_id uuid,
  p_amount numeric,
  p_method text,
  p_reference text default null,
  p_notes text default null,
  p_completed_on date default null,
  p_request_id uuid default null
)
returns public.customer_refunds
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_quote public.quotes;
  v_pos record;
  v_row public.customer_refunds;
  v_source uuid;
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  select * into v_quote from public.quotes
  where id = p_root_quote_id and company_id = public.current_company_id()
  for update;
  if not found then
    raise exception 'Devis introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  if p_request_id is not null then
    select * into v_row from public.customer_refunds
    where company_id = v_quote.company_id and client_request_id = p_request_id;
    if found then
      return v_row;
    end if;
  end if;
  if v_quote.quote_type = 'amendment' or v_quote.status <> 'accepted' then
    raise exception 'Un remboursement se fait sur un chantier accepté.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 3) then
    raise exception 'Le montant doit être positif.' using errcode = 'P0001', detail = 'invalid_amount';
  end if;
  if p_completed_on is not null and p_completed_on > current_date then
    raise exception 'La date du remboursement ne peut pas être dans le futur.' using errcode = 'P0001', detail = 'future_date';
  end if;

  select * into v_pos from public.job_refund_position(v_quote.id);
  if v_pos.refundable <= 0 then
    raise exception 'Aucun montant à rembourser sur ce chantier.' using errcode = 'P0001', detail = 'nothing_to_refund';
  end if;
  if p_amount > v_pos.refundable then
    raise exception 'Le remboursement dépasse le montant à rembourser (%).', v_pos.refundable
      using errcode = 'P0001', detail = 'amount_exceeds_refundable';
  end if;

  -- Linked to the latest collected receipt of the job (D06.5 traceability).
  select p.id into v_source from public.payments p
  where p.status = 'collected' and public.payment_root_quote_id(p) = v_quote.id
  order by coalesce(p.collected_at, p.recorded_at, p.created_at) desc
  limit 1;

  insert into public.customer_refunds (
    company_id, customer_id, root_quote_id, source_payment_id, reason, amount, method, reference, notes,
    status, completed_on, completed_at, completed_by, client_request_id, recorded_by)
  values (
    v_quote.company_id, v_quote.customer_id, v_quote.id, v_source,
    case when v_quote.cancelled_at is not null then 'cancellation' else 'overpayment' end,
    p_amount, p_method, nullif(btrim(p_reference), ''), nullif(btrim(p_notes), ''),
    case when p_completed_on is null then 'pending' else 'completed' end,
    p_completed_on, case when p_completed_on is null then null else now() end,
    case when p_completed_on is null then null else auth.uid() end,
    p_request_id, auth.uid())
  returning * into v_row;

  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_quote.company_id, 'quote', v_quote.id,
          case when v_row.status = 'completed' then 'refund_completed' else 'refund_recorded' end, auth.uid(),
          jsonb_build_object('refund_id', v_row.id, 'amount', v_row.amount, 'method', v_row.method,
                             'reason', v_row.reason, 'refundable_before', v_pos.refundable,
                             'completed_on', v_row.completed_on));
  return v_row;
end;
$$;

create or replace function public.complete_refund(
  p_refund_id uuid,
  p_completed_on date default null,
  p_reference text default null
)
returns public.customer_refunds
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.customer_refunds;
  v_date date := coalesce(p_completed_on, current_date);
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  select * into v_row from public.customer_refunds
  where id = p_refund_id and company_id = public.current_company_id();
  if not found then
    raise exception 'Remboursement introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  perform 1 from public.quotes where id = v_row.root_quote_id for update; -- quote, then refund
  select * into v_row from public.customer_refunds where id = p_refund_id for update;
  if v_row.status <> 'pending' then
    raise exception 'Ce remboursement n''est plus en attente.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if v_date > current_date then
    raise exception 'La date du remboursement ne peut pas être dans le futur.' using errcode = 'P0001', detail = 'future_date';
  end if;
  update public.customer_refunds
  set status = 'completed', completed_on = v_date, completed_at = now(), completed_by = auth.uid(),
      reference = coalesce(nullif(btrim(p_reference), ''), reference)
  where id = p_refund_id
  returning * into v_row;
  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_row.company_id, 'quote', v_row.root_quote_id, 'refund_completed', auth.uid(),
          jsonb_build_object('refund_id', v_row.id, 'amount', v_row.amount, 'completed_on', v_row.completed_on));
  return v_row;
end;
$$;

create or replace function public.cancel_refund(p_refund_id uuid, p_reason text)
returns public.customer_refunds
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.customer_refunds;
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  select * into v_row from public.customer_refunds
  where id = p_refund_id and company_id = public.current_company_id();
  if not found then
    raise exception 'Remboursement introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  if p_reason is null or length(btrim(p_reason)) = 0 then
    raise exception 'Indiquez le motif.' using errcode = 'P0001', detail = 'reason_required';
  end if;
  perform 1 from public.quotes where id = v_row.root_quote_id for update;
  select * into v_row from public.customer_refunds where id = p_refund_id for update;
  if v_row.status <> 'pending' then
    raise exception 'Ce remboursement n''est plus en attente.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  update public.customer_refunds
  set status = 'cancelled', cancelled_at = now(), cancelled_by = auth.uid(), cancel_reason = btrim(p_reason)
  where id = p_refund_id
  returning * into v_row;
  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_row.company_id, 'quote', v_row.root_quote_id, 'refund_cancelled', auth.uid(),
          jsonb_build_object('refund_id', v_row.id, 'amount', v_row.amount, 'reason', v_row.cancel_reason));
  return v_row;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 5. Job cancellation (owner/admin). The retained amount is entered explicitly; nothing is inferred.

create or replace function public.cancel_job(
  p_root_quote_id uuid,
  p_reason text,
  p_retained_amount numeric,
  p_cancellation_date date default null
)
returns public.quotes
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_quote public.quotes;
  v_pos record;
  v_date date := coalesce(p_cancellation_date, current_date);
  v_contract numeric;
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  select * into v_quote from public.quotes
  where id = p_root_quote_id and company_id = public.current_company_id()
  for update;
  if not found then
    raise exception 'Devis introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  if v_quote.quote_type = 'amendment' then
    raise exception 'Un chantier s''annule depuis le devis d''origine.' using errcode = 'P0001', detail = 'not_root_quote';
  end if;
  if v_quote.cancelled_at is not null then
    raise exception 'Ce chantier est déjà annulé.' using errcode = 'P0001', detail = 'already_cancelled';
  end if;
  if v_quote.status <> 'accepted' or v_quote.archived_at is not null then
    raise exception 'Seul un devis accepté peut être annulé comme chantier.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if exists (select 1 from public.invoices i where i.quote_id = v_quote.id and i.cancelled_at is null
             and i.issue_state = 'issued') then
    raise exception 'La facture est émise : l''annulation demande un avoir, pas encore disponible.'
      using errcode = 'P0001', detail = 'invoice_issued_requires_credit_note';
  end if;
  if exists (select 1 from public.invoices i where i.quote_id = v_quote.id and i.cancelled_at is null) then
    raise exception 'Abandonnez d''abord le brouillon de facture.' using errcode = 'P0001', detail = 'invoice_draft_exists';
  end if;
  if exists (select 1 from public.quotes a where a.parent_quote_id = v_quote.id and a.quote_type = 'amendment'
             and a.archived_at is null and a.status in ('draft', 'sent')) then
    raise exception 'Un avenant est en cours : retirez-le d''abord.' using errcode = 'P0001', detail = 'amendment_unresolved';
  end if;
  if p_reason is null or length(btrim(p_reason)) = 0 then
    raise exception 'Indiquez le motif de l''annulation.' using errcode = 'P0001', detail = 'reason_required';
  end if;
  if v_date > current_date then
    raise exception 'La date d''annulation ne peut pas être dans le futur.' using errcode = 'P0001', detail = 'future_date';
  end if;

  select * into v_pos from public.job_refund_position(v_quote.id);
  if v_pos.pending > 0 then
    raise exception 'Un chèque ou une traite est en attente : encaissez-le ou marquez-le rejeté d''abord.'
      using errcode = 'P0001', detail = 'pending_payments_unresolved';
  end if;
  v_contract := coalesce(v_quote.current_contract_amount, v_quote.total);
  if p_retained_amount is null or p_retained_amount < 0 or p_retained_amount <> round(p_retained_amount, 3)
     or p_retained_amount > least(v_contract, v_pos.collected - v_pos.refunded) then
    raise exception 'Le montant conservé doit être compris entre 0 et %.', greatest(least(v_contract, v_pos.collected - v_pos.refunded), 0)
      using errcode = 'P0001', detail = 'invalid_retained_amount';
  end if;

  update public.quotes
  set cancelled_at = now(), cancelled_by = auth.uid(), cancellation_date = v_date,
      cancellation_reason = btrim(p_reason), retained_amount = p_retained_amount, work_status = 'cancelled'
  where id = v_quote.id
  returning * into v_quote;

  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_quote.company_id, 'quote', v_quote.id, 'job_cancelled', auth.uid(),
          jsonb_build_object('reason', v_quote.cancellation_reason, 'cancellation_date', v_date,
                             'contract', v_contract, 'collected', v_pos.collected,
                             'already_refunded', v_pos.refunded, 'retained', p_retained_amount,
                             'refundable', greatest(v_pos.collected - v_pos.refunded - p_retained_amount, 0)));
  return v_quote;
end;
$$;

revoke execute on function public.record_refund(uuid, numeric, text, text, text, date, uuid) from public, anon;
revoke execute on function public.complete_refund(uuid, date, text) from public, anon;
revoke execute on function public.cancel_refund(uuid, text) from public, anon;
revoke execute on function public.cancel_job(uuid, text, numeric, date) from public, anon;
grant execute on function public.record_refund(uuid, numeric, text, text, text, date, uuid) to authenticated;
grant execute on function public.complete_refund(uuid, date, text) to authenticated;
grant execute on function public.cancel_refund(uuid, text) to authenticated;
grant execute on function public.cancel_job(uuid, text, numeric, date) to authenticated;

-- ---------------------------------------------------------------------------------------------------------
-- 6. A cancelled job is closed.

create or replace function public.prevent_cancelled_job_change()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if old.cancelled_at is not null and (
       new.cancelled_at is distinct from old.cancelled_at
       or new.cancelled_by is distinct from old.cancelled_by
       or new.cancellation_date is distinct from old.cancellation_date
       or new.cancellation_reason is distinct from old.cancellation_reason
       or new.retained_amount is distinct from old.retained_amount
       or new.status is distinct from old.status
       or new.work_status is distinct from old.work_status
       or new.current_contract_amount is distinct from old.current_contract_amount
       or new.archived_at is distinct from old.archived_at
       or new.advance_due_date is distinct from old.advance_due_date
       or new.balance_due_date is distinct from old.balance_due_date
       or new.planned_installation_date is distinct from old.planned_installation_date) then
    raise exception 'Ce chantier est annulé.' using errcode = 'P0001', detail = 'job_cancelled';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_quotes_cancelled_frozen on public.quotes;
create trigger trg_quotes_cancelled_frozen before update on public.quotes
  for each row execute function public.prevent_cancelled_job_change();

-- New rows hanging off a cancelled root are refused.
create or replace function public.refuse_on_cancelled_job()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_root uuid;
begin
  -- One statement per table: a record field that does not exist on the firing table is never evaluated.
  if tg_table_name = 'payments' then
    v_root := public.payment_root_quote_id(new);
  elsif tg_table_name = 'invoices' then
    v_root := new.quote_id;
  elsif tg_table_name = 'quotes' then
    v_root := new.parent_quote_id;
  elsif tg_table_name = 'quote_fulfilments' then
    v_root := new.root_quote_id;
  elsif tg_table_name = 'delivery_notes' then
    v_root := new.quote_id;
  end if;
  if v_root is not null and exists (select 1 from public.quotes q where q.id = v_root and q.cancelled_at is not null) then
    raise exception 'Ce chantier est annulé.' using errcode = 'P0001', detail = 'job_cancelled';
  end if;
  return new;
end;
$$;
revoke execute on function public.refuse_on_cancelled_job() from public, anon, authenticated;

do $$
declare
  v_table text;
begin
  foreach v_table in array array['payments', 'invoices', 'quotes', 'quote_fulfilments', 'delivery_notes'] loop
    execute format('drop trigger if exists trg_refuse_on_cancelled_job on public.%I', v_table);
    execute format('create trigger trg_refuse_on_cancelled_job before insert on public.%I
                      for each row execute function public.refuse_on_cancelled_job()', v_table);
  end loop;
end $$;

-- ---------------------------------------------------------------------------------------------------------
-- 7. A payment leaving "collected" (reversal, collection undo) can never leave refunds above the excess.

create or replace function public.guard_refunds_after_uncollect()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_root uuid;
  v_pos record;
begin
  if old.status = 'collected' and new.status <> 'collected' then
    v_root := public.payment_root_quote_id(new);
    if v_root is not null and exists (select 1 from public.customer_refunds r
                                      where r.root_quote_id = v_root and r.status in ('pending', 'completed')) then
      select * into v_pos from public.job_refund_position(v_root);
      if v_pos.collected - v_pos.basis - v_pos.refunded < 0 then
        raise exception 'Un remboursement a déjà été fait sur ce chantier : ce paiement ne peut plus être annulé.'
          using errcode = 'P0001', detail = 'refund_exceeds_excess';
      end if;
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.guard_refunds_after_uncollect() from public, anon, authenticated;
drop trigger if exists trg_payments_guard_refunds on public.payments;
create trigger trg_payments_guard_refunds after update of status on public.payments
  for each row execute function public.guard_refunds_after_uncollect();
