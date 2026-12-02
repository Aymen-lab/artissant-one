-- Controlled beta access (allowlist).
--
-- subscription_settings.registration_mode decides who may create a workshop:
--   'open'        any confirmed account (QA and every existing installation keep this behaviour);
--   'invitation'  only an address on the beta allowlist (beta_admissions).
-- A fresh database (Beta) starts in 'invitation'. Accounts invited into an existing workshop are unaffected:
-- accept_member_invitation() does not create a workshop. The allowlist only gates the creation of a workshop;
-- Supabase Auth sign-up itself stays available so the confirmation and recovery e-mails keep working.
--
-- beta_admissions has RLS and no policies: only the platform RPCs below (administrator + MFA, reason, audit)
-- read or write it.
--
-- Rollback note: restore create_company_with_owner and platform_update_settings from 20261206090000 and
-- 20261207091000, drop the platform_*_admission functions, the table beta_admissions and the column
-- subscription_settings.registration_mode.

alter table public.subscription_settings
  add column registration_mode text not null default 'invitation' check (registration_mode in ('open', 'invitation'));
-- Existing installations (QA) already have workshops and stay open.
update public.subscription_settings set registration_mode = 'open'
where exists (select 1 from public.companies);

create table public.beta_admissions (
  email text primary key check (email = lower(btrim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  note text check (length(note) <= 500),
  created_at timestamptz not null default now(),
  created_by uuid,
  used_at timestamptz,
  company_id uuid references public.companies (id) on delete set null
);
alter table public.beta_admissions enable row level security;
create index beta_admissions_company_idx on public.beta_admissions (company_id);

-- ---------------------------------------------------------------------------------------------------------
-- Onboarding: unchanged except for the admission check before a new workshop is created.

create or replace function public.create_company_with_owner(
  p_name text, p_phone text default null, p_address text default null, p_email text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles;
  v_user auth.users;
  v_company_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentification requise.' using errcode = '42501', detail = 'forbidden_role';
  end if;
  if nullif(btrim(coalesce(p_name, '')), '') is null then
    raise exception 'Le nom de l''atelier est obligatoire.' using errcode = '22023', detail = 'invalid_state';
  end if;

  -- One locked profile row per user serialises concurrent submissions (double click, network retry).
  insert into public.profiles (id, email)
  select v_uid, u.email from auth.users u where u.id = v_uid
  on conflict (id) do nothing;
  select * into v_profile from public.profiles where id = v_uid for update;
  if not found then
    raise exception 'Profil introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;

  -- profiles_company_membership_fkey guarantees this is a real membership: a retry returns it unchanged.
  if v_profile.company_id is not null then
    return v_profile.company_id;
  end if;

  if (select registration_mode from public.subscription_settings where id) = 'invitation' then
    select * into v_user from auth.users where id = v_uid;
    if v_user.email_confirmed_at is null or not exists (
         select 1 from public.beta_admissions a where a.email = lower(v_user.email)) then
      raise exception 'Artissant-One est en bêta sur invitation : cette adresse n''est pas encore admise.'
        using errcode = '42501', detail = 'admission_required';
    end if;
  end if;

  insert into public.companies (name, phone, address, email, owner_id)
  values (btrim(p_name), nullif(btrim(coalesce(p_phone, '')), ''), nullif(btrim(coalesce(p_address, '')), ''),
          nullif(btrim(coalesce(p_email, '')), ''), v_uid)
  returning id into v_company_id;

  insert into public.user_roles (user_id, company_id, role) values (v_uid, v_company_id, 'owner');
  update public.profiles
  set company_id = v_company_id, email = coalesce(email, nullif(btrim(coalesce(p_email, '')), ''))
  where id = v_uid;

  update public.beta_admissions set used_at = now(), company_id = v_company_id
  where email = lower(coalesce(v_user.email, (select email from auth.users where id = v_uid))) and used_at is null;

  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id)
  values (v_company_id, 'company', v_company_id, 'company_created', v_uid);
  return v_company_id;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- Platform administration of the allowlist.

create or replace function public.platform_list_admissions()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.assert_platform_admin();
  return jsonb_build_object(
    'registration_mode', (select registration_mode from public.subscription_settings where id),
    'admissions', coalesce((select jsonb_agg(jsonb_build_object(
        'email', a.email, 'note', a.note, 'created_at', a.created_at, 'used_at', a.used_at,
        'company_name', c.name) order by a.created_at desc)
      from public.beta_admissions a left join public.companies c on c.id = a.company_id), '[]'));
end;
$$;

create or replace function public.platform_add_admission(p_email text, p_note text, p_reason text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := public.assert_platform_admin();
  v_reason text := public.platform_require_reason(p_reason);
  v_email text := lower(btrim(coalesce(p_email, '')));
begin
  insert into public.beta_admissions (email, note, created_by)
  values (v_email, nullif(btrim(coalesce(p_note, '')), ''), v_uid)
  on conflict (email) do nothing;
  if found then
    perform public.platform_audit('admission.added', null, 'beta_admission', v_email, null, null, v_reason);
  end if;
exception
  when check_violation then
    raise exception 'Adresse e-mail invalide.' using errcode = '22023', detail = 'invalid_state';
end;
$$;

-- Removing an admission only blocks a workshop that does not exist yet; an existing workshop is untouched.
create or replace function public.platform_remove_admission(p_email text, p_reason text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_reason text;
  v_email text := lower(btrim(coalesce(p_email, '')));
begin
  perform public.assert_platform_admin();
  v_reason := public.platform_require_reason(p_reason);
  delete from public.beta_admissions where email = v_email;
  if found then
    perform public.platform_audit('admission.removed', null, 'beta_admission', v_email, null, null, v_reason);
  end if;
end;
$$;

-- platform_update_settings additionally accepts registration_mode.
create or replace function public.platform_update_settings(p_settings jsonb, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := public.assert_platform_admin();
  v_reason text := public.platform_require_reason(p_reason);
  v_before public.subscription_settings;
  v_after public.subscription_settings;
  v_days integer[];
begin
  select * into v_before from public.subscription_settings where id for update;
  if p_settings ? 'reminder_days' then
    select array_agg(distinct d order by d desc) into v_days
    from jsonb_array_elements_text(p_settings -> 'reminder_days') d(x), lateral (select x::int) v(d);
  end if;
  if p_settings ? 'default_plan_id' and not exists (
       select 1 from public.subscription_plans where id = (p_settings ->> 'default_plan_id')::uuid and available) then
    raise exception 'La formule par défaut doit exister et être disponible.' using errcode = '22023', detail = 'invalid_state';
  end if;
  update public.subscription_settings set
    trial_enabled = coalesce((p_settings ->> 'trial_enabled')::boolean, trial_enabled),
    trial_days = coalesce((p_settings ->> 'trial_days')::int, trial_days),
    trial_grace_days = coalesce((p_settings ->> 'trial_grace_days')::int, trial_grace_days),
    paid_grace_days = coalesce((p_settings ->> 'paid_grace_days')::int, paid_grace_days),
    default_plan_id = coalesce((p_settings ->> 'default_plan_id')::uuid, default_plan_id),
    reminder_days = coalesce(v_days, reminder_days),
    payment_methods = coalesce((select array_agg(x) from jsonb_array_elements_text(p_settings -> 'payment_methods') x),
                               payment_methods),
    price_tax_treatment = case when p_settings ? 'price_tax_treatment' then nullif(p_settings ->> 'price_tax_treatment', '')
                               else price_tax_treatment end,
    payment_instructions = case when p_settings ? 'payment_instructions'
                                then nullif(btrim(p_settings ->> 'payment_instructions'), '') else payment_instructions end,
    support_email = case when p_settings ? 'support_email' then nullif(btrim(p_settings ->> 'support_email'), '')
                         else support_email end,
    support_phone = case when p_settings ? 'support_phone' then nullif(btrim(p_settings ->> 'support_phone'), '')
                         else support_phone end,
    registration_mode = coalesce(p_settings ->> 'registration_mode', registration_mode),
    updated_at = now(), updated_by = v_uid
  where id returning * into v_after;
  perform public.platform_audit('settings.updated', null, 'subscription_settings', 'global',
    to_jsonb(v_before) - 'updated_at' - 'updated_by', to_jsonb(v_after) - 'updated_at' - 'updated_by', v_reason);
  return to_jsonb(v_after);
exception
  when invalid_text_representation or check_violation or numeric_value_out_of_range then
    raise exception 'Paramètres invalides : vérifiez les durées, les jours de rappel, les moyens de paiement et le contact.'
      using errcode = '22023', detail = 'invalid_state';
end;
$$;

grant execute on function public.platform_list_admissions() to authenticated;
grant execute on function public.platform_add_admission(text, text, text) to authenticated;
grant execute on function public.platform_remove_admission(text, text) to authenticated;
