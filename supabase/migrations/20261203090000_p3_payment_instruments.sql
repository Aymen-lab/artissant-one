-- Phase 3 (US4), T064: payment instruments (data-model §4, FR-035–FR-043, FR-056–FR-058).
-- Cash, transfer and card are collected immediately; cheque and traite start pending with an expected
-- collection date. Only collected money reduces balances (v_payment_effects). Collected entries are
-- corrected by reversal (linked correction, optional replacement), never edited or deleted.

-- 1. Columns
alter table public.payments
  add column if not exists status text,
  add column if not exists reference text,
  add column if not exists bank_name text,
  add column if not exists expected_collection_date date,
  add column if not exists collected_at date,
  add column if not exists rejected_at date,
  add column if not exists rejection_reason text,
  add column if not exists reversal_of_payment_id uuid references public.payments (id),
  add column if not exists replacement_of_payment_id uuid references public.payments (id),
  add column if not exists recorded_by uuid references auth.users (id),
  add column if not exists recorded_at timestamptz not null default now(),
  add column if not exists method_legacy text;

create or replace function public.normalize_payment_method(p_method text)
returns text
language sql
immutable
as $$
  select case
    when v is null or v = '' then 'other'
    when v ~ '^(cash|esp)' then 'cash'
    when v ~ '^(cheque|chq|chk)' then 'cheque'
    when v ~ '^(transfer|vir)' then 'transfer'
    when v ~ '^(traite|lettre de change)' then 'traite'
    when v ~ '^(card|carte|cb)' then 'card'
    else 'other'
  end
  from (select lower(btrim(translate(coalesce(p_method, ''), 'ÉÈÊéèêàâçîïôûù', 'EEEeeeaaciiouu'))) as v) m
$$;

create or replace function public.initial_payment_status(p_method text)
returns text
language sql
immutable
as $$
  select case when public.normalize_payment_method(p_method) in ('cheque', 'traite') then 'pending' else 'collected' end
$$;

-- 2. Existing rows: methods mapped conservatively (original kept), everything already counted is collected.
alter table public.payments disable trigger user;
update public.payments set
  method_legacy = coalesce(method_legacy, method),
  method = public.normalize_payment_method(method),
  status = coalesce(status, case when voided_at is not null then 'voided' else 'collected' end),
  collected_at = coalesce(collected_at, case when voided_at is null then paid_at end),
  recorded_by = coalesce(recorded_by, (select actor_id from public.document_events e
                                       where e.document_id = payments.id and e.document_type = 'payment'
                                       order by e.created_at limit 1));
alter table public.payments enable trigger user;

alter table public.payments
  alter column status set not null,
  alter column status set default 'collected',
  alter column method set not null,
  add constraint payments_status_check check (status in ('pending', 'collected', 'rejected', 'voided', 'reversed')),
  add constraint payments_method_check check (method in ('cash', 'cheque', 'transfer', 'traite', 'card', 'other')),
  add constraint payments_pending_expected_date_check check (status <> 'pending' or expected_collection_date is not null),
  add constraint payments_collected_at_check check (status <> 'collected' or collected_at is not null);

create index if not exists payments_status_idx on public.payments (company_id, status);

-- 3. Administrative corrections (never a refund).
create table if not exists public.payment_corrections (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  payment_id uuid not null references public.payments (id),
  kind text not null check (kind in ('reversal', 'replacement')),
  reason text not null,
  replacement_payment_id uuid references public.payments (id),
  recorded_by uuid references auth.users (id),
  recorded_at timestamptz not null default now()
);
alter table public.payment_corrections enable row level security;
create policy "company read payment corrections" on public.payment_corrections
  for select to authenticated using (company_id = public.current_company_id());
revoke insert, update, delete on public.payment_corrections from authenticated, anon;

-- 4. Single source of payment meaning. security_invoker keeps the caller's RLS.
create or replace view public.v_payment_effects
with (security_invoker = true) as
select
  p.id, p.company_id, p.customer_id, p.quote_id, p.invoice_id, p.payment_type, p.method, p.status,
  p.amount, p.paid_at, p.collected_at, p.expected_collection_date,
  case when p.status = 'collected' then p.amount else 0 end as collected_amount,
  case when p.status = 'pending' then p.amount else 0 end as pending_amount
from public.payments p;
grant select on public.v_payment_effects to authenticated;

