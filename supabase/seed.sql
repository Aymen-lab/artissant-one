-- Synthetic demo data for the ISOLATED TEST PROJECT only. Never run against production.
-- Applied by `npm run db:test:seed` (scripts/supabase-test.mjs refuses production targets).
-- Self-guard: aborts if the database contains any user outside @demo.artissant.test.
--
-- Two companies with Owner / Admin / Sales users each. All demo users share the password
-- `Artissant-Demo-2026!` (synthetic test accounts only).
--
-- Business rows are created through the same RPCs the app uses, impersonating each demo user
-- via request.jwt.claims, so every trigger and business guard applies. Helpers live in pg_temp
-- and vanish with the session, so the schema stays defined by migrations alone.

create function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true),
         set_config('request.jwt.claim.sub', p_user::text, true);
$$;

create function pg_temp.demo_user(p_id uuid, p_email text, p_full_name text) returns void language sql as $$
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token
  ) values (
    '00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated', p_email,
    extensions.crypt('Artissant-Demo-2026!', extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', json_build_object('full_name', p_full_name), now(), now(),
    '', '', '', '', '', '', '', ''
  );
  insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
  values (
    gen_random_uuid(), p_id, p_id::text, 'email',
    json_build_object('sub', p_id::text, 'email', p_email, 'email_verified', true), now(), now(), now()
  );
$$;

-- Attaches an existing user to a company with a non-owner role (demo shortcut for an accepted invitation).
-- The membership comes first: profiles.company_id references user_roles(user_id, company_id).
create function pg_temp.add_member(p_owner uuid, p_user uuid, p_company uuid, p_role public.app_role)
returns void language plpgsql as $$
begin
  perform pg_temp.act_as(p_owner);
  insert into public.user_roles (user_id, company_id, role) values (p_user, p_company, p_role);
  update public.profiles set company_id = p_company where id = p_user;
end $$;

create function pg_temp.product(p_name text, p_type text, p_unit text, p_price numeric) returns uuid language sql as $$
  insert into public.products (company_id, name, product_type, unit, base_price, created_by)
  values (public.current_company_id(), p_name, p_type, p_unit, p_price, auth.uid())
  returning id;
$$;

create function pg_temp.customer(
  p_name text, p_phone text, p_address text, p_status public.customer_status,
  p_risk public.risk_level, p_notes text default null
) returns uuid language sql as $$
  insert into public.customers (company_id, name, phone, whatsapp, address, status, risk_level, notes)
  values (public.current_company_id(), p_name, p_phone, p_phone, p_address, p_status, p_risk, p_notes)
  returning id;
$$;

-- Width and height are in metres, as entered in the quote line editor.
create function pg_temp.line(
  p_product uuid, p_category text, p_type public.product_type, p_description text,
  p_width numeric, p_height numeric, p_quantity numeric, p_unit text, p_unit_price numeric
) returns jsonb language sql as $$
  select jsonb_build_object(
    'product_id', p_product, 'category', p_category, 'product_type', p_type, 'description', p_description,
    'width', p_width, 'height', p_height, 'quantity', p_quantity, 'unit', p_unit, 'unit_price', p_unit_price
  );
$$;

create function pg_temp.quote(
  p_customer uuid, p_project text, p_lines jsonb,
  p_discount numeric default 0, p_transport numeric default 0, p_installation numeric default 0
) returns uuid language sql as $$
  select (public.create_quote_with_lines(
    p_company_id => public.current_company_id(),
    p_customer_id => p_customer,
    p_project_name => p_project,
    p_notes => null,
    p_conditions => 'Acompte de 30 % à la commande. Solde à la livraison.',
    p_discount => p_discount,
    p_transport => p_transport,
    p_installation => p_installation,
    p_tax_rate => (select default_tax from public.companies where id = public.current_company_id()),
    p_created_by => auth.uid(),
    p_quote_type => 'initial',
    p_parent_quote_id => null,
    p_lines => p_lines
  )).id;
$$;

-- Walks a quote through the commercial workflow, e.g. '{sent,accepted}': sent = R1 offered on WhatsApp,
-- accepted / rejected = the answer recorded on R1 (the revision RPCs are the only way to change the status).
create function pg_temp.walk(p_quote uuid, p_statuses text[]) returns void language plpgsql as $$
declare s text; v_revision uuid;
begin
  foreach s in array p_statuses loop
    if s = 'sent' then
      v_revision := (public.offer_quote_revision(p_quote, 'whatsapp', current_date)).id;
    elsif s = 'accepted' then
      perform public.record_quote_acceptance(v_revision, current_date, 'in_person', 'Client (démo)');
    elsif s = 'rejected' then
      perform public.record_quote_rejection(v_revision, 'Budget du client dépassé');
    end if;
  end loop;
end $$;

create function pg_temp.total(p_quote uuid) returns numeric language sql as $$
  select total from public.quotes where id = p_quote;
$$;

create function pg_temp.deliver_all(p_invoice uuid, p_quote uuid, p_address text) returns uuid language sql as $$
  select public.create_delivery_note_from_invoice(
    p_invoice_id => p_invoice,
    p_lines => (select jsonb_agg(jsonb_build_object('source_quote_line_id', id, 'quantity', quantity))
                from public.quote_lines where quote_id = p_quote),
    p_delivery_address => p_address,
    p_notes => null
  );
$$;

do $seed$
declare
  -- Company A: Menuiserie Atlas Alu (Sfax)
  a_owner constant uuid := 'a0000000-0000-4000-8000-00000000a001';
  a_admin constant uuid := 'a0000000-0000-4000-8000-00000000a002';
  a_sales constant uuid := 'a0000000-0000-4000-8000-00000000a003';
  -- Company B: Alu Carthage Fermetures (La Marsa)
  b_owner constant uuid := 'b0000000-0000-4000-8000-00000000b001';
  b_admin constant uuid := 'b0000000-0000-4000-8000-00000000b002';
  b_sales constant uuid := 'b0000000-0000-4000-8000-00000000b003';

  company_a uuid; company_b uuid;
  p_fen uuid; p_pf uuid; p_vol uuid; p_mous uuid; p_gc uuid; p_pose uuid;
  c1 uuid; c2 uuid; c3 uuid; c4 uuid; c5 uuid; c6 uuid;
  q uuid; inv uuid;
begin
  if exists (select 1 from auth.users where email not like '%@demo.artissant.test') then
    raise exception 'seed.sql: database contains non-demo users. This seed is for the isolated test project only.';
  end if;
  if exists (select 1 from auth.users where id = a_owner) then
    raise notice 'seed.sql: demo data already present, nothing to do.';
    return;
  end if;
  if exists (select 1 from public.companies) then
    raise exception 'seed.sql: companies already exist without demo users; refusing to mix data.';
  end if;

  -- Users (profiles are created by the on_auth_user_created trigger)
  perform pg_temp.demo_user(a_owner, 'owner.atlas@demo.artissant.test', 'Karim Ben Salah');
  perform pg_temp.demo_user(a_admin, 'admin.atlas@demo.artissant.test', 'Leïla Trabelsi');
  perform pg_temp.demo_user(a_sales, 'sales.atlas@demo.artissant.test', 'Youssef Gharbi');
  perform pg_temp.demo_user(b_owner, 'owner.carthage@demo.artissant.test', 'Sonia Mejri');
  perform pg_temp.demo_user(b_admin, 'admin.carthage@demo.artissant.test', 'Hatem Jaziri');
  perform pg_temp.demo_user(b_sales, 'sales.carthage@demo.artissant.test', 'Amira Chaabane');

  -- ─── Company A ───────────────────────────────────────────────────────────────
  perform pg_temp.act_as(a_owner);
  company_a := public.create_company_with_owner(
    p_name => 'Menuiserie Atlas Alu', p_phone => '+216 74 000 100',
    p_address => 'Route de Gremda km 4, 3062 Sfax', p_email => 'contact@atlas-alu.demo.artissant.test'
  );
  update public.companies
     set tax_id = '0000001/A/M/000', legal_name = name, default_tax = 19,
         payment_terms = 'Acompte 30 % à la commande, solde à la livraison'
   where id = company_a;
  perform pg_temp.add_member(a_owner, a_admin, company_a, 'admin');
  perform pg_temp.add_member(a_owner, a_sales, company_a, 'sales');

  perform pg_temp.act_as(a_owner);
  p_fen  := pg_temp.product('Fenêtre coulissante aluminium 2 vantaux', 'Fenêtre', 'm2', 380);
  p_pf   := pg_temp.product('Porte-fenêtre battante aluminium', 'Porte-fenêtre', 'm2', 460);
  p_vol  := pg_temp.product('Volet roulant motorisé', 'Volet', 'piece', 690);
  p_mous := pg_temp.product('Moustiquaire enroulable', 'Moustiquaire', 'piece', 145);
  p_gc   := pg_temp.product('Garde-corps verre feuilleté', 'Garde-corps', 'ml', 420);
  p_pose := pg_temp.product('Pose et réglage sur chantier', 'Pose', 'forfait', 350);

  perform pg_temp.act_as(a_sales);
  c1 := pg_temp.customer('Mohamed Ali Karray', '+216 20 000 101', 'Route de l''Aéroport km 6, Sfax', 'active', 'low');
  c2 := pg_temp.customer('Société Immobilière Les Oliviers', '+216 74 000 102', 'Avenue Habib Bourguiba, Sfax', 'active', 'medium', 'Promoteur, plusieurs chantiers par an.');
  c3 := pg_temp.customer('Rania Ellouze', '+216 22 000 103', 'Route de Tunis km 3, Sfax', 'lead', 'low');
  c4 := pg_temp.customer('Clinique Ennour', '+216 74 000 104', 'Rue de Mahdia, Sfax', 'active', 'high', 'Paiements souvent en retard.');
  c5 := pg_temp.customer('Hôtel Kerkennah Palms', '+216 74 000 105', 'Zone touristique Sidi Fredj, Kerkennah', 'active', 'medium');
  c6 := pg_temp.customer('Nizar Feki', '+216 98 000 106', 'Sakiet Ezzit, Sfax', 'inactive', 'low');

  -- Draft
  q := pg_temp.quote(c3, 'Rénovation appartement Route de Tunis', jsonb_build_array(
    pg_temp.line(p_fen, 'Salon', 'fenetres', 'Fenêtre coulissante 2 vantaux, RAL 9016', 1.20, 1.40, 3, 'm2', 380),
    pg_temp.line(p_mous, 'Chambre', 'autre', 'Moustiquaire enroulable', 0, 0, 3, 'piece', 145)));

  -- Sent
  q := pg_temp.quote(c1, 'Villa Karray : baie vitrée du salon', jsonb_build_array(
    pg_temp.line(p_pf, 'Salon', 'baies_vitrees', 'Porte-fenêtre battante 2 vantaux', 2.40, 2.20, 1, 'm2', 460),
    pg_temp.line(p_vol, 'Salon', 'volet_roulant', 'Volet roulant motorisé', 0, 0, 1, 'piece', 690),
    pg_temp.line(p_pose, 'Salon', 'autre', 'Pose et réglage', 0, 0, 1, 'forfait', 350)));
  perform pg_temp.walk(q, '{sent}');

  -- Follow-up, with a WhatsApp reminder waiting for an answer
  q := pg_temp.quote(c5, 'Hôtel : remplacement des fenêtres des chambres', jsonb_build_array(
    pg_temp.line(p_fen, 'Chambre', 'fenetres', 'Fenêtre coulissante 2 vantaux', 1.00, 1.20, 24, 'm2', 380),
    pg_temp.line(p_pose, 'Chambre', 'autre', 'Pose par lot de 6 chambres', 0, 0, 4, 'forfait', 350)), p_discount => 500);
  perform pg_temp.walk(q, '{sent}');
  perform public.create_follow_up(
    p_company_id => company_a, p_customer_id => c5, p_status => 'waiting', p_priority => 'medium',
    p_channel => 'whatsapp', p_message => 'Bonjour, avez-vous pu étudier notre devis pour les chambres ?',
    p_note => 'Le directeur attend la validation du siège.', p_promised_date => null,
    p_next_action_date => current_date + 3, p_invoice_id => null, p_quote_id => q,
    p_language => 'fr', p_tone => 'friendly');

  -- Rejected
  q := pg_temp.quote(c6, 'Garde-corps de la terrasse', jsonb_build_array(
    pg_temp.line(p_gc, 'Extérieur', 'garde_corps', 'Garde-corps verre feuilleté 44.2', 8.50, 0, 1, 'ml', 420)));
  perform pg_temp.walk(q, '{sent,rejected}');

  -- Accepted, in production, 30 % deposit by bank transfer
  q := pg_temp.quote(c2, 'Résidence Les Oliviers : bloc B', jsonb_build_array(
    pg_temp.line(p_fen, 'Chambre', 'fenetres', 'Fenêtre coulissante 2 vantaux', 1.40, 1.25, 12, 'm2', 380),
    pg_temp.line(p_vol, 'Chambre', 'volet_roulant', 'Volet roulant motorisé', 0, 0, 12, 'piece', 690),
    pg_temp.line(p_pose, 'Chambre', 'autre', 'Pose bloc B', 0, 0, 2, 'forfait', 350)), p_transport => 180);
  perform pg_temp.walk(q, '{sent,accepted}');
  perform pg_temp.act_as(a_admin);
  perform public.record_quote_deposit(p_quote_id => q, p_amount => round(pg_temp.total(q) * 0.30, 3),
    p_paid_at => current_date - 12, p_method => 'Virement bancaire', p_notes => 'Acompte 30 %');
  perform public.set_quote_work_status(p_quote_id => q, p_work_status => 'in_production', p_planned_installation_date => current_date + 21);

  -- Accepted, installation scheduled, no deposit yet
  perform pg_temp.act_as(a_sales);
  q := pg_temp.quote(c5, 'Hôtel : moustiquaires du restaurant', jsonb_build_array(
    pg_temp.line(p_mous, 'Extérieur', 'autre', 'Moustiquaire enroulable grande largeur', 0, 0, 6, 'piece', 145)));
  perform pg_temp.walk(q, '{sent,accepted}');
  perform pg_temp.act_as(a_admin);  -- work tracking is Owner/Admin only (D13)
  perform public.set_quote_work_status(p_quote_id => q, p_work_status => 'installation_scheduled', p_planned_installation_date => current_date + 10);

  -- Completed, invoiced 45 days ago, deposit by cheque plus one partial payment, now overdue
  q := pg_temp.quote(c4, 'Clinique Ennour : façade principale', jsonb_build_array(
    pg_temp.line(p_fen, 'Bureau', 'fenetres', 'Fenêtre coulissante 2 vantaux', 1.60, 1.40, 10, 'm2', 380),
    pg_temp.line(p_gc, 'Extérieur', 'garde_corps', 'Garde-corps verre feuilleté', 12.00, 0, 1, 'ml', 420)), p_transport => 250);
  perform pg_temp.walk(q, '{sent,accepted}');
  perform pg_temp.act_as(a_admin);
  -- A cheque starts pending; this one cleared five days after it was handed over.
  inv := public.record_quote_deposit(p_quote_id => q, p_amount => round(pg_temp.total(q) * 0.40, 3),
    p_paid_at => current_date - 75, p_method => 'Chèque', p_notes => 'Chèque n° 0000451',
    p_reference => '0000451', p_bank_name => 'BIAT', p_expected_collection_date => current_date - 70);
  perform public.confirm_payment_collection(inv, current_date - 70);
  perform public.set_quote_work_status(p_quote_id => q, p_work_status => 'completed', p_planned_installation_date => null);
  inv := (public.create_invoice_from_quote(p_quote_id => q, p_due_date => current_date - 15)).id;
  perform public.create_payment(p_invoice_id => inv, p_amount => round(pg_temp.total(q) * 0.20, 3),
    p_paid_at => current_date - 20, p_method => 'Virement bancaire', p_notes => null);
  perform public.create_follow_up(
    p_company_id => company_a, p_customer_id => c4, p_status => 'promise', p_priority => 'high',
    p_channel => 'phone', p_message => null, p_note => 'Le comptable promet un virement en fin de semaine.',
    p_promised_date => current_date + 4, p_next_action_date => current_date + 5, p_invoice_id => inv, p_quote_id => null,
    p_language => 'fr', p_tone => 'firm');

  -- Completed, invoiced, fully paid, delivered
  perform pg_temp.act_as(a_sales);
  q := pg_temp.quote(c1, 'Villa Karray : cuisine', jsonb_build_array(
    pg_temp.line(p_fen, 'Cuisine', 'fenetres', 'Fenêtre coulissante 2 vantaux', 1.00, 1.00, 2, 'm2', 380),
    pg_temp.line(p_mous, 'Cuisine', 'autre', 'Moustiquaire enroulable', 0, 0, 2, 'piece', 145)));
  perform pg_temp.walk(q, '{sent,accepted}');
  perform pg_temp.act_as(a_admin);
  perform public.set_quote_work_status(p_quote_id => q, p_work_status => 'completed', p_planned_installation_date => null);
  inv := (public.create_invoice_from_quote(p_quote_id => q, p_due_date => current_date - 5)).id;
  perform public.create_payment(p_invoice_id => inv, p_amount => pg_temp.total(q),
    p_paid_at => current_date - 8, p_method => 'Espèces', p_notes => null);
  perform pg_temp.deliver_all(inv, q, 'Route de l''Aéroport km 6, Sfax');

  -- Invoiced, nothing paid, overdue; escalated reminder
  perform pg_temp.act_as(a_sales);
  q := pg_temp.quote(c2, 'Résidence Les Oliviers : parties communes', jsonb_build_array(
    pg_temp.line(p_gc, 'Extérieur', 'garde_corps', 'Garde-corps des cages d''escalier', 20.00, 0, 1, 'ml', 420)));
  perform pg_temp.walk(q, '{sent,accepted}');
  perform pg_temp.act_as(a_admin);
  perform public.set_quote_work_status(p_quote_id => q, p_work_status => 'completed', p_planned_installation_date => null);
  inv := (public.create_invoice_from_quote(p_quote_id => q, p_due_date => current_date - 30)).id;
  perform public.create_follow_up(
    p_company_id => company_a, p_customer_id => c2, p_status => 'escalated', p_priority => 'high',
    p_channel => 'whatsapp', p_message => 'Rappel : la facture des parties communes est échue depuis 30 jours.',
    p_note => null, p_promised_date => null, p_next_action_date => current_date, p_invoice_id => inv, p_quote_id => null,
    p_language => 'fr', p_tone => 'final');

  -- ─── Company B ───────────────────────────────────────────────────────────────
  perform pg_temp.act_as(b_owner);
  company_b := public.create_company_with_owner(
    p_name => 'Alu Carthage Fermetures', p_phone => '+216 71 000 200',
    p_address => 'Avenue Taïeb Mhiri, 2070 La Marsa', p_email => 'contact@alu-carthage.demo.artissant.test'
  );
  update public.companies set tax_id = '0000002/B/M/000', legal_name = name, default_tax = 19 where id = company_b;
  perform pg_temp.add_member(b_owner, b_admin, company_b, 'admin');
  perform pg_temp.add_member(b_owner, b_sales, company_b, 'sales');

  perform pg_temp.act_as(b_owner);
  p_fen  := pg_temp.product('Fenêtre oscillo-battante aluminium', 'Fenêtre', 'm2', 410);
  p_pf   := pg_temp.product('Porte d''entrée aluminium isolée', 'Porte', 'piece', 2300);
  p_vol  := pg_temp.product('Volet roulant manuel', 'Volet', 'piece', 420);
  p_pose := pg_temp.product('Pose', 'Pose', 'forfait', 280);

  perform pg_temp.act_as(b_sales);
  c1 := pg_temp.customer('Ahmed Bouazizi', '+216 23 000 201', 'Rue du Lac Biwa, Les Berges du Lac', 'active', 'low');
  c2 := pg_temp.customer('Café Sidi Bou', '+216 71 000 202', 'Place Sidi Bou Saïd', 'active', 'medium');
  c3 := pg_temp.customer('Inès Hammami', '+216 50 000 203', 'Carthage Byrsa', 'lead', 'low');
  c4 := pg_temp.customer('École privée El Manar', '+216 71 000 204', 'El Manar 2, Tunis', 'active', 'low');

  q := pg_temp.quote(c3, 'Maison Hammami : fenêtres de l''étage', jsonb_build_array(
    pg_temp.line(p_fen, 'Chambre', 'fenetres', 'Fenêtre oscillo-battante', 1.10, 1.30, 4, 'm2', 410)));

  q := pg_temp.quote(c2, 'Café : porte d''entrée', jsonb_build_array(
    pg_temp.line(p_pf, 'Extérieur', 'portes', 'Porte d''entrée aluminium isolée', 0, 0, 1, 'piece', 2300),
    pg_temp.line(p_pose, 'Extérieur', 'autre', 'Pose', 0, 0, 1, 'forfait', 280)));
  perform pg_temp.walk(q, '{sent}');

  q := pg_temp.quote(c2, 'Café : volets de la terrasse', jsonb_build_array(
    pg_temp.line(p_vol, 'Extérieur', 'volet_roulant', 'Volet roulant manuel', 0, 0, 5, 'piece', 420)));
  perform pg_temp.walk(q, '{sent,rejected}');

  q := pg_temp.quote(c1, 'Appartement Bouazizi', jsonb_build_array(
    pg_temp.line(p_fen, 'Salon', 'fenetres', 'Fenêtre oscillo-battante', 1.50, 1.40, 3, 'm2', 410),
    pg_temp.line(p_vol, 'Salon', 'volet_roulant', 'Volet roulant manuel', 0, 0, 3, 'piece', 420)));
  perform pg_temp.walk(q, '{sent,accepted}');
  perform pg_temp.act_as(b_admin);
  perform public.record_quote_deposit(p_quote_id => q, p_amount => round(pg_temp.total(q) * 0.30, 3),
    p_paid_at => current_date - 4, p_method => 'Espèces', p_notes => null);
  perform public.set_quote_work_status(p_quote_id => q, p_work_status => 'materials_purchase', p_planned_installation_date => current_date + 30);

  perform pg_temp.act_as(b_sales);
  q := pg_temp.quote(c4, 'École El Manar : salles de classe', jsonb_build_array(
    pg_temp.line(p_fen, 'Bureau', 'fenetres', 'Fenêtre oscillo-battante', 1.80, 1.50, 8, 'm2', 410),
    pg_temp.line(p_pose, 'Bureau', 'autre', 'Pose pendant les vacances scolaires', 0, 0, 2, 'forfait', 280)));
  perform pg_temp.walk(q, '{sent,accepted}');
  perform pg_temp.act_as(b_admin);
  perform public.set_quote_work_status(p_quote_id => q, p_work_status => 'completed', p_planned_installation_date => null);
  inv := (public.create_invoice_from_quote(p_quote_id => q, p_due_date => current_date + 15)).id;
  -- A traite is pending until its due date: the invoice stays open meanwhile.
  perform public.create_payment(p_invoice_id => inv, p_amount => pg_temp.total(q),
    p_paid_at => current_date - 1, p_method => 'Traite', p_notes => 'Traite à 30 jours',
    p_reference => 'TR-2026-014', p_bank_name => 'STB', p_expected_collection_date => current_date + 29);
  perform pg_temp.deliver_all(inv, q, 'El Manar 2, Tunis');

  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  -- Demo workshops keep full access (decision D15.11): complimentary, not trials that would expire.
  update public.company_subscriptions
  set complimentary = true, complimentary_reason = 'Atelier de démonstration QA',
      trial_started_at = null, trial_ends_at = null, trial_granted_to = null
  where company_id in (company_a, company_b);
  raise notice 'seed.sql: demo companies % and % created.', company_a, company_b;
end
$seed$;
