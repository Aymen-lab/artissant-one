-- pgTAP fixtures (T004). Loaded by scripts/pgtap.mjs inside each test file's transaction,
-- which is always rolled back: the schema `tests`, the users and every business row vanish.
--
-- Companies A and B, each with owner@, admin@ and sales@ users (…@fixture.artissant.test).
-- Business rows are created through the app's RPCs while impersonating the relevant user,
-- so triggers and guards apply exactly as in the app.
--
-- Helpers available to tests:
--   tests.id(key)                  fixture id by key, e.g. tests.id('quote_a_accepted')
--   tests.authenticate_as(email)   act as that user: JWT claims + `set local role authenticated`
--   tests.clear_authentication()   back to the postgres session role, no claims
--
-- Not yet possible with the current schema (added by later phases): customer types
-- (Particulier/Entreprise, T035) and revision/acceptance records (T055/T056).

create schema tests;
grant usage on schema tests to authenticated;

create table tests.fixture_ids (key text primary key, id uuid not null);
grant select on tests.fixture_ids to authenticated;

create function tests.id(p_key text) returns uuid language sql stable as $$
  select id from tests.fixture_ids where key = p_key
$$;

create function tests.authenticate_as(p_email text) returns uuid language plpgsql as $$
declare v_id uuid;
begin
  select id into v_id from auth.users where email = p_email;
  if v_id is null then raise exception 'tests.authenticate_as: unknown user %', p_email; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v_id, 'role', 'authenticated', 'email', p_email)::text, true);
  perform set_config('request.jwt.claim.sub', v_id::text, true);
  execute 'set local role authenticated';
  return v_id;
end $$;

create function tests.clear_authentication() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
end $$;

grant execute on all functions in schema tests to authenticated;

-- Fixture-building helpers (postgres only).
create function tests.act_as(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true),
         set_config('request.jwt.claim.sub', p_user::text, true);
$$;

create function tests.new_user(p_key text, p_email text, p_full_name text) returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', p_email, '', now(),
          '{"provider":"email","providers":["email"]}', json_build_object('full_name', p_full_name), now(), now());
  insert into tests.fixture_ids values (p_key, v_id);
  return v_id;
end $$;

-- Same path as supabase/seed.sql: no RPC attaches a non-owner member yet (T020).
create function tests.add_member(p_owner uuid, p_user uuid, p_company uuid, p_role public.app_role)
returns void language plpgsql as $$
begin
  perform tests.act_as(p_owner);
  perform set_config('app.allow_profile_company_change', 'on', true);
  update public.profiles set company_id = p_company where id = p_user;
  perform set_config('app.allow_profile_company_change', '', true);
  insert into public.user_roles (user_id, company_id, role) values (p_user, p_company, p_role);
end $$;

create function tests.new_quote(p_key text, p_owner uuid, p_customer uuid, p_label text) returns uuid
language plpgsql as $$
declare v_quote public.quotes;
begin
  perform tests.act_as(p_owner);
  v_quote := public.create_quote_with_lines(
    public.current_company_id(), p_customer, p_label, null, null, 0, 0, 0, 19, p_owner, 'initial', null,
    '[{"description":"Fenetre fixture","product_type":"fenetres","unit":"m2","width":1.2,"height":1.4,"quantity":1,"unit_price":200},
      {"description":"Garde-corps fixture","product_type":"garde_corps","unit":"ml","width":3,"quantity":1,"unit_price":150},
      {"description":"Porte fixture","product_type":"portes","unit":"piece","quantity":1,"unit_price":900}]'::jsonb);
  insert into tests.fixture_ids values (p_key, v_quote.id);
  return v_quote.id;
end $$;

do $$
declare
  v_owner_a uuid := tests.new_user('owner_a', 'owner@a.fixture.artissant.test', 'Owner A');
  v_admin_a uuid := tests.new_user('admin_a', 'admin@a.fixture.artissant.test', 'Admin A');
  v_sales_a uuid := tests.new_user('sales_a', 'sales@a.fixture.artissant.test', 'Sales A');
  v_owner_b uuid := tests.new_user('owner_b', 'owner@b.fixture.artissant.test', 'Owner B');
  v_admin_b uuid := tests.new_user('admin_b', 'admin@b.fixture.artissant.test', 'Admin B');
  v_sales_b uuid := tests.new_user('sales_b', 'sales@b.fixture.artissant.test', 'Sales B');
  v_company_a uuid;
  v_company_b uuid;
  v_customer_a uuid;
  v_customer_b uuid;
  v_quote uuid;
begin
  perform tests.act_as(v_owner_a);
  v_company_a := public.create_company_with_owner('Atelier A (fixture)', '70000001', 'Sfax', 'owner@a.fixture.artissant.test');
  perform tests.act_as(v_owner_b);
  v_company_b := public.create_company_with_owner('Atelier B (fixture)', '70000002', 'Tunis', 'owner@b.fixture.artissant.test');
  insert into tests.fixture_ids values ('company_a', v_company_a), ('company_b', v_company_b);

  perform tests.add_member(v_owner_a, v_admin_a, v_company_a, 'admin');
  perform tests.add_member(v_owner_a, v_sales_a, v_company_a, 'sales');
  perform tests.add_member(v_owner_b, v_admin_b, v_company_b, 'admin');
  perform tests.add_member(v_owner_b, v_sales_b, v_company_b, 'sales');

  perform tests.act_as(v_owner_a);
  insert into public.customers (company_id, name, phone, whatsapp, address, status, risk_level)
  values (v_company_a, 'Client A (fixture)', '20000001', '20000001', 'Sfax', 'active', 'low') returning id into v_customer_a;
  perform tests.act_as(v_owner_b);
  insert into public.customers (company_id, name, phone, whatsapp, address, status, risk_level)
  values (v_company_b, 'Client B (fixture)', '20000002', '20000002', 'Tunis', 'active', 'low') returning id into v_customer_b;
  insert into tests.fixture_ids values ('customer_a', v_customer_a), ('customer_b', v_customer_b);

  -- Company A: one quote per commercial state reachable today.
  perform tests.new_quote('quote_a_draft', v_owner_a, v_customer_a, 'Brouillon A');
  v_quote := tests.new_quote('quote_a_sent', v_owner_a, v_customer_a, 'Envoye A');
  perform public.set_quote_status(v_quote, 'sent', null);
  v_quote := tests.new_quote('quote_a_follow_up', v_owner_a, v_customer_a, 'Relance A');
  perform public.set_quote_status(v_quote, 'sent', null);
  perform public.set_quote_status(v_quote, 'follow_up', null);
  v_quote := tests.new_quote('quote_a_accepted', v_owner_a, v_customer_a, 'Accepte A');
  perform public.set_quote_status(v_quote, 'sent', null);
  perform public.set_quote_status(v_quote, 'accepted', null);
  v_quote := tests.new_quote('quote_a_rejected', v_owner_a, v_customer_a, 'Refuse A');
  perform public.set_quote_status(v_quote, 'sent', null);
  perform public.set_quote_status(v_quote, 'rejected', null);

  -- Company B: one accepted quote, enough for cross-tenant checks.
  v_quote := tests.new_quote('quote_b_accepted', v_owner_b, v_customer_b, 'Accepte B');
  perform public.set_quote_status(v_quote, 'sent', null);
  perform public.set_quote_status(v_quote, 'accepted', null);

  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
end $$;
