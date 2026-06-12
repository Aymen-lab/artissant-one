-- Regression fixes after production-safety pass.
-- Keep tenant isolation and RPC-only state transitions for protected records.

-- Customers must remain readable only inside the active company.
drop policy if exists "company read customers" on public.customers;
create policy "company read customers" on public.customers
  for select to authenticated
  using (company_id = public.current_company_id());

-- Company ownership is created only by create_company_with_owner().
drop policy if exists "Self insert initial owner role" on public.user_roles;

-- Direct invoice updates are already blocked by RLS. These triggers also blocked
-- trusted RPC/recalculation paths, so remove them and keep state changes in RPCs.
drop trigger if exists trg_prevent_direct_invoice_state_change on public.invoices;
drop function if exists public.prevent_direct_invoice_state_change();

drop trigger if exists trg_prevent_edit_locked_invoice on public.invoices;
drop function if exists public.prevent_edit_locked_invoice();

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

  if p_amount is null or p_amount <= 0 then
    raise exception 'Payment amount must be positive'
      using errcode = '22023';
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

  if not found then
    raise exception 'Invoice not found for current company'
      using errcode = 'P0002';
  end if;

  if v_invoice.cancelled_at is not null then
    raise exception 'Cannot update payments on a cancelled invoice'
      using errcode = '55000';
  end if;

  if p_amount > v_invoice.total then
    raise exception 'Payment amount cannot exceed invoice total'
      using errcode = '22023';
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
