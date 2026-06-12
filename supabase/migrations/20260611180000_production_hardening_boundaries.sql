-- Production hardening boundaries.
-- Tenant membership, quote lifecycle, follow-up writes, and invoice recreation.

create or replace function public.set_profile_company_id(
  p_user_id uuid,
  p_company_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_user_id <> auth.uid() then
    raise exception 'Cannot set another user profile company' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.companies c
    where c.id = p_company_id
      and c.owner_id = auth.uid()
  ) then
    raise exception 'Cannot attach profile to an unauthorized company' using errcode = '42501';
  end if;

  perform set_config('app.allow_profile_company_change', 'on', true);

  update public.profiles
  set company_id = p_company_id
  where id = p_user_id
    and company_id is null;

  if not found then
    raise exception 'Profile company is already set or profile was not found' using errcode = '55000';
  end if;
end;
$$;

grant execute on function public.set_profile_company_id(uuid, uuid) to authenticated;

create or replace function public.prevent_profile_company_change()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.company_id is distinct from old.company_id
     and coalesce(current_setting('app.allow_profile_company_change', true), '') <> 'on' then
    raise exception 'Cannot change company_id on profile directly; use a trusted RPC'
      using errcode = '55000';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_profile_company_change on public.profiles;
create trigger trg_prevent_profile_company_change
  before update on public.profiles
  for each row execute function public.prevent_profile_company_change();

create or replace function public.create_company_with_owner(
  p_name text,
  p_phone text default null,
  p_address text default null,
  p_email text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_company_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if nullif(trim(p_name), '') is null then
    raise exception 'Company name is required' using errcode = '22023';
  end if;

  select company_id
  into v_company_id
  from public.profiles
  where id = v_user_id
  for update;

  if not found then
    insert into public.profiles (id, email)
    values (v_user_id, nullif(trim(p_email), ''))
    on conflict (id) do nothing;
  elsif v_company_id is not null then
    insert into public.user_roles (user_id, company_id, role)
    values (v_user_id, v_company_id, 'owner'::public.app_role)
    on conflict do nothing;

    return v_company_id;
  end if;

  insert into public.companies (name, phone, address, email, owner_id)
  values (
    trim(p_name),
    nullif(trim(p_phone), ''),
    nullif(trim(p_address), ''),
    nullif(trim(p_email), ''),
    v_user_id
  )
  returning id into v_company_id;

  insert into public.user_roles (user_id, company_id, role)
  values (v_user_id, v_company_id, 'owner'::public.app_role)
  on conflict do nothing;

  perform public.set_profile_company_id(v_user_id, v_company_id);

  update public.profiles
  set email = coalesce(email, nullif(trim(p_email), ''))
  where id = v_user_id;

  return v_company_id;
end;
$$;

grant execute on function public.create_company_with_owner(text, text, text, text) to authenticated;

create or replace function public.validate_quote_status_transition(
  p_old_status quote_status,
  p_new_status quote_status
)
returns boolean
language plpgsql
immutable
as $$
begin
  if p_old_status = 'draft' then
    return p_new_status in ('sent', 'rejected', 'draft');
  elsif p_old_status = 'sent' then
    return p_new_status in ('follow_up', 'accepted', 'rejected', 'sent', 'draft');
  elsif p_old_status = 'follow_up' then
    return p_new_status in ('accepted', 'rejected', 'follow_up', 'sent', 'draft');
  elsif p_old_status = 'rejected' then
    return p_new_status in ('draft', 'sent', 'rejected');
  elsif p_old_status = 'accepted' then
    return p_new_status = 'accepted';
  else
    return false;
  end if;
end;
$$;

drop policy if exists "company write quotes" on public.quotes;
drop policy if exists "company update quotes" on public.quotes;
drop policy if exists "company delete quotes" on public.quotes;

create or replace function public.set_quote_status(
  p_quote_id uuid,
  p_status text
)
returns public.quotes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_quote public.quotes;
  v_status public.quote_status;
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
    'status_changed',
    auth.uid(),
    jsonb_build_object('status', v_status)
  );

  return v_quote;
end;
$$;

grant execute on function public.set_quote_status(uuid, text) to authenticated;

create or replace function public.prevent_locked_quote_content_change()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_content_changed boolean;
begin
  v_content_changed :=
    new.customer_id is distinct from old.customer_id
    or new.project_name is distinct from old.project_name
    or new.notes is distinct from old.notes
    or new.conditions is distinct from old.conditions
    or new.subtotal is distinct from old.subtotal
    or new.discount is distinct from old.discount
    or new.transport is distinct from old.transport
    or new.installation is distinct from old.installation
    or new.tax_rate is distinct from old.tax_rate
    or new.tax_amount is distinct from old.tax_amount
    or new.total is distinct from old.total;

  if v_content_changed
     and (
       old.archived_at is not null
       or old.status = 'accepted'::public.quote_status
       or exists (
         select 1 from public.invoices i
         where i.quote_id = old.id
           and i.cancelled_at is null
       )
     ) then
    raise exception 'Cannot change customer, project, or financial fields on accepted, invoiced, or archived quotes'
      using errcode = '55000';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_prevent_locked_quote_content_change on public.quotes;
create trigger trg_prevent_locked_quote_content_change
  before update on public.quotes
  for each row execute function public.prevent_locked_quote_content_change();

create or replace function public.prevent_locked_quote_line_change()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_quote_id uuid;
begin
  if tg_op = 'DELETE' then
    v_quote_id := old.quote_id;
  else
    v_quote_id := new.quote_id;
  end if;

  if exists (
    select 1
    from public.quotes q
    where q.id = v_quote_id
      and (
        q.archived_at is not null
        or q.status = 'accepted'::public.quote_status
        or exists (
          select 1 from public.invoices i
          where i.quote_id = q.id
            and i.cancelled_at is null
        )
      )
  ) then
    raise exception 'Cannot change quote lines on accepted, invoiced, or archived quotes'
      using errcode = '55000';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_locked_quote_line_update on public.quote_lines;
create trigger trg_prevent_locked_quote_line_update
  before update or delete on public.quote_lines
  for each row execute function public.prevent_locked_quote_line_change();

drop trigger if exists trg_prevent_locked_quote_line_insert on public.quote_lines;
create trigger trg_prevent_locked_quote_line_insert
  before insert on public.quote_lines
  for each row execute function public.prevent_locked_quote_line_change();

create or replace function public.create_invoice_from_quote(
  p_quote_id uuid,
  p_due_date date
)
returns public.invoices
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_quote public.quotes;
  v_invoice public.invoices;
begin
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

  if v_quote.total <= 0 then
    raise exception 'Quote total must be positive (current: %)', v_quote.total
      using errcode = '55000';
  end if;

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
    v_quote.total,
    0,
    'unpaid'::public.invoice_status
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
      'total', v_invoice.total
    )
  );

  return v_invoice;
end;
$$;

grant execute on function public.create_invoice_from_quote(uuid, date) to authenticated;

drop policy if exists "company write follow_ups" on public.follow_ups;
drop policy if exists "company update follow_ups" on public.follow_ups;
drop policy if exists "company delete follow_ups" on public.follow_ups;

drop policy if exists "company read follow_ups" on public.follow_ups;
create policy "company read follow_ups" on public.follow_ups
  for select to authenticated
  using (company_id = public.current_company_id());