-- 5. Balances count collected money only.
create or replace function public.sync_invoice_totals(p_invoice_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invoice public.invoices;
  v_paid numeric;
begin
  if p_invoice_id is null then
    return;
  end if;
  select * into v_invoice from public.invoices where id = p_invoice_id for update;
  if not found or v_invoice.cancelled_at is not null then
    return;
  end if;

  select coalesce(sum(amount), 0) into v_paid
  from public.payments
  where status = 'collected'
    and ((payment_type = 'invoice_payment' and invoice_id = p_invoice_id)
         or (payment_type = 'deposit' and quote_id = v_invoice.quote_id));

  update public.invoices
  set paid = v_paid,
      balance = greatest(total - v_paid, 0),
      status = case
        when v_paid >= total then 'paid'::public.invoice_status
        when v_paid > 0 then 'partial'::public.invoice_status
        when due_date is not null and due_date < current_date then 'overdue'::public.invoice_status
        else 'unpaid'::public.invoice_status
      end
  where id = p_invoice_id;
end;
$$;
revoke execute on function public.sync_invoice_totals(uuid) from public, anon, authenticated;

-- The cap counts collected and pending instruments: money promised cannot exceed the contract.
create or replace function public.validate_payment_not_overpay()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_invoice public.invoices;
  v_other numeric;
  v_quote_total numeric;
begin
  if new.status not in ('pending', 'collected') then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.amount = old.amount and new.status = 'collected' and old.status = 'pending' then
    return new; -- confirming a pending instrument changes no promised amount
  end if;
  if new.amount is null or new.amount <= 0 then
    raise exception 'Le montant doit être positif.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if new.company_id is null or new.customer_id is null then
    raise exception 'Payment company and customer are required' using errcode = '23502';
  end if;

  if new.payment_type = 'deposit' then
    select q.total into v_quote_total from public.quotes q
    where q.id = new.quote_id and q.company_id = new.company_id and q.customer_id = new.customer_id;
    if not found then
      raise exception 'Devis introuvable pour cet acompte.' using errcode = 'P0002', detail = 'not_found';
    end if;
    select coalesce(sum(p.amount), 0) into v_other from public.payments p
    where p.quote_id = new.quote_id and p.payment_type = 'deposit' and p.status in ('pending', 'collected')
      and p.id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid);
    if v_other + new.amount > v_quote_total then
      raise exception 'Le montant dépasse le reste à couvrir (contrat %, déjà encaissé ou en attente %).', v_quote_total, v_other
        using errcode = 'P0001', detail = 'amount_exceeds_remaining';
    end if;
    return new;
  end if;

  select * into v_invoice from public.invoices where id = new.invoice_id for update;
  if not found then
    raise exception 'Facture introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  if v_invoice.company_id <> new.company_id or v_invoice.customer_id <> new.customer_id then
    raise exception 'Invoice payment company/customer mismatch' using errcode = '42501';
  end if;
  if v_invoice.cancelled_at is not null then
    raise exception 'Impossible d''enregistrer un paiement sur une facture annulée.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  select coalesce(sum(amount), 0) into v_other from public.payments
  where status in ('pending', 'collected')
    and id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid)
    and ((payment_type = 'invoice_payment' and invoice_id = new.invoice_id)
         or (payment_type = 'deposit' and quote_id = v_invoice.quote_id));
  if v_other + new.amount > v_invoice.total then
    raise exception 'Le montant dépasse le reste à couvrir (facture %, déjà encaissé ou en attente %).', v_invoice.total, v_other
      using errcode = 'P0001', detail = 'amount_exceeds_remaining';
  end if;
  return new;
end;
$$;

-- The RPCs write their own audit event (exactly one per call).
drop trigger if exists trg_audit_payment_creation on public.payments;

-- 6. Shared insert used by the payment RPCs.
create or replace function public.insert_payment_instrument(
  p_company_id uuid, p_customer_id uuid, p_quote_id uuid, p_invoice_id uuid, p_payment_type text,
  p_amount numeric, p_paid_at date, p_method text, p_notes text, p_reference text, p_bank_name text,
  p_expected_collection_date date, p_replacement_of uuid default null
)
returns public.payments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_method text := public.normalize_payment_method(p_method);
  v_status text := public.initial_payment_status(p_method);
  v_paid_at date := coalesce(p_paid_at, current_date);
  v_payment public.payments;
