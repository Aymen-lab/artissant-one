-- Fix payment creation audit for quote deposits.
-- Deposits intentionally have invoice_id = null, so the old audit trigger
-- could insert document_events.company_id = null while resolving via invoices.

create or replace function public.audit_payment_creation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invoice public.invoices;
  v_company_id uuid;
begin
  if new.payment_type = 'deposit' then
    -- record_quote_deposit() writes the deposit_recorded audit event explicitly.
    return new;
  end if;

  select *
    into v_invoice
  from public.invoices
  where id = new.invoice_id;

  v_company_id := coalesce(new.company_id, v_invoice.company_id);
  if v_company_id is null then
    raise exception 'Cannot audit payment creation without company context'
      using errcode = '23502';
  end if;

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
    new.id,
    'created',
    auth.uid(),
    jsonb_build_object(
      'invoice_id', new.invoice_id,
      'quote_id', new.quote_id,
      'payment_type', new.payment_type,
      'amount', new.amount,
      'method', new.method,
      'paid_at', new.paid_at
    )
  );

  return new;
end;
$$;
