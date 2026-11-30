-- Phase 1 (Integrity foundation), T017: role helpers, deduplicated memberships and an
-- unconditional (user_id, company_id) uniqueness. contracts/rpc-contracts.md, authorization-matrix.md.

create or replace function public.current_member_role()
returns public.app_role
language sql
stable
security definer
set search_path = public
as $$
  select ur.role
  from public.user_roles ur
  where ur.user_id = auth.uid()
    and ur.company_id = public.current_company_id()
  order by case ur.role when 'owner' then 1 when 'admin' then 2 else 3 end
  limit 1
$$;

-- Raises 42501 with DETAIL 'forbidden_role' unless the caller's role in its current company is one of p_roles.
create or replace function public.assert_company_role(variadic p_roles public.app_role[])
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_role public.app_role;
begin
  if auth.uid() is null or public.current_company_id() is null then
    raise exception 'Accès refusé : aucun atelier n''est associé à ce compte.'
      using errcode = '42501', detail = 'forbidden_role';
  end if;
  v_role := public.current_member_role();
  if v_role is null or not (v_role = any (p_roles)) then
    raise exception 'Accès refusé : votre rôle ne permet pas cette action.'
      using errcode = '42501', detail = 'forbidden_role';
  end if;
end;
$$;

-- Another company's row is reported exactly like a missing row.
create or replace function public.assert_same_company(p_company_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if p_company_id is null or p_company_id is distinct from public.current_company_id() then
    raise exception 'Élément introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
end;
$$;

-- Keep the most privileged role when a user holds several in one company.
delete from public.user_roles ur
using public.user_roles keep
where ur.user_id = keep.user_id
  and ur.company_id = keep.company_id
  and ur.id <> keep.id
  and (case keep.role when 'owner' then 1 when 'admin' then 2 else 3 end, keep.id::text)
    < (case ur.role when 'owner' then 1 when 'admin' then 2 else 3 end, ur.id::text);

create unique index if not exists user_roles_user_company_key
  on public.user_roles (user_id, company_id);

revoke execute on function public.current_member_role() from public, anon;
revoke execute on function public.assert_company_role(public.app_role[]) from public, anon;
revoke execute on function public.assert_same_company(uuid) from public, anon;
grant execute on function public.current_member_role() to authenticated;
grant execute on function public.assert_company_role(public.app_role[]) to authenticated;
grant execute on function public.assert_same_company(uuid) to authenticated;
