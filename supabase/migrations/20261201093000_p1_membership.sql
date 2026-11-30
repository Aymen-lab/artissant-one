-- Phase 1 (Integrity foundation), T020: membership management (Owner only, D06.7) and an invitation
-- acceptance path, so invited Admin/Sales users can finally be attached to a company.

create table if not exists public.member_invitations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  email text not null check (email = lower(btrim(email)) and position('@' in email) > 1),
  role public.app_role not null default 'sales' check (role <> 'owner'),
  invited_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  accepted_by uuid references auth.users (id),
  revoked_at timestamptz
);
create unique index if not exists member_invitations_one_open_per_email
  on public.member_invitations (company_id, email)
  where accepted_at is null and revoked_at is null;
alter table public.member_invitations enable row level security;
-- No client policies: invitations are read and written only through the RPCs below.
revoke all on public.member_invitations from anon, authenticated;

-- The self-assignment guard stays; a transaction-local flag set only by accept_member_invitation()
-- lets an invitee receive the role the Owner chose.
create or replace function public.prevent_self_role_assignment()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.user_id = auth.uid() and new.role <> 'owner'
     and coalesce(current_setting('app.allow_member_role_assignment', true), '') <> 'on' then
    raise exception 'Cannot self-assign role %', new.role using errcode = '55000';
  end if;
  return new;
end;
$$;

create or replace function public.invite_member(p_email text, p_role public.app_role default 'sales')
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_id uuid;
begin
  perform public.assert_company_role(variadic array['owner']::public.app_role[]);
  v_company_id := public.current_company_id();
  if position('@' in v_email) < 2 then
    raise exception 'Adresse e-mail invalide.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if p_role = 'owner' then
    raise exception 'Le rôle Propriétaire ne peut pas être attribué par invitation.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if exists (
    select 1 from public.user_roles ur join auth.users u on u.id = ur.user_id
    where ur.company_id = v_company_id and lower(u.email) = v_email
  ) then
    raise exception 'Cette personne fait déjà partie de l''atelier.' using errcode = 'P0001', detail = 'invalid_state';
  end if;

  update public.member_invitations set revoked_at = now()
  where company_id = v_company_id and email = v_email and accepted_at is null and revoked_at is null;

  insert into public.member_invitations (company_id, email, role, invited_by)
  values (v_company_id, v_email, coalesce(p_role, 'sales'), auth.uid())
  returning id into v_id;

  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_company_id, 'member', v_id, 'member_invited', auth.uid(), jsonb_build_object('email', v_email, 'role', p_role));
  return v_id;
end;
$$;

create or replace function public.revoke_invitation(p_invitation_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
begin
  perform public.assert_company_role(variadic array['owner']::public.app_role[]);
  v_company_id := public.current_company_id();
  update public.member_invitations set revoked_at = now()
  where id = p_invitation_id and company_id = v_company_id and accepted_at is null and revoked_at is null;
  if not found then
    raise exception 'Invitation introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id)
  values (v_company_id, 'member', p_invitation_id, 'invitation_revoked', auth.uid());
  return p_invitation_id;
end;
$$;

-- Called by a signed-in user without a company. Attaches them to the company of their newest open
-- invitation (matched on the account e-mail) with the invited role. Returns the company id or null.
create or replace function public.accept_member_invitation()
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_invitation public.member_invitations;
begin
  if v_uid is null then
    raise exception 'Authentification requise.' using errcode = '42501', detail = 'forbidden_role';
  end if;
  if exists (select 1 from public.profiles where id = v_uid and company_id is not null) then
    return (select company_id from public.profiles where id = v_uid);
  end if;
  select lower(email) into v_email from auth.users where id = v_uid;

  select * into v_invitation from public.member_invitations
  where email = v_email and accepted_at is null and revoked_at is null
  order by created_at desc
  limit 1
  for update;
  if not found then
    return null;
  end if;

  perform set_config('app.allow_profile_company_change', 'on', true);
  update public.profiles set company_id = v_invitation.company_id where id = v_uid and company_id is null;
  perform set_config('app.allow_profile_company_change', '', true);
  if not found then
    raise exception 'Profil introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;

  perform set_config('app.allow_member_role_assignment', 'on', true);
  insert into public.user_roles (user_id, company_id, role)
  values (v_uid, v_invitation.company_id, v_invitation.role)
  on conflict (user_id, company_id) do update set role = excluded.role;
  perform set_config('app.allow_member_role_assignment', '', true);

  update public.member_invitations set accepted_at = now(), accepted_by = v_uid where id = v_invitation.id;
  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_invitation.company_id, 'member', v_invitation.id, 'invitation_accepted', v_uid,
          jsonb_build_object('role', v_invitation.role));
  return v_invitation.company_id;
