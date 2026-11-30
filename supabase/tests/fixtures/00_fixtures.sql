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
--   tests.attempt(sql)             'ok' | 'forbidden' | 'not_found' | 'error:<sqlstate>'
--   tests.error_detail(sql)        'ok' or the DETAIL code (e.g. 'invalid_state'), else the SQLSTATE
--
-- Quote states are reached through the revision RPCs (tests.set_state). Fixture customers are inserted directly, so they get the new-record default type
-- (particulier); historical null types are tested by clearing the column explicitly.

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

-- Both helpers run the statement in a subtransaction that is always rolled back (a private SQLSTATE
-- carries the result out), so every attempt sees the fixture state and leaves no trace.
-- tests.attempt: 'ok', 'forbidden' (DETAIL forbidden_role), 'not_found' (P0002) or 'error:<sqlstate>'.
create function tests.attempt(p_sql text) returns text language plpgsql as $$
declare v_state text; v_detail text; v_message text;
begin
  begin
    execute p_sql;
    raise exception 'ok' using errcode = 'TS001';
  exception when sqlstate 'TS001' then
    return 'ok';
  end;
exception when others then
  get stacked diagnostics v_state = returned_sqlstate, v_detail = pg_exception_detail, v_message = message_text;
  if v_detail = 'forbidden_role' then return 'forbidden'; end if;
  if v_state = 'P0002' then return 'not_found'; end if;
  raise notice 'attempt: % raised % %', left(p_sql, 60), v_state, v_message;
  return 'error:' || v_state;
end $$;

-- tests.events_written: number of document_events rows the statement wrote for the caller, or null
-- (with a NOTICE) when the statement raised.
create function tests.events_written(p_sql text) returns integer language plpgsql as $$
declare v_before bigint; v_after bigint; v_state text; v_message text;
begin
  select count(*) into v_before from public.document_events where actor_id = auth.uid();
  begin
    execute p_sql;
    select count(*) into v_after from public.document_events where actor_id = auth.uid();
    raise exception '%', v_after - v_before using errcode = 'TS002';
  exception when sqlstate 'TS002' then
    get stacked diagnostics v_message = message_text;
    return v_message::integer;
  end;
exception when others then
  get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
  raise notice 'events_written: % raised % %', left(p_sql, 60), v_state, v_message;
  return null;
end $$;

grant execute on function tests.attempt(text), tests.events_written(text) to authenticated;

-- tests.error_detail: 'ok', or the stable DETAIL code of the error (the SQLSTATE when there is none).
-- Same always-rolled-back subtransaction as tests.attempt.
create function tests.error_detail(p_sql text) returns text language plpgsql as $$
declare v_state text; v_detail text;
begin
  begin
    execute p_sql;
    raise exception 'ok' using errcode = 'TS001';
  exception when sqlstate 'TS001' then
    return 'ok';
  end;
exception when others then
  get stacked diagnostics v_state = returned_sqlstate, v_detail = pg_exception_detail;
  return coalesce(nullif(v_detail, ''), v_state);
end $$;

grant execute on function tests.error_detail(text) to authenticated;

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

