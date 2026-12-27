-- Synthetic Actions-queue dataset for the ISOLATED TEST PROJECT only (I4 validation of D17.12). Never run on
-- production. Applied by scripts/qa-actions-fixtures.mjs (refuses any target other than the test project).
-- Re-runnable: only the workshop of owner.actions@demo.artissant.test is removed and recreated; the shared demo
-- companies (Atlas, Carthage) and their E2E data are not touched.
--
-- Account (password Artissant-Demo-2026!, synthetic): owner.actions@demo.artissant.test,
-- workshop "Atelier Actions QA (démo)". One customer per scenario, every row created through the app's RPCs.
-- Contract of every job: 1 × 1 000 HT, VAT 19 % = 1 190.000 TTC; default advance 50 % = 595.000 (D17.1).
--
--   S01 Décision attendue        sent 3 days ago, no answer
--   S02 Acompte sans échéance    accepted, nothing paid, no deadline
--   S03 Acompte en retard        accepted, advance due 5 days ago
--   S04 Acompte cette semaine    accepted, advance due in 3 days
--   S05 Acompte plus tard        accepted, advance due in 20 days
--   S06 Chèque à encaisser       accepted, 595 cheque expected today
--   S07 Chèque rejeté            accepted, 595 cheque rejected
--   S08 Promesse non tenue       accepted, payment promised 2 days ago
--   S09 Facture à émettre        accepted, fully paid in cash, installed
--   S10 Brouillon de facture     accepted, advance paid, installed, invoice draft prepared
--   S11 Chantier annulé          accepted, 595 paid, cancelled retaining 200
--   S12 Avenant envoyé           accepted, avenant sent today
--   S13 Brouillon                draft, never sent
--   S14 Refusé                   sent then refused

create function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true),
         set_config('request.jwt.claim.sub', p_user::text, true);
$$;

create function pg_temp.demo_user(p_email text, p_full_name text) returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token
  ) values (
    '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', p_email,
    extensions.crypt('Artissant-Demo-2026!', extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', json_build_object('full_name', p_full_name), now(), now(),
    '', '', '', '', '', '', '', ''
  );
  insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id, v_id::text, 'email',
          json_build_object('sub', v_id::text, 'email', p_email, 'email_verified', true), now(), now(), now());
  return v_id;
end $$;

-- 1. Remove the previous run (triggers off: payments, refunds and the journal are append-only).
do $$
declare
  v_users uuid[] := array(select id from auth.users where email = 'owner.actions@demo.artissant.test');
  v_companies uuid[] := array(select distinct company_id from public.user_roles where user_id = any (v_users));
  t text;
begin
  if exists (select 1 from public.user_roles r where r.company_id = any (v_companies) and not (r.user_id = any (v_users))) then
    raise exception 'actions-fixtures: the workshop has members outside the fixture; nothing removed';
  end if;
  if coalesce(array_length(v_companies, 1), 0) = 0 and coalesce(array_length(v_users, 1), 0) = 0 then
    return;
  end if;
  set local session_replication_role = replica;
  -- Child rows without company_id first, then every public table that carries the workshop's company_id.
  delete from public.delivery_note_lines where delivery_note_id in (select id from public.delivery_notes where company_id = any (v_companies));
  delete from public.invoice_advance_allocations where invoice_id in (select id from public.invoices where company_id = any (v_companies));
  delete from public.invoice_lines where invoice_id in (select id from public.invoices where company_id = any (v_companies));
  delete from public.quote_lines where quote_id in (select id from public.quotes where company_id = any (v_companies));
  update public.profiles set company_id = null where id = any (v_users);
  for t in
    select c.table_name from information_schema.columns c
    join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name
    where c.table_schema = 'public' and c.column_name = 'company_id' and tb.table_type = 'BASE TABLE'
      and c.table_name <> 'profiles'
  loop
    execute format('delete from public.%I where company_id = any ($1)', t) using v_companies;
  end loop;
  delete from public.companies where id = any (v_companies);
  delete from auth.users where id = any (v_users);
  set local session_replication_role = origin;
end $$;

-- 2. The workshop and its scenarios.
create function pg_temp.job(p_customer text, p_project text) returns uuid language sql as $$
  select (public.create_quote_with_lines(
    public.current_company_id(),
    (public.create_customer(jsonb_build_object('name', p_customer, 'customer_type', 'particulier',
                                               'phone', '+216 20 000 000'), true) ->> 'id')::uuid,
    p_project, null, null, 0, 0, 0, 19, auth.uid(), 'initial', null,
    '[{"description":"Fenêtre coulissante","product_type":"fenetres","unit":"piece","quantity":1,"unit_price":1000}]'::jsonb)).id;
$$;
create function pg_temp.send(p_quote uuid, p_on date default current_date) returns uuid language sql as $$
  select (public.offer_quote_revision(p_quote, 'whatsapp', p_on)).id;