end;
$$;

create or replace function public.set_member_role(p_user_id uuid, p_role public.app_role)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_current public.app_role;
begin
  perform public.assert_company_role(variadic array['owner']::public.app_role[]);
  v_company_id := public.current_company_id();
  select role into v_current from public.user_roles where user_id = p_user_id and company_id = v_company_id for update;
  if not found then
    raise exception 'Membre introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  if v_current = 'owner' or p_role = 'owner' then
    raise exception 'Le rôle Propriétaire ne peut pas être modifié ici.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  update public.user_roles set role = p_role where user_id = p_user_id and company_id = v_company_id;
  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_company_id, 'member', p_user_id, 'member_role_changed', auth.uid(),
          jsonb_build_object('from', v_current, 'to', p_role));
  return p_user_id;
end;
$$;

create or replace function public.remove_member(p_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_current public.app_role;
begin
  perform public.assert_company_role(variadic array['owner']::public.app_role[]);
  v_company_id := public.current_company_id();
  select role into v_current from public.user_roles where user_id = p_user_id and company_id = v_company_id for update;
  if not found then
    raise exception 'Membre introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  if v_current = 'owner' then
    raise exception 'Le propriétaire ne peut pas être retiré de l''atelier.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  delete from public.user_roles where user_id = p_user_id and company_id = v_company_id;
  perform set_config('app.allow_profile_company_change', 'on', true);
  update public.profiles set company_id = null where id = p_user_id and company_id = v_company_id;
  perform set_config('app.allow_profile_company_change', '', true);
  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_company_id, 'member', p_user_id, 'member_removed', auth.uid(), jsonb_build_object('role', v_current));
  return p_user_id;
end;
$$;

-- Owner view of members and open invitations (profiles of other users are not readable under RLS).
create or replace function public.get_company_members()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
begin
  perform public.assert_company_role(variadic array['owner']::public.app_role[]);
  v_company_id := public.current_company_id();
  return jsonb_build_object(
    'members', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', ur.user_id, 'role', ur.role, 'email', u.email,
                                          'full_name', p.full_name)
                       order by case ur.role when 'owner' then 1 when 'admin' then 2 else 3 end, u.email)
      from public.user_roles ur
      join auth.users u on u.id = ur.user_id
      left join public.profiles p on p.id = ur.user_id
      where ur.company_id = v_company_id), '[]'::jsonb),
    'invitations', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'email', i.email, 'role', i.role, 'created_at', i.created_at)
                       order by i.created_at desc)
      from public.member_invitations i
      where i.company_id = v_company_id and i.accepted_at is null and i.revoked_at is null), '[]'::jsonb)
  );
end;
$$;

revoke execute on function public.invite_member(text, public.app_role) from public, anon;
revoke execute on function public.revoke_invitation(uuid) from public, anon;
revoke execute on function public.accept_member_invitation() from public, anon;
revoke execute on function public.set_member_role(uuid, public.app_role) from public, anon;
revoke execute on function public.remove_member(uuid) from public, anon;
revoke execute on function public.get_company_members() from public, anon;
grant execute on function public.invite_member(text, public.app_role) to authenticated;
grant execute on function public.revoke_invitation(uuid) to authenticated;
grant execute on function public.accept_member_invitation() to authenticated;
grant execute on function public.set_member_role(uuid, public.app_role) to authenticated;
grant execute on function public.remove_member(uuid) to authenticated;
grant execute on function public.get_company_members() to authenticated;
