-- T030 (US1, FR-002–FR-006): typed customers, duplicate warning with explicit override, archive/restore,
-- delete only when never used. Ids created here are kept in transaction-local settings (t30.*).
select plan(40);

select tests.authenticate_as('sales@a.fixture.artissant.test');

-- Creation with a name only: Particulier by default, {id} returned.
select set_config('t30.particulier', public.create_customer('{"name":"  Mme Ben Ali  "}'::jsonb)->>'id', true);
select ok(nullif(current_setting('t30.particulier', true), '') is not null, 'create_customer with a name only returns {id}');
select is((select customer_type from public.customers where id = current_setting('t30.particulier')::uuid), 'particulier', 'a new customer defaults to particulier');
select is((select name from public.customers where id = current_setting('t30.particulier')::uuid), 'Mme Ben Ali', 'the name is trimmed');

-- Entreprise fields are stored; normalized identifiers are generated.
select set_config('t30.entreprise', public.create_customer(
  '{"customer_type":"entreprise","name":"Alu Sfax SARL","legal_name":"Alu Sfax SARL","tax_id":"1234567/A/M/000",
    "billing_address":"Route de Tunis km 3, Sfax","contact_person":"M. Trabelsi","email":"compta@alusfax.tn",
    "phone":"+216 74 000 111","address":"Zone industrielle, Sfax"}'::jsonb)->>'id', true);
select is(
  (select concat_ws('|', customer_type, legal_name, tax_id, billing_address, contact_person, email)
     from public.customers where id = current_setting('t30.entreprise')::uuid),
  'entreprise|Alu Sfax SARL|1234567/A/M/000|Route de Tunis km 3, Sfax|M. Trabelsi|compta@alusfax.tn',
  'Entreprise fields are stored');
select is((select phone_normalized from public.customers where id = current_setting('t30.entreprise')::uuid), '74000111',
  'phone_normalized keeps the 8 national digits (spaces and +216 removed)');
select is((select tax_id_normalized from public.customers where id = current_setting('t30.entreprise')::uuid), '1234567AM000',
  'tax_id_normalized is upper-case alphanumerics only');
select set_config('t30.legal_only', public.create_customer('{"customer_type":"entreprise","legal_name":"Verre Plus"}'::jsonb)->>'id', true);
select is((select name from public.customers where id = current_setting('t30.legal_only')::uuid),
  'Verre Plus', 'an Entreprise without a display name uses its legal name');

-- Duplicate warning: nothing is inserted and no event is written.
select set_config('t30.dup_phone', public.create_customer('{"name":"Doublon tel","phone":"74 000 111"}'::jsonb)::text, true);
select ok(not (current_setting('t30.dup_phone')::jsonb ? 'id'), 'a likely duplicate (phone) returns no id');
select is(current_setting('t30.dup_phone')::jsonb->'duplicates'->0->>'id', current_setting('t30.entreprise'), 'the duplicate list names the existing customer');
select ok(current_setting('t30.dup_phone')::jsonb->'duplicates'->0->'matched_on' ? 'phone', 'the duplicate is matched on the phone');
select is((select count(*)::int from public.customers where name = 'Doublon tel'), 0, 'no customer is inserted on a duplicate warning');
select is(tests.events_written($sql$select public.create_customer('{"name":"Doublon tel","phone":"74000111"}'::jsonb)$sql$), 0, 'a duplicate warning writes no audit event');
select ok(public.create_customer('{"name":"Doublon MF","tax_id":"1234567 a m 000"}'::jsonb)->'duplicates'->0->'matched_on' ? 'tax_id',
  'a tax id written differently is a likely duplicate');
select ok(public.create_customer('{"name":"Client fixture bis","whatsapp":"+21620000001"}'::jsonb) ? 'id',
  'a WhatsApp number alone is not a duplicate criterion');

-- Explicit override.
select ok(public.create_customer('{"name":"Doublon tel","phone":"74 000 111"}'::jsonb, true) ? 'id', 'allow_duplicate inserts a distinct customer');
select is((select count(*)::int from public.customers where name = 'Doublon tel'), 1, 'the overridden duplicate exists once');

-- Validation (P0001 with a stable DETAIL).
select is(tests.error_detail($sql$select public.create_customer('{"phone":"20111222"}'::jsonb)$sql$), 'invalid_state', 'a customer without any name is rejected');
select is(tests.error_detail($sql$select public.create_customer('{"name":"X","customer_type":"public"}'::jsonb)$sql$), 'invalid_state', 'an unknown customer type is rejected');
select is(tests.error_detail($sql$select public.create_customer('{"name":"X","email":"pas-un-email"}'::jsonb)$sql$), 'invalid_state', 'an invalid e-mail is rejected');

-- Update: no self-duplicate, key-presence semantics, duplicate check on a changed identifier.
select is(public.update_customer(current_setting('t30.entreprise')::uuid, '{"name":"Alu Sfax","phone":"74000111"}'::jsonb)->>'id',
  current_setting('t30.entreprise'), 'updating with its own phone is not a duplicate');
select is((select legal_name from public.customers where id = current_setting('t30.entreprise')::uuid), 'Alu Sfax SARL', 'fields absent from the payload are kept');
select ok(public.update_customer(current_setting('t30.entreprise')::uuid, '{"phone":"20 000 001"}'::jsonb) ? 'duplicates',
  'changing the phone to another customer''s number returns duplicates');
select is((select phone from public.customers where id = current_setting('t30.entreprise')::uuid), '74000111', 'the phone is unchanged after a duplicate warning');
select ok(public.update_customer(current_setting('t30.entreprise')::uuid, '{"phone":"20 000 001"}'::jsonb, true) ? 'id', 'update with allow_duplicate saves');
select is((select phone_normalized from public.customers where id = current_setting('t30.entreprise')::uuid), '20000001', 'the overridden phone is stored');
select is(tests.events_written(format($sql$select public.update_customer(%L::uuid, '{"name":"Alu Sfax 2"}'::jsonb)$sql$, current_setting('t30.entreprise'))), 1,
  'update_customer writes exactly one audit event');

-- Historical customers (null type) keep null until the type is confirmed (D01.3.1).
select tests.clear_authentication();
update public.customers set customer_type = null where id = current_setting('t30.particulier')::uuid;
select tests.authenticate_as('sales@a.fixture.artissant.test');
select public.update_customer(current_setting('t30.particulier')::uuid, '{"name":"Mme Ben Ali"}'::jsonb);
select is((select customer_type from public.customers where id = current_setting('t30.particulier')::uuid),
  null, 'editing a historical customer without a type keeps it unconfirmed');
select public.update_customer(current_setting('t30.particulier')::uuid, '{"customer_type":"particulier"}'::jsonb);
select is((select customer_type from public.customers where id = current_setting('t30.particulier')::uuid),
  'particulier', 'the type is confirmed through update_customer');

-- Archived customers are not editable; restore brings them back.
select is(tests.error_detail($sql$select public.update_customer(tests.id('customer_a_archived'), '{"name":"X"}'::jsonb)$sql$), 'invalid_state', 'an archived customer is not editable');
select is(tests.error_detail($sql$select public.restore_customer(tests.id('customer_a'))$sql$), 'invalid_state', 'restoring a customer that is not archived is rejected');
select is(tests.events_written($sql$select public.restore_customer(tests.id('customer_a_archived'))$sql$), 1, 'restore_customer writes exactly one audit event');
select is(public.restore_customer(tests.id('customer_a_archived')), tests.id('customer_a_archived'), 'restore_customer returns the id');
select is((select archived_at from public.customers where id = tests.id('customer_a_archived')), null, 'the restored customer is active again');
select is(tests.error_detail($sql$select public.update_customer(tests.id('customer_a_archived'), '{"name":"Client restaure"}'::jsonb)$sql$), 'ok', 'a restored customer is editable');

-- Delete only when never used (FR-006).
select is(tests.error_detail($sql$select public.delete_unused_customer(tests.id('customer_a'))$sql$), 'invalid_state', 'a customer with history cannot be deleted');
select is((select count(*)::int from public.customers where id = tests.id('customer_a')), 1, 'the referenced customer still exists');
select is(tests.events_written($sql$select public.delete_unused_customer(tests.id('customer_a_unused'))$sql$), 1, 'delete_unused_customer writes exactly one audit event');
select is(public.delete_unused_customer(tests.id('customer_a_unused')), tests.id('customer_a_unused'), 'an unused customer is deleted');
select is((select count(*)::int from public.customers where id = tests.id('customer_a_unused')), 0, 'the unused customer is gone');
select tests.clear_authentication();

select throws_ok(format('delete from public.customers where id = %L', current_setting('t30.particulier')), '55000', null,
  'a direct delete is still refused outside delete_unused_customer');

select * from finish();