begin
  if v_status = 'pending' and p_expected_collection_date is null then
    raise exception 'Indiquez la date d''encaissement prévue du chèque ou de la traite.'
      using errcode = 'P0001', detail = 'invalid_state';
  end if;
  insert into public.payments (
    company_id, customer_id, quote_id, invoice_id, payment_type, amount, paid_at, method, method_legacy,
    notes, reference, bank_name, expected_collection_date, status, collected_at, replacement_of_payment_id,
    recorded_by, recorded_at
  ) values (
    p_company_id, p_customer_id, p_quote_id, p_invoice_id, p_payment_type, p_amount, v_paid_at, v_method,
    nullif(btrim(coalesce(p_method, '')), ''), nullif(btrim(coalesce(p_notes, '')), ''),
    nullif(btrim(coalesce(p_reference, '')), ''), nullif(btrim(coalesce(p_bank_name, '')), ''),
    case when v_status = 'pending' then p_expected_collection_date end,
    v_status, case when v_status = 'collected' then v_paid_at end, p_replacement_of, auth.uid(), now()
  )
  returning * into v_payment;
  return v_payment;
end;
$$;
revoke execute on function public.insert_payment_instrument(uuid, uuid, uuid, uuid, text, numeric, date, text, text, text, text, date, uuid)
  from public, anon, authenticated;

create or replace function public.log_payment_event(p_payment public.payments, p_event text, p_extra jsonb default '{}'::jsonb)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (p_payment.company_id, 'payment', p_payment.id, p_event, auth.uid(),
          jsonb_build_object('invoice_id', p_payment.invoice_id, 'quote_id', p_payment.quote_id,
                             'payment_type', p_payment.payment_type, 'amount', p_payment.amount,
                             'method', p_payment.method, 'status', p_payment.status) || p_extra)
$$;
revoke execute on function public.log_payment_event(public.payments, text, jsonb) from public, anon, authenticated;

create or replace function public.lock_company_payment(p_payment_id uuid)
returns public.payments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payment public.payments;
begin
  select * into v_payment from public.payments
  where id = p_payment_id and company_id = public.current_company_id()
  for update;
  if not found then
    raise exception 'Paiement introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  return v_payment;
end;
$$;
revoke execute on function public.lock_company_payment(uuid) from public, anon, authenticated;

-- 7. RPCs
drop function if exists public.create_payment(uuid, numeric, date, text, text);
create function public.create_payment(
  p_invoice_id uuid, p_amount numeric, p_paid_at date, p_method text default null, p_notes text default null,
  p_reference text default null, p_bank_name text default null, p_expected_collection_date date default null
)
returns public.payments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invoice public.invoices;
  v_payment public.payments;
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  select * into v_invoice from public.invoices
  where id = p_invoice_id and company_id = public.current_company_id()
  for update;
  if not found then
    raise exception 'Facture introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  if v_invoice.cancelled_at is not null then
    raise exception 'Impossible d''enregistrer un paiement sur une facture annulée.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  v_payment := public.insert_payment_instrument(
    v_invoice.company_id, v_invoice.customer_id, v_invoice.quote_id, p_invoice_id, 'invoice_payment',
    p_amount, p_paid_at, p_method, p_notes, p_reference, p_bank_name, p_expected_collection_date);
  perform public.log_payment_event(v_payment, 'created');
  return v_payment;
end;
$$;

