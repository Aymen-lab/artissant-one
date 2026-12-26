-- Settlement hardening (review of 20261226090000).
--
-- 1. One lock order for every money movement on a job: root quote, then invoice, then payment.
--    create_payment now locks the quote before the invoice (record_quote_deposit locks the quote;
--    lock_company_payment already does quote -> invoice -> payment for update/confirm/reject/void/revert/reverse),
--    and the cap trigger takes the quote lock before the invoice lock. A concurrent advance and invoice payment
--    on the same job therefore serialise and cannot both pass the cap.
-- 2. One active invoice per job (create_invoice_from_quote already refuses a second one under the quote lock):
--    enforced by a unique partial index. Both cap branches use the same ceiling: the job's current contract
--    (current_contract_amount, else total), counting pending + collected advances and payments on the job's
--    active invoice. An invoice without a quote (legacy) keeps its own total as ceiling.
-- 3. Allocations follow the advance: an allocation is removed when its advance leaves 'collected'
--    (reverse_payment; revert_payment_collection already refuses allocated advances, reject/void apply to
--    pending only). The paid amount never read allocations, so removing one changes no total; a replacement
--    advance is allocated once when it is collected. The allocated amount is capped at the invoice remainder.
-- 4. set_quote_payment_deadlines: accepted root only; balance deadline not before the advance deadline.
--
-- Rollback note: drop index invoices_one_active_per_quote; restore create_payment from 20261206091000,
-- validate_payment_not_overpay / allocate_collected_deposit / set_quote_payment_deadlines from 20261226090000,
-- and the trigger trg_allocate_collected_deposit as created there.

-- ---------------------------------------------------------------------------------------------------------
-- 2. One active invoice per job.

do $$
begin
  if exists (select quote_id from public.invoices where quote_id is not null and cancelled_at is null
             group by quote_id having count(*) > 1) then
    raise exception 'Several active invoices share a quote: resolve them before applying this migration.';
  end if;
end $$;
create unique index if not exists invoices_one_active_per_quote
  on public.invoices (quote_id) where quote_id is not null and cancelled_at is null;

-- ---------------------------------------------------------------------------------------------------------
-- 1. Lock order in create_payment (latest: 20261206091000; same signature and grants).

CREATE OR REPLACE FUNCTION public.create_payment(p_invoice_id uuid, p_amount numeric, p_paid_at date, p_method text DEFAULT NULL::text, p_notes text DEFAULT NULL::text, p_reference text DEFAULT NULL::text, p_bank_name text DEFAULT NULL::text, p_expected_collection_date date DEFAULT NULL::date, p_request_id uuid DEFAULT NULL::uuid)
 RETURNS payments
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_invoice public.invoices;
  v_payment public.payments;
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  -- Canonical lock order quote -> invoice -> payment (same as record_quote_deposit and lock_company_payment).
  perform 1 from public.quotes q
  where q.id = (select i.quote_id from public.invoices i
                where i.id = p_invoice_id and i.company_id = public.current_company_id())
  for update;
  select * into v_invoice from public.invoices
  where id = p_invoice_id and company_id = public.current_company_id()
  for update;
  if not found then
    raise exception 'Facture introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  -- A retried request (same client request id) returns the payment it already recorded.
  v_payment := public.replayed_payment(v_invoice.company_id, p_request_id, 'invoice_payment', p_invoice_id, p_amount);
  if v_payment.id is not null then
    return v_payment;
  end if;
  if v_invoice.cancelled_at is not null then
    raise exception 'Impossible d''enregistrer un paiement sur une facture annulée.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  v_payment := public.insert_payment_instrument(
    v_invoice.company_id, v_invoice.customer_id, v_invoice.quote_id, p_invoice_id, 'invoice_payment',
    p_amount, p_paid_at, p_method, p_notes, p_reference, p_bank_name, p_expected_collection_date, null, p_request_id);
  perform public.log_payment_event(v_payment, 'created');
  return v_payment;
end;
$function$;

-- ---------------------------------------------------------------------------------------------------------
-- 1 + 2. One cap per job, one lock order.

create or replace function public.validate_payment_not_overpay()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_invoice public.invoices;
  v_quote_id uuid;
  v_other numeric;
  v_cap numeric;