$$;
create function pg_temp.accepted(p_customer text, p_project text) returns uuid language plpgsql as $$
declare v_quote uuid := pg_temp.job(p_customer, p_project);
begin
  perform public.record_quote_acceptance(pg_temp.send(v_quote), current_date, 'in_person', 'Client (démo)');
  return v_quote;
end $$;
create function pg_temp.deposit(p_quote uuid, p_amount numeric, p_method text, p_expected date default null)
returns uuid language sql as $$
  select public.record_quote_deposit(
    p_quote_id => p_quote, p_amount => p_amount, p_paid_at => current_date, p_method => p_method, p_notes => null,
    p_reference => case when p_method = 'Chèque' then '00' || (floor(random() * 90000) + 10000)::int end,
    p_bank_name => case when p_method = 'Chèque' then 'BIAT' end,
    p_expected_collection_date => p_expected)::uuid;
$$;

do $$
declare
  v_owner uuid := pg_temp.demo_user('owner.actions@demo.artissant.test', 'Amel Actions (démo)');
  v_company uuid;
  q uuid;
  v_payment uuid;
  v_amendment uuid;
begin
  perform pg_temp.act_as(v_owner);
  v_company := public.create_company_with_owner('Atelier Actions QA (démo)', '+216 71 000 201', 'Monastir', null);
  update public.companies set tax_id = '1234567/B/M/000', legal_name = 'Atelier Actions QA', default_tax = 19,
    address = 'Avenue de la République, Monastir' where id = v_company;

  perform pg_temp.send(pg_temp.job('S01 Décision attendue', 'Baies vitrées salon'), current_date - 3);

  perform pg_temp.accepted('S02 Acompte sans échéance', 'Fenêtres chambre');

  q := pg_temp.accepted('S03 Acompte en retard', 'Porte d''entrée');
  perform public.set_quote_payment_deadlines(q, current_date - 5, null);

  q := pg_temp.accepted('S04 Acompte cette semaine', 'Volets roulants');
  perform public.set_quote_payment_deadlines(q, current_date + 3, null);

  q := pg_temp.accepted('S05 Acompte plus tard', 'Véranda');
  perform public.set_quote_payment_deadlines(q, current_date + 20, null);

  q := pg_temp.accepted('S06 Chèque à encaisser', 'Garde-corps');
  perform pg_temp.deposit(q, 595, 'Chèque', current_date);

  q := pg_temp.accepted('S07 Chèque rejeté', 'Moustiquaires');
  v_payment := pg_temp.deposit(q, 595, 'Chèque', current_date - 10);
  perform public.reject_payment(v_payment, current_date - 2, 'Provision insuffisante');

  q := pg_temp.accepted('S08 Promesse non tenue', 'Portail coulissant');
  perform public.create_follow_up(
    p_company_id => v_company, p_customer_id => (select customer_id from public.quotes where id = q),
    p_status => 'promise', p_priority => 'medium', p_channel => 'whatsapp', p_message => null,
    p_note => 'Le client a promis de payer l''acompte.', p_promised_date => current_date - 2,
    p_next_action_date => null, p_invoice_id => null, p_quote_id => q);

  q := pg_temp.accepted('S09 Facture à émettre', 'Fenêtres cuisine');
  perform pg_temp.deposit(q, 1190, 'Espèces');
  perform public.record_fulfilment(q, 'installation', current_date - 1);

  q := pg_temp.accepted('S10 Brouillon de facture', 'Pergola');
  perform pg_temp.deposit(q, 595, 'Espèces');
  perform public.record_fulfilment(q, 'installation', current_date - 1);
  perform public.create_invoice_from_quote(q, null);

  q := pg_temp.accepted('S11 Chantier annulé', 'Cloison vitrée');
  perform pg_temp.deposit(q, 595, 'Espèces');
  perform public.cancel_job(q, 'Le client renonce au projet.', 200, current_date);

  q := pg_temp.accepted('S12 Avenant envoyé', 'Fenêtres étage');
  v_amendment := (public.create_amendment(q)).id;
  perform public.update_quote_with_lines(v_amendment, (select customer_id from public.quotes where id = q),
    'Fenêtres étage', null, null, 0, 0, 0, 19,
    (select jsonb_agg(jsonb_build_object('description', description, 'product_type', product_type, 'unit', unit,
       'quantity', 2, 'unit_price', unit_price, 'source_line_id', source_line_id))
     from public.quote_lines where quote_id = v_amendment), '{}'::jsonb);
  perform pg_temp.send(v_amendment);

  perform pg_temp.job('S13 Brouillon', 'Store banne');

  q := pg_temp.job('S14 Refusé', 'Porte de garage');
  perform public.record_quote_rejection(pg_temp.send(q), 'Budget du client dépassé');

  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  raise notice 'qa-actions-fixtures: workshop "Atelier Actions QA (démo)" recreated with 14 scenarios.';
end $$;