-- Commercial states through the revision RPCs (T055/T056): sent = offered R1, accepted/rejected = the
-- answer recorded on R1. Before those RPCs exist, the former set_quote_status path is used.
create function tests.set_state(p_quote uuid, p_state text) returns void language plpgsql as $$
declare v_revision uuid;
begin
  if to_regprocedure('public.offer_quote_revision(uuid,text,date)') is null then
    perform public.set_quote_status(p_quote, 'sent', null);
    if p_state <> 'sent' then perform public.set_quote_status(p_quote, p_state, null); end if;
    return;
  end if;
  v_revision := (public.offer_quote_revision(p_quote, 'whatsapp', current_date)).id;
  if p_state = 'accepted' then
    perform public.record_quote_acceptance(v_revision, current_date, 'in_person', 'Client (fixture)');
  elsif p_state = 'rejected' then
    perform public.record_quote_rejection(v_revision, 'Trop cher (fixture)');
  end if;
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

  -- Company A customers without any history (T030): one active, one archived.
  with c as (
    insert into public.customers (company_id, name, status, risk_level)
    values (v_company_a, 'Client A sans historique (fixture)', 'lead', 'low') returning id)
  insert into tests.fixture_ids select 'customer_a_unused', id from c;
  with c as (
    insert into public.customers (company_id, name, status, risk_level, archived_at, archived_by, archive_reason)
    values (v_company_a, 'Client A archive (fixture)', 'lead', 'low', now(), v_owner_a, 'fixture') returning id)
  insert into tests.fixture_ids select 'customer_a_archived', id from c;

  -- Company A: one quote per commercial state reachable today.
  perform tests.new_quote('quote_a_draft', v_owner_a, v_customer_a, 'Brouillon A');
  v_quote := tests.new_quote('quote_a_sent', v_owner_a, v_customer_a, 'Envoye A');
  perform tests.set_state(v_quote, 'sent');
  -- follow_up is retired (F-05): this key is a second offered quote.
  v_quote := tests.new_quote('quote_a_follow_up', v_owner_a, v_customer_a, 'Relance A');
  perform tests.set_state(v_quote, 'sent');
  v_quote := tests.new_quote('quote_a_accepted', v_owner_a, v_customer_a, 'Accepte A');
  perform tests.set_state(v_quote, 'accepted');
  v_quote := tests.new_quote('quote_a_rejected', v_owner_a, v_customer_a, 'Refuse A');
  perform tests.set_state(v_quote, 'rejected');

  -- Company B: one accepted quote, enough for cross-tenant checks.
  v_quote := tests.new_quote('quote_b_accepted', v_owner_b, v_customer_b, 'Accepte B');
  perform tests.set_state(v_quote, 'accepted');

  -- Company A post-acceptance objects for authorization tests.
  v_quote := tests.new_quote('quote_a_accepted_open', v_owner_a, v_customer_a, 'Accepte A sans facture');
  perform tests.set_state(v_quote, 'accepted');
  perform tests.act_as(v_owner_a);
  insert into tests.fixture_ids
  select 'invoice_a', (public.create_invoice_from_quote(tests.id('quote_a_accepted'), current_date + 30)).id;
  insert into tests.fixture_ids
  select 'payment_a', (public.create_payment(tests.id('invoice_a'), 100, current_date, 'Virement bancaire', null)).id;
  -- A pending cheque exists only once payment instruments are deployed (T064).
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'payments' and column_name = 'expected_collection_date') then
    execute $q$insert into tests.fixture_ids
      select 'payment_a_pending', (public.create_payment(tests.id('invoice_a'), 50, current_date, 'cheque', null,
                                                         'C-1', 'BIAT', current_date + 3)).id$q$;
  end if;
  insert into tests.fixture_ids
  select 'delivery_note_a', public.create_delivery_note_from_quote(
    tests.id('quote_a_accepted'),
    (select jsonb_agg(jsonb_build_object('source_quote_line_id', ql.id, 'quantity', 1))
       from public.quote_lines ql where ql.quote_id = tests.id('quote_a_accepted')),
    'Sfax', null);
  insert into tests.fixture_ids
  select 'follow_up_a', (public.create_follow_up(v_company_a, v_customer_a, 'new', 'medium', 'whatsapp', 'Bonjour',
                                                 null, null, null, tests.id('invoice_a'), null, 'fr', 'friendly')).id;
  v_quote := tests.new_quote('quote_a_invoiced_unpaid', v_owner_a, v_customer_a, 'Facture impayee A');
  perform tests.set_state(v_quote, 'accepted');
  perform tests.act_as(v_owner_a);
  insert into tests.fixture_ids
  select 'invoice_a_unpaid', (public.create_invoice_from_quote(v_quote, current_date + 30)).id;
  perform tests.act_as(v_owner_b);
  insert into tests.fixture_ids
  select 'invoice_b', (public.create_invoice_from_quote(tests.id('quote_b_accepted'), current_date + 30)).id;

  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
end $$;
