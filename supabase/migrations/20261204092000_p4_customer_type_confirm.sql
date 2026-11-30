-- Phase 4 (T039): historical customers have no type; it is required only before the first fiscal issue.
-- confirm_customer_type sets it without touching any other field (the issue sheet calls it inline).
create or replace function public.confirm_customer_type(p_customer_id uuid, p_customer_type text)
returns public.customers
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_customer public.customers;
begin
  perform public.assert_company_role(variadic array['owner','admin','sales']::public.app_role[]);
  v_company_id := public.current_company_id();
  if p_customer_type not in ('particulier', 'entreprise') then
    raise exception 'Type de client inconnu.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  select * into v_customer from public.customers where id = p_customer_id and company_id = v_company_id for update;
  if not found then
    raise exception 'Client introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  update public.customers set customer_type = p_customer_type where id = p_customer_id returning * into v_customer;
  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_company_id, 'customer', p_customer_id, 'customer_type_confirmed', auth.uid(),
          jsonb_build_object('customer_type', p_customer_type));
  return v_customer;
end;
$$;
revoke execute on function public.confirm_customer_type(uuid, text) from public, anon;
grant execute on function public.confirm_customer_type(uuid, text) to authenticated;
