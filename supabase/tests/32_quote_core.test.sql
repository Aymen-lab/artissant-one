-- T032 (US2, FR-009–FR-020, FR-024, FR-026 groundwork): chantier defaults, mm dimensions and their
-- validation, validity date, VAT default and refusal, notes split, and the non-draft content lock.
select plan(42);

-- Company A: VAT 7 % and a 15-day validity, set the way the settings will (owner data, not a quote rule).
update public.companies set default_tax = 7, default_quote_validity_days = 15 where id = tests.id('company_a');

select tests.authenticate_as('sales@a.fixture.artissant.test');
select set_config('t32.customer', public.create_customer(
  '{"customer_type":"entreprise","name":"Kammoun Batiment","contact_person":"M. Kammoun","phone":"74 111 222",
    "address":"Zone industrielle, Sfax"}'::jsonb)->>'id', true);

-- Created through the legacy positional arguments only (current client): defaults apply.
select set_config('t32.q1', (public.create_quote_with_lines(tests.id('company_a'), current_setting('t32.customer')::uuid,
  'Villa Gremda', 'Note interne', 'Conditions', 0, 0, 0, null, null, 'initial', null,
  '[{"unit":"piece","quantity":1,"unit_price":100}]'::jsonb)).id::text, true);
select is((select concat_ws('|', installation_address, site_contact_name, site_contact_phone) from public.quotes where id = current_setting('t32.q1')::uuid),
  'Zone industrielle, Sfax|M. Kammoun|74 111 222', 'chantier fields default from the customer on creation');
select is((select project_label from public.quotes where id = current_setting('t32.q1')::uuid), 'Villa Gremda', 'p_project_name fills project_label');
select is((select project_name from public.quotes where id = current_setting('t32.q1')::uuid), 'Villa Gremda', 'project_name stays aligned for current readers');
select is((select tax_rate from public.quotes where id = current_setting('t32.q1')::uuid), 7::numeric, 'a null rate defaults from companies.default_tax');
select is((select valid_until from public.quotes where id = current_setting('t32.q1')::uuid), current_date + 15, 'valid_until defaults to today + default_quote_validity_days');
select is((select internal_notes from public.quotes where id = current_setting('t32.q1')::uuid), 'Note interne', 'p_notes is stored as internal notes (A-02)');
select is((select notes from public.quotes where id = current_setting('t32.q1')::uuid), null, 'the retired notes column stays empty');
select is((select rounding_contract_version from public.quotes where id = current_setting('t32.q1')::uuid), 'provisional-1', 'the rounding contract version is recorded');

-- Changing the customer later does not change the quote (defaults apply once).
select ok(public.update_customer(current_setting('t32.customer')::uuid, '{"address":"Nouvelle adresse, Sfax"}'::jsonb) ? 'id', 'customer address changed');
select is((select installation_address from public.quotes where id = current_setting('t32.q1')::uuid), 'Zone industrielle, Sfax', 'the quote keeps its chantier address');

-- Explicit details: chantier, notes split, validity, mm lines.
select set_config('t32.q2', (public.create_quote_with_lines(tests.id('company_a'), current_setting('t32.customer')::uuid,
  null, null, null, 10, 20, 30, 19, null, 'initial', null,
  '[{"unit":"m2","width_mm":1200,"height_mm":1400,"quantity":2,"unit_price":480,"location_label":"Salon"},
    {"unit":"ml","length_mm":6200,"quantity":1,"unit_price":210},
    {"unit":"piece","width_mm":900,"height_mm":2100,"quantity":1,"unit_price":2450},
    {"unit":"m2","width_mm":333,"height_mm":333,"quantity":1,"unit_price":10}]'::jsonb,
  '{"project_label":"Appartement Lafayette","installation_address":"Rue de Marseille, Tunis","site_contact_name":null,
    "site_contact_phone":"98 000 000","internal_notes":"Marge serree","internal_site_notes":"Code porte 1234",
    "customer_notes":"Pose comprise","valid_until":"2027-01-31"}'::jsonb)).id::text, true);
select is((select concat_ws('|', project_label, installation_address, coalesce(site_contact_name, '<null>'), site_contact_phone)
             from public.quotes where id = current_setting('t32.q2')::uuid),
  'Appartement Lafayette|Rue de Marseille, Tunis|<null>|98 000 000', 'explicit chantier values win, an explicit null is not defaulted');
select is((select concat_ws('|', internal_notes, internal_site_notes, customer_notes) from public.quotes where id = current_setting('t32.q2')::uuid),
  'Marge serree|Code porte 1234|Pose comprise', 'internal, site and customer notes are stored separately');
select is((select valid_until from public.quotes where id = current_setting('t32.q2')::uuid), '2027-01-31'::date, 'an explicit valid_until is stored');
select is((select concat_ws('|', width_mm, height_mm, width, height, dimension_source, location_label, total)
             from public.quote_lines where quote_id = current_setting('t32.q2')::uuid and position = 0),
  '1200.000|1400.000|1.2|1.4|mm_entry|Salon|1612.800', 'm2 line: mm stored, legacy metres exact, 1.68 m2 x 2 x 480');
select is((select concat_ws('|', length_mm, width, dimension_source, total)
             from public.quote_lines where quote_id = current_setting('t32.q2')::uuid and position = 1),
  '6200.000|6.2|mm_entry|1302.000', 'ml line: length in mm, legacy width carries the length in metres');
select is((select concat_ws('|', width_mm, height_mm, total)
             from public.quote_lines where quote_id = current_setting('t32.q2')::uuid and position = 2),
  '900.000|2100.000|2450.000', 'piece line: dimensions kept but not billed');
select is((select total from public.quote_lines where quote_id = current_setting('t32.q2')::uuid and position = 3),
  1.109::numeric, 'no minimum area: 333 x 333 mm at 10/m2 is 1.109');
select is((select concat_ws('|', subtotal, tax_base, tax_amount, total) from public.quotes where id = current_setting('t32.q2')::uuid),
  '5365.909|5405.909|1027.123|6433.032', 'totals and tax_base follow the calculation contract');

-- Legacy metre lines still work and are marked as such.
select set_config('t32.q3', (public.create_quote_with_lines(tests.id('company_a'), current_setting('t32.customer')::uuid,
  'Legacy', null, null, 0, 0, 0, 19, null, 'initial', null,
  '[{"unit":"m2","width":1.2,"height":1.4,"quantity":1,"unit_price":200}]'::jsonb)).id::text, true);
select is((select concat_ws('|', coalesce(width_mm::text, '<null>'), width, height, dimension_source, total)
             from public.quote_lines where quote_id = current_setting('t32.q3')::uuid),
  '<null>|1.2|1.4|legacy_m|336.000', 'a metre line is stored as legacy_m with no mm values');

-- Dimension validation per unit (FR-015) and line validation.
select is(tests.error_detail($sql$select public.create_quote_with_lines(tests.id('company_a'), tests.id('customer_a'), 'X', null, null, 0, 0, 0, 19, null, 'initial', null, '[{"unit":"m2","width_mm":1200,"quantity":1,"unit_price":10}]'::jsonb)$sql$),
  'invalid_dimensions', 'm2 without height_mm is rejected');
select is(tests.error_detail($sql$select public.create_quote_with_lines(tests.id('company_a'), tests.id('customer_a'), 'X', null, null, 0, 0, 0, 19, null, 'initial', null, '[{"unit":"m2","width_mm":0,"height_mm":1400,"quantity":1,"unit_price":10}]'::jsonb)$sql$),
  'invalid_dimensions', 'm2 with a zero width is rejected');
select is(tests.error_detail($sql$select public.create_quote_with_lines(tests.id('company_a'), tests.id('customer_a'), 'X', null, null, 0, 0, 0, 19, null, 'initial', null, '[{"unit":"ml","width_mm":3000,"quantity":1,"unit_price":10}]'::jsonb)$sql$),
  'invalid_dimensions', 'ml without length_mm is rejected');
select is(tests.error_detail($sql$select public.create_quote_with_lines(tests.id('company_a'), tests.id('customer_a'), 'X', null, null, 0, 0, 0, 19, null, 'initial', null, '[{"unit":"m2","width":0,"height":0,"quantity":1,"unit_price":10}]'::jsonb)$sql$),
  'invalid_dimensions', 'a legacy m2 line without dimensions is rejected');
select is(tests.error_detail($sql$select public.create_quote_with_lines(tests.id('company_a'), tests.id('customer_a'), 'X', null, null, 0, 0, 0, 19, null, 'initial', null, '[{"unit":"piece","width_mm":-5,"quantity":1,"unit_price":10}]'::jsonb)$sql$),
  'invalid_dimensions', 'a negative dimension is rejected, even when not billed');
select is(tests.error_detail($sql$select public.create_quote_with_lines(tests.id('company_a'), tests.id('customer_a'), 'X', null, null, 0, 0, 0, 19, null, 'initial', null, '[{"unit":"piece","quantity":1,"unit_price":10}]'::jsonb)$sql$),
  'ok', 'piece needs no dimension');
select is(tests.error_detail($sql$select public.create_quote_with_lines(tests.id('company_a'), tests.id('customer_a'), 'X', null, null, 0, 0, 0, 19, null, 'initial', null, '[{"unit":"piece","quantity":0,"unit_price":10}]'::jsonb)$sql$),
  'invalid_state', 'a zero quantity is rejected');
select is(tests.error_detail($sql$select public.create_quote_with_lines(tests.id('company_a'), tests.id('customer_a'), 'X', null, null, 0, 0, 0, 19, null, 'initial', null, '[{"unit":"piece","quantity":1,"unit_price":-1}]'::jsonb)$sql$),
  'invalid_state', 'a negative unit price is rejected');

-- VAT: unsupported rate, and no company default.
select is(tests.error_detail($sql$select public.create_quote_with_lines(tests.id('company_a'), tests.id('customer_a'), 'X', null, null, 0, 0, 0, 150, null, 'initial', null, '[{"unit":"piece","quantity":1,"unit_price":10}]'::jsonb)$sql$),
  'invalid_vat_rate', 'a rate above 100 is rejected');
select tests.clear_authentication();
update public.companies set default_tax = null where id = tests.id('company_a');
select tests.authenticate_as('sales@a.fixture.artissant.test');
select is(tests.error_detail($sql$select public.create_quote_with_lines(tests.id('company_a'), tests.id('customer_a'), 'X', null, null, 0, 0, 0, null, null, 'initial', null, '[{"unit":"piece","quantity":1,"unit_price":10}]'::jsonb)$sql$),
  'invalid_vat_rate', 'a null rate without a company default is rejected, never 0 % or 19 %');
select is(tests.error_detail(format($sql$select public.update_quote_with_lines(%L::uuid, %L::uuid, 'X', null, null, 0, 0, 0, null, '[{"unit":"piece","quantity":1,"unit_price":10}]'::jsonb)$sql$, current_setting('t32.q1'), current_setting('t32.customer'))),
  'invalid_vat_rate', 'update also rejects a null rate without a company default');

-- Draft update: details absent are kept, chantier is not re-defaulted, lines switch to mm.
select is(tests.events_written(format($sql$select public.update_quote_with_lines(%L::uuid, %L::uuid, 'Villa Gremda', 'Note', null, 0, 0, 0, 19, '[{"unit":"piece","quantity":1,"unit_price":10}]'::jsonb)$sql$, current_setting('t32.q1'), current_setting('t32.customer'))),
  1, 'update_quote_with_lines writes exactly one audit event');
select is((public.update_quote_with_lines(current_setting('t32.q1')::uuid, current_setting('t32.customer')::uuid, 'Villa Gremda', 'Note v2', null,
  0, 0, 0, 19, '[{"unit":"ml","length_mm":2500,"quantity":2,"unit_price":100}]'::jsonb,
  '{"customer_notes":"Visible","valid_until":"2027-02-15"}'::jsonb)).total, 595.000::numeric, 'draft update recomputes the total from mm (2.5 ml x 2 x 100, 19 %)');
select is((select concat_ws('|', installation_address, internal_notes, customer_notes, valid_until) from public.quotes where id = current_setting('t32.q1')::uuid),
  'Zone industrielle, Sfax|Note v2|Visible|2027-02-15', 'update keeps absent details and stores the given ones');

-- Non-draft content is rejected (FR-026 groundwork).
select is(tests.error_detail($sql$select public.update_quote_with_lines(tests.id('quote_a_sent'), tests.id('customer_a'), 'X', null, null, 0, 0, 0, 19, '[{"unit":"piece","quantity":1,"unit_price":10}]'::jsonb)$sql$),
  'invalid_state', 'a sent quote cannot be edited');
select is(tests.error_detail($sql$select public.update_quote_with_lines(tests.id('quote_a_follow_up'), tests.id('customer_a'), 'X', null, null, 0, 0, 0, 19, '[{"unit":"piece","quantity":1,"unit_price":10}]'::jsonb)$sql$),
  'invalid_state', 'a follow_up quote cannot be edited');
select is(tests.error_detail($sql$select public.update_quote_with_lines(tests.id('quote_a_rejected'), tests.id('customer_a'), 'X', null, null, 0, 0, 0, 19, '[{"unit":"piece","quantity":1,"unit_price":10}]'::jsonb)$sql$),
  'invalid_state', 'a rejected quote cannot be edited');
select is(tests.error_detail($sql$select public.update_quote_with_lines(tests.id('quote_a_accepted_open'), tests.id('customer_a'), 'X', null, null, 0, 0, 0, 19, '[{"unit":"piece","quantity":1,"unit_price":10}]'::jsonb)$sql$),
  'invalid_state', 'an accepted quote cannot be edited');
select tests.clear_authentication();

-- The triggers enforce the same lock below the RPCs.
select is(tests.error_detail($sql$update public.quotes set customer_notes = 'x' where id = tests.id('quote_a_sent')$sql$), 'invalid_state',
  'content trigger: a sent quote''s content is locked');
select is(tests.error_detail($sql$update public.quote_lines set unit_price = 1 where quote_id = tests.id('quote_a_rejected')$sql$), 'invalid_state',
  'line trigger: a rejected quote''s lines are locked');
select throws_ok($$ update public.quotes set notes = 'x' where id = tests.id('quote_a_draft') $$, '23514', null,
  'the retired quotes.notes column cannot receive text (privacy, A-02)');

-- Schema: no hard-coded VAT default; fiscal confirmation pending for companies.
select ok((select column_default is null from information_schema.columns where table_schema = 'public' and table_name = 'companies' and column_name = 'default_tax')
  and (select column_default is null from information_schema.columns where table_schema = 'public' and table_name = 'quotes' and column_name = 'tax_rate'),
  'companies.default_tax and quotes.tax_rate have no default');
select is((select fiscal_profile_confirmed_at from public.companies where id = tests.id('company_b')), null, 'the fiscal profile starts unconfirmed');

select * from finish();
