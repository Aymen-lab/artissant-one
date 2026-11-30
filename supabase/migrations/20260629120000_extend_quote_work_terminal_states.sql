-- Add terminal operational states for accepted quotes without introducing a chantier table.

alter table public.quotes
  drop constraint if exists quotes_work_status_check,
  add constraint quotes_work_status_check
    check (work_status in (
      'not_started',
      'materials_purchase',
      'in_production',
      'ready',
      'installation_scheduled',
      'completed',
      'cancelled'
    ));

create or replace function public.set_quote_work_status(
  p_quote_id uuid,
  p_work_status text,
  p_planned_installation_date date default null
)
returns public.quotes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_quote public.quotes;
  v_status text := coalesce(nullif(trim(coalesce(p_work_status, '')), ''), 'not_started');
begin
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = '42501';
  end if;

  if v_status not in (
    'not_started',
    'materials_purchase',
    'in_production',
    'ready',
    'installation_scheduled',
    'completed',
    'cancelled'
  ) then
    raise exception 'Invalid quote work status: %', v_status
      using errcode = '22023';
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

  if v_quote.status <> 'accepted' then
    raise exception 'Quote must be accepted before updating work status'
      using errcode = '55000';
  end if;

  if v_quote.archived_at is not null then
    raise exception 'Cannot update work status on an archived quote'
      using errcode = '55000';
  end if;

  update public.quotes
  set work_status = v_status,
      planned_installation_date = case
        when v_status in ('completed', 'cancelled') then planned_installation_date
        else p_planned_installation_date
      end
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
      when v_status = 'completed' then 'work_completed'
      when v_status = 'cancelled' then 'work_cancelled'
      else 'work_status_updated'
    end,
    auth.uid(),
    jsonb_build_object(
      'work_status', v_status,
      'planned_installation_date', p_planned_installation_date
    )
  );

  return v_quote;
end;
$$;

grant execute on function public.set_quote_work_status(uuid, text, date) to authenticated;