drop function if exists public.record_quote_deposit(uuid, numeric, date, text, text);
create function public.record_quote_deposit(
  p_quote_id uuid, p_amount numeric, p_paid_at date, p_method text, p_notes text default null,
  p_reference text default null, p_bank_name text default null, p_expected_collection_date date default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_quote public.quotes;
  v_payment public.payments;
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  select * into v_quote from public.quotes
  where id = p_quote_id and company_id = public.current_company_id()
  for update;
  if not found then
    raise exception 'Devis introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  if v_quote.status <> 'accepted' or v_quote.archived_at is not null then
    raise exception 'Un acompte ne peut être enregistré que sur un devis accepté.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if exists (select 1 from public.invoices where quote_id = p_quote_id and cancelled_at is null) then
    raise exception 'Une facture existe : enregistrez le paiement sur la facture.' using errcode = 'P0001', detail = 'invoice_exists';
  end if;
  v_payment := public.insert_payment_instrument(
    v_quote.company_id, v_quote.customer_id, v_quote.id, null, 'deposit',
    p_amount, p_paid_at, p_method, p_notes, p_reference, p_bank_name, p_expected_collection_date);
  perform public.log_payment_event(v_payment, 'deposit_recorded');
  return v_payment.id;
end;
$$;

-- Editing is limited to pending entries; collected ones are corrected with reverse_payment (FR-056).
create or replace function public.update_payment(
  p_payment_id uuid, p_amount numeric, p_paid_at date, p_method text default null, p_notes text default null
)
returns public.payments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payment public.payments;
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  v_payment := public.lock_company_payment(p_payment_id);
  if v_payment.status <> 'pending' then
    raise exception 'Seul un paiement en attente peut être modifié ; corrigez un paiement encaissé par une annulation.'
      using errcode = 'P0001', detail = 'payment_not_pending';
  end if;
  if public.initial_payment_status(coalesce(p_method, v_payment.method)) <> 'pending' then
    raise exception 'Un paiement en attente reste un chèque ou une traite.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  update public.payments set
    amount = p_amount,
    paid_at = coalesce(p_paid_at, paid_at),
    method = public.normalize_payment_method(coalesce(p_method, method)),
    notes = nullif(btrim(coalesce(p_notes, '')), '')
  where id = p_payment_id
  returning * into v_payment;
  perform public.log_payment_event(v_payment, 'updated');
  return v_payment;
end;
$$;

create or replace function public.confirm_payment_collection(p_payment_id uuid, p_collected_at date default null)
returns public.payments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payment public.payments;
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  v_payment := public.lock_company_payment(p_payment_id);
  if v_payment.status <> 'pending' then
    raise exception 'Ce paiement n''est plus en attente.' using errcode = 'P0001', detail = 'payment_not_pending';
  end if;
  update public.payments set status = 'collected', collected_at = coalesce(p_collected_at, current_date)
  where id = p_payment_id
  returning * into v_payment;
  perform public.log_payment_event(v_payment, 'payment_collected', jsonb_build_object('collected_at', v_payment.collected_at));
  return v_payment;
end;
$$;

create or replace function public.reject_payment(p_payment_id uuid, p_rejected_at date default null, p_reason text default null)
returns public.payments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payment public.payments;
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  v_payment := public.lock_company_payment(p_payment_id);
  if v_payment.status <> 'pending' then
    raise exception 'Ce paiement n''est plus en attente.' using errcode = 'P0001', detail = 'payment_not_pending';
  end if;
  update public.payments set
    status = 'rejected',
    rejected_at = coalesce(p_rejected_at, current_date),
    rejection_reason = nullif(btrim(coalesce(p_reason, '')), '')
  where id = p_payment_id
  returning * into v_payment;
  perform public.log_payment_event(v_payment, 'payment_rejected', jsonb_build_object('reason', v_payment.rejection_reason));
  return v_payment;
end;
$$;

-- Void is for a pending entry recorded by mistake (FR-058).
create or replace function public.void_payment(p_payment_id uuid, p_reason text default null)
returns public.payments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payment public.payments;
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  v_payment := public.lock_company_payment(p_payment_id);
  if v_payment.status <> 'pending' then
    raise exception 'Seul un paiement en attente peut être annulé ; un paiement encaissé se corrige par une écriture d''annulation.'
      using errcode = 'P0001', detail = 'payment_not_pending';
  end if;
  update public.payments set
    status = 'voided', voided_at = now(), voided_by = auth.uid(),
    void_reason = nullif(btrim(coalesce(p_reason, '')), '')
  where id = p_payment_id
  returning * into v_payment;
  perform public.log_payment_event(v_payment, 'payment_voided', jsonb_build_object('reason', v_payment.void_reason));
  return v_payment;
end;
$$;

-- Administrative reversal of a collected entry, with an optional replacement (FR-057). Not a refund.
create or replace function public.reverse_payment(p_payment_id uuid, p_reason text, p_replacement jsonb default null)
returns public.payments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payment public.payments;
  v_replacement public.payments;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  v_payment := public.lock_company_payment(p_payment_id);
  if v_payment.status <> 'collected' then
    raise exception 'Seul un paiement encaissé peut être corrigé par annulation.' using errcode = 'P0001', detail = 'payment_not_collected';
  end if;
  if v_reason is null then
    raise exception 'Indiquez le motif de la correction.' using errcode = 'P0001', detail = 'invalid_state';
  end if;

  update public.payments set status = 'reversed' where id = p_payment_id returning * into v_payment;

  if p_replacement is not null then
    v_replacement := public.insert_payment_instrument(
      v_payment.company_id, v_payment.customer_id, v_payment.quote_id, v_payment.invoice_id, v_payment.payment_type,
      nullif(p_replacement->>'amount', '')::numeric,
      coalesce(nullif(p_replacement->>'paid_at', '')::date, v_payment.paid_at),
      coalesce(nullif(p_replacement->>'method', ''), v_payment.method),
      p_replacement->>'notes', p_replacement->>'reference', p_replacement->>'bank_name',
      nullif(p_replacement->>'expected_collection_date', '')::date,
      v_payment.id);
  end if;

  insert into public.payment_corrections (company_id, payment_id, kind, reason, replacement_payment_id, recorded_by)
  values (v_payment.company_id, v_payment.id, case when v_replacement.id is null then 'reversal' else 'replacement' end,
          v_reason, v_replacement.id, auth.uid());

  perform public.log_payment_event(v_payment, 'payment_reversed',
    jsonb_build_object('reason', v_reason, 'replacement_payment_id', v_replacement.id, 'replacement_amount', v_replacement.amount));
  return v_payment;
end;
$$;

revoke execute on function public.create_payment(uuid, numeric, date, text, text, text, text, date) from public, anon;
revoke execute on function public.record_quote_deposit(uuid, numeric, date, text, text, text, text, date) from public, anon;
revoke execute on function public.confirm_payment_collection(uuid, date) from public, anon;
revoke execute on function public.reject_payment(uuid, date, text) from public, anon;
revoke execute on function public.reverse_payment(uuid, text, jsonb) from public, anon;
grant execute on function public.create_payment(uuid, numeric, date, text, text, text, text, date) to authenticated;
grant execute on function public.record_quote_deposit(uuid, numeric, date, text, text, text, text, date) to authenticated;
grant execute on function public.confirm_payment_collection(uuid, date) to authenticated;
grant execute on function public.reject_payment(uuid, date, text) to authenticated;
grant execute on function public.reverse_payment(uuid, text, jsonb) to authenticated;

-- 8. Invoice creation applies collected advances only (pending and rejected are not paid).
CREATE OR REPLACE FUNCTION public.create_invoice_from_quote(p_quote_id uuid, p_due_date date)
 RETURNS invoices
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_company_id uuid;
  v_quote public.quotes;
  v_invoice public.invoices;
  v_paid numeric;
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = '42501';
  end if;

  select *
    into v_quote
  from public.quotes
  where id = p_quote_id
    and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Quote not found'
      using errcode = 'P0002';
  end if;

  if v_quote.archived_at is not null then
    raise exception 'Cannot create an invoice from an archived quote'
      using errcode = '55000';
  end if;

  if v_quote.status <> 'accepted' then
    raise exception 'Quote must be accepted before creating an invoice. Current status: %',
      v_quote.status
      using errcode = '55000';
  end if;

  if exists (
    select 1 from public.invoices
    where quote_id = p_quote_id
      and cancelled_at is null
  ) then
    raise exception 'An active invoice already exists for this quote'
      using errcode = '55000';
  end if;

  select coalesce(sum(amount), 0)
    into v_paid
  from public.payments
  where quote_id = p_quote_id
    and payment_type = 'deposit'
    and status = 'collected';

  insert into public.invoices (
    company_id,
    quote_id,
    customer_id,
    invoice_number,
    due_date,
    total,
    balance,
    paid,
    status
  )
  values (
    v_quote.company_id,
    v_quote.id,
    v_quote.customer_id,
    public.next_document_number('invoice'),
    p_due_date,
    v_quote.total,
    greatest(v_quote.total - v_paid, 0),
    v_paid,
    case
      when v_paid >= v_quote.total then 'paid'::public.invoice_status
      when v_paid > 0 then 'partial'::public.invoice_status
      when p_due_date is not null and p_due_date < current_date then 'overdue'::public.invoice_status
      else 'unpaid'::public.invoice_status
    end
  )
  returning * into v_invoice;

  insert into public.document_events (
    company_id,
    document_type,
    document_id,
    event_type,
    actor_id,
    metadata
  )
  values (
    v_company_id,
    'invoice',
    v_invoice.id,
    'created_from_quote',
    auth.uid(),
    jsonb_build_object(
      'quote_id', p_quote_id,
      'quote_number', v_quote.quote_number,
      'customer_id', v_quote.customer_id,
      'total', v_invoice.total,
      'deposit_paid', v_paid
    )
  );

  return v_invoice;
end;
$function$;
