-- Database hardening A: tenant authorization and the externally callable surface.
--
-- Confirmed vulnerability (QA probe, rolled back): a user without a profile row could INSERT a profile with
-- any company_id (profiles had client INSERT/UPDATE; the company guard covered UPDATE only), immediately read
-- that tenant through current_company_id(), and create_company_with_owner() then granted them OWNER of it
-- (legacy "profile already has a company" branch).
--
-- 1. Membership (user_roles) is the authority. profiles.company_id only selects the active company and is now
--    a composite foreign key onto user_roles(user_id, company_id): a profile can never point at a company the
--    user is not a member of, and deleting the membership clears it (ON DELETE SET NULL (company_id)), so a
--    removed member loses access on the next request even with a still-valid JWT. current_company_id() and
--    current_member_role() also join the membership.
-- 2. create_company_with_owner() and accept_member_invitation() are rewritten without the legacy paths:
--    one locked profile row per user makes double submits idempotent; nothing is granted from profile state;
--    an invitation can only be claimed by an account whose e-mail address is confirmed.
-- 3. Client privileges: anon has nothing in public. authenticated has SELECT on business tables, INSERT/UPDATE
--    on products (catalogue, RLS-guarded) and EXECUTE on an explicit RPC allowlist only. TRUNCATE, TRIGGER and
--    REFERENCES are gone. Default privileges no longer expose new tables/functions/sequences to API roles.
-- 4. Every public function has search_path = public, pg_temp. RLS policies evaluate auth.uid() and the tenant
--    helpers once per statement ((select ...) initplans).
-- 5. Obsolete authorization helpers are dropped: has_role, is_company_member, user_can_manage_user,
--    user_company_roles, assert_same_company, set_profile_company_id, and the trigger/flag guards
--    prevent_profile_company_change and prevent_self_role_assignment (superseded by the foreign key and by
--    the absence of client write privileges on profiles and user_roles).
--
-- Rollback note: restore the functions above from 20261201093000_p1_membership.sql and earlier, drop
-- profiles_company_membership_fkey, re-grant the previous table privileges and default privileges.

-- ---------------------------------------------------------------------------------------------------------
-- 1. Membership is the authority.

-- Drop the trigger guards first: their flags are no longer needed and they would block the clean-up below.
drop trigger if exists trg_prevent_profile_company_change on public.profiles;
drop trigger if exists trg_prevent_self_role_assignment on public.user_roles;
drop function if exists public.prevent_profile_company_change();
drop function if exists public.prevent_self_role_assignment();

-- A profile pointing at a company without a matching membership grants nothing from now on; clear it.
update public.profiles p set company_id = null
where p.company_id is not null
  and not exists (select 1 from public.user_roles ur where ur.user_id = p.id and ur.company_id = p.company_id);

-- user_roles(user_id, company_id) is unique twice and (user_id, company_id, role) is implied by it.
alter table public.user_roles drop constraint if exists user_roles_user_id_company_id_role_key;
drop index if exists public.user_roles_user_company_key;

alter table public.profiles drop constraint if exists profiles_company_id_fkey;
alter table public.profiles
  add constraint profiles_company_membership_fkey
  foreign key (id, company_id) references public.user_roles (user_id, company_id)
  on delete set null (company_id);
create index if not exists profiles_company_id_idx on public.profiles (company_id) where company_id is not null;

create or replace function public.current_company_id()
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p.company_id
  from public.profiles p
  join public.user_roles ur on ur.user_id = p.id and ur.company_id = p.company_id
  where p.id = (select auth.uid())
$$;

create or replace function public.current_member_role()
returns public.app_role
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select ur.role
  from public.profiles p
  join public.user_roles ur on ur.user_id = p.id and ur.company_id = p.company_id
  where p.id = (select auth.uid())
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 2. Onboarding and membership RPCs.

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

  insert into public.companies (name, phone, address, email, owner_id)
  values (btrim(p_name), nullif(btrim(coalesce(p_phone, '')), ''), nullif(btrim(coalesce(p_address, '')), ''),
          nullif(btrim(coalesce(p_email, '')), ''), v_uid)
  returning id into v_company_id;

  insert into public.user_roles (user_id, company_id, role) values (v_uid, v_company_id, 'owner');
  update public.profiles
  set company_id = v_company_id, email = coalesce(email, nullif(btrim(coalesce(p_email, '')), ''))
  where id = v_uid;

  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id)
  values (v_company_id, 'company', v_company_id, 'company_created', v_uid);
  return v_company_id;
