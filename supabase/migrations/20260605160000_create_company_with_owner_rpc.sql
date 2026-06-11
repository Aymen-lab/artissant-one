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

    select company_id
    into v_company_id
    from public.profiles
    where id = v_user_id
    for update;
  end if;

  if v_company_id is not null then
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

  update public.profiles
  set
    company_id = v_company_id,
    email = coalesce(email, nullif(trim(p_email), ''))
  where id = v_user_id;

  return v_company_id;
end;
$$;

grant execute on function public.create_company_with_owner(text, text, text, text) to authenticated;
