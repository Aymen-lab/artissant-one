-- Payment RPC and overpayment guard.
-- New migration only: do not rely on frontend math for invoice balances.

create or replace function public.validate_payment_not_overpay()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_invoice public.invoices;
  v_other_paid numeric;
begin
  if tg_op = 'UPDATE'
     and new.voided_at is not null then
    return new;
  end if;

  select *
    into v_invoice
  from public.invoices
  where id = new.invoice_id
  for update;

  if not found then
    raise exception 'Invoice not found for payment'
      using errcode = 'P0002';
  end if;

  if v_invoice.cancelled_at is not null then
    raise exception 'Cannot add or update payments on a cancelled invoice'
      using errcode = '55000';
  end if;

  if new.amount is null or new.amount <= 0 then
    raise exception 'Payment amount must be positive'
      using errcode = '22023';
  end if;

  select coalesce(sum(amount), 0)
    into v_other_paid
  from public.payments
  where invoice_id = new.invoice_id
    and voided_at is null
    and id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid);

  if v_other_paid + new.amount > v_invoice.total then
    raise exception 'Payment would exceed invoice total. Existing active payments: %, new amount: %, invoice total: %',
      v_other_paid, new.amount, v_invoice.total
      using errcode = '22023';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_validate_payment_not_overpay on public.payments;
create trigger trg_validate_payment_not_overpay
  before insert or update on public.payments
  for each row execute function public.validate_payment_not_overpay();

create or replace function public.create_payment(
  p_invoice_id uuid,
  p_amount numeric,
  p_paid_at date,
  p_method text default null,
  p_notes text default null
)
returns public.payments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_invoice public.invoices;
  v_payment public.payments;
begin
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = '42501';
  end if;

  select *
    into v_invoice
  from public.invoices
  where id = p_invoice_id
    and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Invoice not found'
      using errcode = 'P0002';
  end if;

  if v_invoice.cancelled_at is not null then
    raise exception 'Cannot add payment to a cancelled invoice'
      using errcode = '55000';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'Payment amount must be positive'
      using errcode = '22023';
  end if;

  insert into public.payments (
    invoice_id,
    amount,
    paid_at,
    method,
    notes
  )
  values (
    p_invoice_id,
    p_amount,
    coalesce(p_paid_at, current_date),
    nullif(trim(coalesce(p_method, '')), ''),
    nullif(trim(coalesce(p_notes, '')), '')
  )
  returning * into v_payment;

  return v_payment;
end;
$$;

grant execute on function public.create_payment(uuid, numeric, date, text, text) to authenticated;

create or replace function public.update_payment(
  p_payment_id uuid,
  p_amount numeric,
  p_paid_at date,
  p_method text default null,
  p_notes text default null
)
returns public.payments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_payment public.payments;
  v_invoice public.invoices;
begin
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = '42501';
  end if;

  select p.*
    into v_payment
  from public.payments p
  join public.invoices i on i.id = p.invoice_id
  where p.id = p_payment_id
    and i.company_id = v_company_id
  for update;

  if not found then
    raise exception 'Payment not found'
      using errcode = 'P0002';
  end if;

  if v_payment.voided_at is not null then
    raise exception 'Cannot update a voided payment'
      using errcode = '55000';
  end if;

  select *
    into v_invoice
  from public.invoices
  where id = v_payment.invoice_id
    and company_id = v_company_id
  for update;

  if v_invoice.cancelled_at is not null then
    raise exception 'Cannot update payments on a cancelled invoice'
      using errcode = '55000';
  end if;

  update public.payments
  set amount = p_amount,
      paid_at = coalesce(p_paid_at, paid_at),
      method = nullif(trim(coalesce(p_method, '')), ''),
      notes = nullif(trim(coalesce(p_notes, '')), '')
  where id = p_payment_id
  returning * into v_payment;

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
    'payment',
    p_payment_id,
    'updated',
    auth.uid(),
    jsonb_build_object(
      'invoice_id', v_payment.invoice_id,
      'amount', v_payment.amount,
      'paid_at', v_payment.paid_at,
      'method', v_payment.method
    )
  );

  return v_payment;
end;
$$;

grant execute on function public.update_payment(uuid, numeric, date, text, text) to authenticated;
