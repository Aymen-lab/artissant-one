-- Tighten quote commercial transitions and keep status changes RPC-only.

create or replace function public.validate_quote_status_transition(
  p_old_status quote_status,
  p_new_status quote_status
)
returns boolean
language plpgsql
immutable
as $$
begin
  if p_old_status = p_new_status then
    return true;
  elsif p_old_status = 'draft' then
    return p_new_status = 'sent';
  elsif p_old_status = 'sent' then
    return p_new_status in ('follow_up', 'accepted', 'rejected');
  elsif p_old_status = 'follow_up' then
    return p_new_status in ('accepted', 'rejected');
  elsif p_old_status in ('accepted', 'rejected') then
    return false;
  else
    return false;
  end if;
end;
$$;

create or replace function public.set_quote_status(
  p_quote_id uuid,
  p_status text,
  p_reason text default null
)
returns public.quotes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_quote public.quotes;
  v_old_status public.quote_status;
  v_status public.quote_status;
  v_valid_line_exists boolean;
begin
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = '42501';
  end if;

  v_status := p_status::public.quote_status;

  select *
    into v_quote
  from public.quotes
  where id = p_quote_id
    and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Quote not found' using errcode = 'P0002';
  end if;

  if v_quote.archived_at is not null then
    raise exception 'Cannot change status of an archived quote' using errcode = '55000';
  end if;

  if exists (
    select 1 from public.invoices
    where quote_id = p_quote_id
      and cancelled_at is null
  ) then
    raise exception 'Cannot change status of a quote with an active invoice'
      using errcode = '55000';
  end if;

  if not public.validate_quote_status_transition(v_quote.status, v_status) then
    raise exception 'Invalid quote status transition from % to %', v_quote.status, v_status
      using errcode = '55000';
  end if;

  v_old_status := v_quote.status;

  if v_quote.status = 'draft' and v_status = 'sent' then
    select exists (
      select 1
      from public.quote_lines
      where quote_id = p_quote_id
        and quantity > 0
        and unit_price > 0
        and total > 0
    )
    into v_valid_line_exists;

    if v_quote.customer_id is null or coalesce(v_quote.total, 0) <= 0 or not v_valid_line_exists then
      raise exception 'Quote must have a customer, a positive total, and at least one valid line before sending'
        using errcode = '55000';
    end if;
  end if;

  update public.quotes
  set status = v_status
  where id = p_quote_id
  returning * into v_quote;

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
    'quote',
    p_quote_id,
    case
      when v_status = 'sent' then 'quote_sent'
      when v_status = 'accepted' then 'quote_accepted'
      when v_status = 'rejected' then 'quote_rejected'
      else 'status_changed'
    end,
    auth.uid(),
    jsonb_strip_nulls(jsonb_build_object(
      'from_status', v_old_status,
      'status', v_status,
      'reason', nullif(trim(coalesce(p_reason, '')), '')
    ))
  );

  return v_quote;
end;
$$;

grant execute on function public.set_quote_status(uuid, text, text) to authenticated;