end;
$$;

create or replace function public.accept_member_invitation()
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_user auth.users;
  v_profile public.profiles;
  v_invitation public.member_invitations;
begin
  if v_uid is null then
    raise exception 'Authentification requise.' using errcode = '42501', detail = 'forbidden_role';
  end if;
  select * into v_user from auth.users where id = v_uid;

  insert into public.profiles (id, email) values (v_uid, v_user.email) on conflict (id) do nothing;
  select * into v_profile from public.profiles where id = v_uid for update;
  if v_profile.company_id is not null then
    return v_profile.company_id;
  end if;

  -- Only the owner of a confirmed address can claim an invitation sent to it.
  if v_user.email is null or v_user.email_confirmed_at is null then
    return null;
  end if;

  select * into v_invitation from public.member_invitations
  where email = lower(v_user.email) and accepted_at is null and revoked_at is null
  order by created_at desc
  limit 1
  for update;
  if not found then
    return null;
  end if;

  insert into public.user_roles (user_id, company_id, role)
  values (v_uid, v_invitation.company_id, v_invitation.role)
  on conflict (user_id, company_id) do update set role = excluded.role;
  update public.profiles set company_id = v_invitation.company_id where id = v_uid;
  update public.member_invitations set accepted_at = now(), accepted_by = v_uid where id = v_invitation.id;

  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_invitation.company_id, 'member', v_invitation.id, 'invitation_accepted', v_uid,
          jsonb_build_object('role', v_invitation.role));
  return v_invitation.company_id;
end;
$$;

create or replace function public.remove_member(p_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_company_id uuid;
  v_current public.app_role;
begin
  perform public.assert_company_role(variadic array['owner']::public.app_role[]);
  v_company_id := public.current_company_id();
  select role into v_current from public.user_roles
  where user_id = p_user_id and company_id = v_company_id
  for update;
  if not found then
    raise exception 'Membre introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  if v_current = 'owner' then
    raise exception 'Le propriétaire ne peut pas être retiré de l''atelier.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  -- profiles_company_membership_fkey clears the member's active company: access ends on the next request.
  delete from public.user_roles where user_id = p_user_id and company_id = v_company_id;
  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_company_id, 'member', p_user_id, 'member_removed', auth.uid(), jsonb_build_object('role', v_current));
  return p_user_id;
end;
$$;

drop function if exists public.set_profile_company_id(uuid, uuid);

-- The catalogue is the only table written directly by clients: the author is always the caller.
create or replace function public.stamp_product_author()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
  else
    new.company_id := old.company_id;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_products_stamp_author on public.products;
create trigger trg_products_stamp_author before insert or update on public.products
  for each row execute function public.stamp_product_author();

-- ---------------------------------------------------------------------------------------------------------
-- 3. Row level security: one evaluation of the tenant helpers per statement.

drop policy if exists "Read accessible companies" on public.companies;
create policy "company read own" on public.companies for select to authenticated
  using (id = (select public.current_company_id()));

drop policy if exists "Read own roles" on public.user_roles;
create policy "member read own role" on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Users insert own profile" on public.profiles;
drop policy if exists "Users update own profile" on public.profiles;
drop policy if exists "Users view own profile" on public.profiles;
create policy "member read own profile" on public.profiles for select to authenticated
  using (id = (select auth.uid()));

drop policy if exists "company read products" on public.products;
drop policy if exists "owner admin insert products" on public.products;
drop policy if exists "owner admin update products" on public.products;
create policy "company read products" on public.products for select to authenticated
  using (company_id = (select public.current_company_id())
         and (is_active or (select public.current_member_role()) in ('owner', 'admin')));