begin
  if new.status not in ('pending', 'collected') then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.amount = old.amount
     and ((new.status = 'collected' and old.status = 'pending') or (new.status = 'pending' and old.status = 'collected')) then
    return new; -- confirming or un-confirming a collection changes no promised amount
  end if;
  if new.amount is null or new.amount <= 0 then
    raise exception 'Le montant doit être positif.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if new.company_id is null or new.customer_id is null then
    raise exception 'Payment company and customer are required' using errcode = '23502';
  end if;

  if new.payment_type = 'deposit' then
    v_quote_id := new.quote_id;
  else
    select i.quote_id into v_quote_id from public.invoices i where i.id = new.invoice_id;
  end if;

  -- Quote first, then invoice.
  if v_quote_id is not null then
    select coalesce(q.current_contract_amount, q.total) into v_cap from public.quotes q
    where q.id = v_quote_id and q.company_id = new.company_id and q.customer_id = new.customer_id
    for update;
    if not found then
      raise exception 'Devis introuvable pour cet acompte.' using errcode = 'P0002', detail = 'not_found';
    end if;
  end if;

  if new.payment_type <> 'deposit' then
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
    if v_quote_id is null then
      v_cap := v_invoice.total; -- legacy invoice without a quote
    end if;
  end if;

  select coalesce(sum(p.amount), 0) into v_other from public.payments p
  where p.status in ('pending', 'collected')
    and p.id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid)
    and ((v_quote_id is not null and p.payment_type = 'deposit' and p.quote_id = v_quote_id)
         or (p.payment_type = 'invoice_payment'
             and p.invoice_id in (select i.id from public.invoices i
                                  where i.cancelled_at is null
                                    and (i.id = new.invoice_id or (v_quote_id is not null and i.quote_id = v_quote_id)))));
  if v_other + new.amount > v_cap then
    raise exception 'Le montant dépasse le reste à couvrir (contrat %, déjà encaissé ou en attente %).', v_cap, v_other
      using errcode = 'P0001', detail = 'amount_exceeds_remaining';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 3. Allocations follow the advance's collected state.

create or replace function public.allocate_collected_deposit()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_invoice public.invoices;
  v_amount numeric;
begin
  if new.payment_type <> 'deposit' then
    return null;
  end if;

  -- An advance that is no longer collected (reversed) is no longer deducted.
  if tg_op = 'UPDATE' and old.status = 'collected' and new.status <> 'collected' then
    delete from public.invoice_advance_allocations where payment_id = new.id;
    return null;
  end if;

  if new.status = 'collected' and (tg_op = 'INSERT' or old.status is distinct from 'collected') then
    select * into v_invoice from public.invoices i
    where i.quote_id = new.quote_id and i.company_id = new.company_id
      and i.issue_state = 'issued' and i.cancelled_at is null;
    if not found then
      return null;
    end if;
    select v_invoice.total - coalesce(sum(a.amount), 0) into v_amount
    from public.invoice_advance_allocations a where a.invoice_id = v_invoice.id;
    v_amount := least(new.amount, v_amount);
    if v_amount > 0 then
      insert into public.invoice_advance_allocations (company_id, invoice_id, payment_id, amount)
      values (v_invoice.company_id, v_invoice.id, new.id, v_amount)
      on conflict (payment_id) do nothing;
    end if;
  end if;
  return null;
end;
$$;
revoke all on function public.allocate_collected_deposit() from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------
-- 4. Deadlines: accepted root only, coherent order.

create or replace function public.set_quote_payment_deadlines(
  p_quote_id uuid, p_advance_due_date date, p_balance_due_date date
)
returns public.quotes
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_quote public.quotes;
begin
  perform public.assert_company_role(variadic array['owner','admin','sales']::public.app_role[]);
  select * into v_quote from public.quotes
  where id = p_quote_id and company_id = public.current_company_id()
  for update;
  if not found then
    raise exception 'Devis introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  if v_quote.quote_type = 'amendment' then
    raise exception 'Les échéances se fixent sur le devis d''origine.' using errcode = 'P0001', detail = 'not_root_quote';
  end if;
  if v_quote.archived_at is not null or v_quote.status <> 'accepted' then
    raise exception 'Les échéances se fixent sur un devis accepté.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if p_advance_due_date is not null and p_balance_due_date is not null and p_balance_due_date < p_advance_due_date then
    raise exception 'L''échéance du solde ne peut pas précéder celle de l''acompte.' using errcode = 'P0001', detail = 'invalid_state';
  end if;

  update public.quotes
  set advance_due_date = p_advance_due_date, balance_due_date = p_balance_due_date
  where id = v_quote.id
  returning * into v_quote;

  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_quote.company_id, 'quote', v_quote.id, 'payment_deadlines_set', auth.uid(),
          jsonb_build_object('advance_due_date', v_quote.advance_due_date, 'balance_due_date', v_quote.balance_due_date));
  return v_quote;
end;
$$;