create policy "owner admin insert products" on public.products for insert to authenticated
  with check (company_id = (select public.current_company_id())
              and (select public.current_member_role()) in ('owner', 'admin'));
create policy "owner admin update products" on public.products for update to authenticated
  using (company_id = (select public.current_company_id())
         and (select public.current_member_role()) in ('owner', 'admin'))
  with check (company_id = (select public.current_company_id())
              and (select public.current_member_role()) in ('owner', 'admin'));

do $$
declare
  r record;
begin
  for r in
    select * from (values
      ('customers', 'company read customers'),
      ('delivery_notes', 'company read delivery_notes'),
      ('document_events', 'company read document_events'),
      ('document_number_counters', 'company read document counters'),
      ('follow_ups', 'company read follow_ups'),
      ('invoice_advance_allocations', 'company read advance allocations'),
      ('invoice_lines', 'company read invoice lines'),
      ('invoices', 'company read invoices'),
      ('payment_collection_reversals', 'company read payment collection reversals'),
      ('payment_corrections', 'company read payment corrections'),
      ('payments', 'company read payments'),
      ('quote_acceptances', 'company read quote_acceptances'),
      ('quote_fulfilments', 'company read fulfilments'),
      ('quote_revisions', 'company read quote_revisions'),
      ('quotes', 'company read quotes')
    ) as t(tbl, pol)
  loop
    execute format('drop policy if exists %I on public.%I', r.pol, r.tbl);
    execute format('create policy %I on public.%I for select to authenticated '
                   'using (company_id = (select public.current_company_id()))', r.pol, r.tbl);
  end loop;
end $$;

drop policy if exists "company read lines" on public.quote_lines;
create policy "company read lines" on public.quote_lines for select to authenticated
  using (exists (select 1 from public.quotes q
                 where q.id = quote_lines.quote_id and q.company_id = (select public.current_company_id())));

drop policy if exists "company read delivery_note_lines" on public.delivery_note_lines;
create policy "company read delivery_note_lines" on public.delivery_note_lines for select to authenticated
  using (exists (select 1 from public.delivery_notes dn
                 where dn.id = delivery_note_lines.delivery_note_id
                   and dn.company_id = (select public.current_company_id())));

-- service_role bypasses RLS; the policy granted nothing.
drop policy if exists "service manage invoice lines" on public.invoice_lines;

-- No policy references these any more.
drop function if exists public.has_role(uuid, uuid, public.app_role);
drop function if exists public.is_company_member();
drop function if exists public.user_can_manage_user(uuid);
drop function if exists public.user_company_roles(uuid);
drop function if exists public.assert_same_company(uuid);

-- Storage: same tenant helpers, evaluated once per statement.
drop policy if exists "acceptance evidence delete unreferenced" on storage.objects;
drop policy if exists "acceptance evidence read own company" on storage.objects;
drop policy if exists "acceptance evidence upload own company" on storage.objects;
drop policy if exists "company assets delete unreferenced" on storage.objects;
drop policy if exists "company assets read own company" on storage.objects;
drop policy if exists "company assets upload owner admin" on storage.objects;

create policy "acceptance evidence read own company" on storage.objects for select to authenticated
  using (bucket_id = 'acceptance-evidence'
         and (storage.foldername(name))[1] = (select public.current_company_id())::text);
create policy "acceptance evidence upload own company" on storage.objects for insert to authenticated
  with check (bucket_id = 'acceptance-evidence'
              and (select public.current_member_role()) is not null
              and (storage.foldername(name))[1] = (select public.current_company_id())::text);
create policy "acceptance evidence delete unreferenced" on storage.objects for delete to authenticated
  using (bucket_id = 'acceptance-evidence'
         and (storage.foldername(name))[1] = (select public.current_company_id())::text
         and not exists (select 1 from public.quote_acceptances a where a.evidence_path = objects.name)
         and not exists (select 1 from public.quote_fulfilments f where f.evidence_path = objects.name));
create policy "company assets read own company" on storage.objects for select to authenticated
  using (bucket_id = 'company-assets'
         and (storage.foldername(name))[1] = (select public.current_company_id())::text);
create policy "company assets upload owner admin" on storage.objects for insert to authenticated
  with check (bucket_id = 'company-assets'
              and (select public.current_member_role()) in ('owner', 'admin')
              and (storage.foldername(name))[1] = (select public.current_company_id())::text
              and (storage.foldername(name))[2] in ('logo', 'stamp'));
create policy "company assets delete unreferenced" on storage.objects for delete to authenticated
  using (bucket_id = 'company-assets'
         and (select public.current_member_role()) in ('owner', 'admin')
         and (storage.foldername(name))[1] = (select public.current_company_id())::text
         and not public.company_asset_in_use(name));

-- ---------------------------------------------------------------------------------------------------------
-- 4. Privileges: nothing for anon, read + explicit RPCs for authenticated.

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;

grant select on
  public.companies, public.customers, public.delivery_note_lines, public.delivery_notes, public.document_events,
  public.document_number_counters, public.follow_ups, public.invoice_advance_allocations, public.invoice_lines,
  public.invoices, public.payment_collection_reversals, public.payment_corrections, public.payments,
  public.products, public.profiles, public.quote_acceptances, public.quote_fulfilments, public.quote_lines,
  public.quote_revisions, public.quotes, public.user_roles, public.v_payment_effects
  to authenticated;
grant insert, update on public.products to authenticated;

-- Helpers evaluated inside RLS policies run with the caller's privileges.
grant execute on function
  public.current_company_id(),
  public.current_member_role(),
  public.company_asset_in_use(text)
  to authenticated;

-- The externally callable RPCs. Every one asserts authentication, membership and role itself.
do $$
declare
  v_name text;
  v_fn regprocedure;
begin
  foreach v_name in array array[
    'accept_member_invitation', 'archive_customer', 'archive_quote', 'cancel_delivery_note', 'cancel_invoice',
    'check_fiscal_readiness', 'confirm_customer_type', 'confirm_payment_collection', 'create_amendment',
    'create_company_with_owner', 'create_customer', 'create_delivery_note_from_invoice',
    'create_delivery_note_from_quote', 'create_follow_up', 'create_invoice_from_quote', 'create_payment',
    'create_quote_with_lines', 'current_scope_quote_id', 'delete_follow_up', 'delete_unused_customer',
    'get_company_members', 'get_invoice_delivery_candidates', 'get_quote_delivery_candidates', 'invite_member',
    'issue_invoice', 'mark_delivery_note_delivered', 'mark_rejected_payment_handled', 'offer_quote_revision',
    'record_fulfilment', 'record_quote_acceptance', 'record_quote_deposit', 'record_quote_rejection',
    'reject_payment', 'remove_member', 'restore_customer', 'reverse_payment', 'revert_payment_collection',
    'revoke_invitation', 'set_member_role', 'set_quote_work_status', 'start_quote_revision',
    'update_company_profile', 'update_customer', 'update_document_settings', 'update_follow_up',
    'update_payment', 'update_quote_with_lines', 'void_payment', 'withdraw_amendment'
  ] loop
    for v_fn in select p.oid::regprocedure from pg_proc p
                where p.pronamespace = 'public'::regnamespace and p.proname = v_name loop
      execute format('grant execute on function %s to authenticated', v_fn);
    end loop;
    if not found then
      raise exception 'RPC allowlist: public.% does not exist', v_name;
    end if;
  end loop;
end $$;

-- New objects are private until a migration grants them explicitly.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated;
alter default privileges for role postgres revoke execute on functions from public;

-- ---------------------------------------------------------------------------------------------------------
-- 5. A fixed search path on every function in public (pg_temp last: temporary objects cannot shadow tables).
do $$
declare
  v_fn regprocedure;
begin
  for v_fn in select p.oid::regprocedure from pg_proc p
              where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
                and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') loop
    execute format('alter function %s set search_path = public, pg_temp', v_fn);
  end loop;
end $$;
