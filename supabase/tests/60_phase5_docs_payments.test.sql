-- Phase 5: document layout settings and immutable snapshots (A), rejected instrument marked handled (B),
-- undo of a wrongly confirmed cheque/traite collection (C), with roles and tenant isolation.
select plan(73);

create temp table ids (k text primary key, id uuid);
create temp table paths (k text primary key, p text);
create temp table nums (k text primary key, n numeric);
grant all on ids, paths, nums to authenticated;

insert into paths values
  ('logo', tests.id('company_a') || '/logo/' || gen_random_uuid() || '.png'),
  ('stamp', tests.id('company_a') || '/stamp/' || gen_random_uuid() || '.png'),
  ('spare', tests.id('company_a') || '/logo/' || gen_random_uuid() || '.png'),
  ('missing', tests.id('company_a') || '/logo/' || gen_random_uuid() || '.png'),
  ('b_logo', tests.id('company_b') || '/logo/' || gen_random_uuid() || '.png');

-- Fiscal readiness so that invoices can be issued (as the database owner).
update public.companies set tax_id = '1234567/A/M/000', address = coalesce(address, 'Rue de test, Sfax'),
  legal_name = coalesce(legal_name, name), default_tax = coalesce(default_tax, 19) where id = tests.id('company_a');

-- ================================================================ A. Document settings
select is((select doc_template || '/' || doc_accent || '/' || doc_margin_top_mm || '/' || doc_margin_bottom_mm || '/'
                  || doc_preprinted || '/' || doc_amount_in_words from public.companies where id = tests.id('company_a')),
          'classique/#0F1F3D/40/25/false/true', 'layout defaults');

select tests.authenticate_as('sales@a.fixture.artissant.test');
select is(tests.attempt($$ select public.update_document_settings('{"doc_accent":"#112233"}'::jsonb) $$), 'forbidden',
          'sales cannot change the document settings');
select is(tests.error_detail($$ insert into storage.objects (bucket_id, name, owner)
                               select 'company-assets', p, auth.uid() from paths where k = 'logo' $$), '42501',
          'sales cannot upload a logo');
select ok(not has_function_privilege('authenticated', 'public.company_doc_snapshot(uuid)', 'execute'),
          'company_doc_snapshot is internal: documents take their own snapshot');
select tests.clear_authentication();

select tests.authenticate_as('owner@a.fixture.artissant.test');
select is(tests.error_detail($$ select public.update_document_settings('{"doc_template":"fantaisie"}'::jsonb) $$), 'invalid_state',
          'unknown template refused');
select is(tests.error_detail($$ select public.update_document_settings('{"doc_accent":"rouge"}'::jsonb) $$), 'invalid_state',
          'accent must be #RRGGBB');
select is(tests.error_detail($$ select public.update_document_settings('{"doc_margin_top_mm":121}'::jsonb) $$), 'invalid_state',
          'margin above 120 refused');
select is(tests.error_detail($$ select public.update_document_settings('{"doc_margin_bottom_mm":-1}'::jsonb) $$), 'invalid_state',
          'negative margin refused');
select is(tests.error_detail($$ select public.update_document_settings('{"doc_preprinted":"oui"}'::jsonb) $$), 'invalid_state',
          'booleans must be booleans');
select is(tests.error_detail($$ select public.update_document_settings('{"doc_template":null}'::jsonb) $$), 'invalid_state',
          'template cannot be cleared');
select is(tests.error_detail(format($$ select public.update_document_settings(jsonb_build_object('doc_logo_path', %L)) $$,
                                    (select p from paths where k = 'b_logo'))), 'invalid_document_asset',
          'a path in another company folder is refused');
select is(tests.error_detail(format($$ select public.update_document_settings(jsonb_build_object('doc_logo_path', %L)) $$,
                                    (select p from paths where k = 'missing'))), 'invalid_document_asset',
          'a path without a stored file is refused');

select lives_ok($$ insert into storage.objects (bucket_id, name, owner)
                  select 'company-assets', p, auth.uid() from paths where k in ('logo', 'stamp', 'spare') $$,
                'the owner uploads logo and stamp files');
select is(tests.error_detail(format($$ select public.update_document_settings(jsonb_build_object('doc_stamp_path', %L)) $$,
                                    (select p from paths where k = 'logo'))), 'invalid_document_asset',
          'a stamp must live in the stamp folder');
select is(tests.error_detail($$ insert into storage.objects (bucket_id, name, owner)
                               values ('company-assets', tests.id('company_a') || '/other/x.png', auth.uid()) $$), '42501',
          'uploads go to the logo or stamp folder only');

select is(tests.events_written(format($$ select public.update_document_settings(jsonb_build_object('doc_template', 'moderne')) $$)), 1,
          'a settings update writes one event');
select lives_ok(format($$ select public.update_document_settings(jsonb_build_object(
    'doc_template', 'moderne', 'doc_accent', '#AA3300', 'doc_logo_path', %L, 'doc_stamp_path', %L,
    'doc_rc', '  B0123452019  ', 'doc_bank_name', '   ', 'doc_rib', '08 006 0123456789012 34',
    'doc_margin_top_mm', 30, 'doc_preprinted', true)) $$,
    (select p from paths where k = 'logo'), (select p from paths where k = 'stamp')), 'the owner updates the settings');
select is((select doc_template || '/' || doc_accent || '/' || doc_margin_top_mm || '/' || doc_margin_bottom_mm || '/'
                  || doc_preprinted || '/' || doc_rc || '/' || coalesce(doc_bank_name, 'null')
           from public.companies where id = tests.id('company_a')),
          'moderne/#AA3300/30/25/true/B0123452019/null', 'values stored, texts trimmed, blanks cleared, absent keys kept');
select is((select doc_logo_path from public.companies where id = tests.id('company_a')), (select p from paths where k = 'logo'),
          'the logo path is stored');
select lives_ok($$ select public.update_document_settings('{"accent":"#001122"}'::jsonb) $$, 'snapshot key names are accepted');
select is((select doc_template || '/' || doc_accent from public.companies where id = tests.id('company_a')), 'moderne/#001122',
          'a partial update changes only the keys present');
-- Events of one transaction share created_at: look the partial update's event up, not "the latest".
select ok(exists (select 1 from public.document_events where document_type = 'company'
             and event_type = 'document_settings_updated' and document_id = tests.id('company_a')
             and metadata -> 'keys' = '["doc_accent"]'::jsonb), 'the event lists the changed keys');
select tests.clear_authentication();

select tests.authenticate_as('admin@a.fixture.artissant.test');
select lives_ok($$ select public.update_document_settings('{"doc_amount_in_words":false}'::jsonb) $$, 'an admin can change the settings');
select tests.clear_authentication();

-- Tenant isolation on settings and files.
select tests.authenticate_as('owner@b.fixture.artissant.test');
select is((select count(*)::int from storage.objects where bucket_id = 'company-assets'
             and name like tests.id('company_a') || '/%'), 0, 'another company cannot see the files');
select is(tests.error_detail($$ insert into storage.objects (bucket_id, name, owner)
                               select 'company-assets', replace(p, 'logo/', 'logo/b-'), auth.uid() from paths where k = 'logo' $$),
          '42501', 'another company cannot upload into the folder');
select is(tests.error_detail(format($$ select public.update_document_settings(jsonb_build_object('doc_logo_path', %L)) $$,
                                    (select p from paths where k = 'logo'))), 'invalid_document_asset',
          'another company cannot reference the file');
select lives_ok($$ select public.update_document_settings('{"doc_accent":"#FFFFFF"}'::jsonb) $$, 'company B changes its own settings');
select is(tests.attempt($$ select public.company_doc_snapshot(tests.id('company_a')) $$), 'error:42501',
          'another company snapshot is not readable');
select tests.clear_authentication();
select is((select doc_accent from public.companies where id = tests.id('company_a')), '#001122', 'company A is unaffected');

-- ================================================================ A. Snapshots
select tests.authenticate_as('owner@a.fixture.artissant.test');
select lives_ok($$ select public.issue_invoice(tests.id('invoice_a_unpaid'), true) $$, 'an invoice is issued');
select is((select (issuer_snapshot -> 'doc' ->> 'template') || '/' || (issuer_snapshot -> 'doc' ->> 'accent') || '/'
                  || (issuer_snapshot -> 'doc' ->> 'amount_in_words')
           from public.invoices where id = tests.id('invoice_a_unpaid')),
          'moderne/#001122/false', 'the issued invoice freezes the current layout');
select is((select issuer_snapshot -> 'doc' ->> 'logo_path' from public.invoices where id = tests.id('invoice_a_unpaid')),
          (select p from paths where k = 'logo'), 'the snapshot keeps the logo path');
select is((select issuer_snapshot ->> 'tax_id' from public.invoices where id = tests.id('invoice_a_unpaid')),
          '1234567/A/M/000', 'the existing issuer snapshot keys are kept');
select ok((select not coalesce(issuer_snapshot ? 'doc', false) from public.invoices where id = tests.id('invoice_a')),
          'a draft invoice has no frozen layout');
select lives_ok($$ select public.update_document_settings('{"doc_template":"compact"}'::jsonb) $$, 'the layout changes after issue');
select is((select issuer_snapshot -> 'doc' ->> 'template' from public.invoices where id = tests.id('invoice_a_unpaid')),
          'moderne', 'later changes do not alter the issued invoice');

select lives_ok($$ select public.mark_delivery_note_delivered(tests.id('delivery_note_a'), 'Client') $$, 'the delivery note is delivered');
select is((select layout_snapshot ->> 'template' from public.delivery_notes where id = tests.id('delivery_note_a')),
          'compact', 'the delivered note freezes the current layout');
select lives_ok($$ select public.update_document_settings('{"doc_template":"classique"}'::jsonb) $$, 'the layout changes again');
select is((select layout_snapshot ->> 'template' from public.delivery_notes where id = tests.id('delivery_note_a')),
          'compact', 'later changes do not alter the delivered note');
select ok((select layout_snapshot is not null from public.quote_revisions
           where id = (select current_revision_id from public.quotes where id = tests.id('quote_a_sent'))),
          'an offered revision carries a layout snapshot');
select tests.clear_authentication();

select is(tests.error_detail($$ update public.invoices set issuer_snapshot = issuer_snapshot - 'doc' where id = tests.id('invoice_a_unpaid') $$),
          'issued_document_immutable', 'the invoice snapshot cannot be removed');
select is(tests.error_detail($$ update public.delivery_notes set layout_snapshot = '{}'::jsonb where id = tests.id('delivery_note_a') $$),
          'issued_document_immutable', 'the delivery note snapshot cannot be changed');
select is(tests.error_detail($$ update public.quote_revisions set layout_snapshot = '{}'::jsonb
                               where id = (select current_revision_id from public.quotes where id = tests.id('quote_a_sent')) $$),
          'invalid_state', 'the revision snapshot cannot be changed');

-- File deletion: only unreferenced files, only owner/admin.
select tests.authenticate_as('sales@a.fixture.artissant.test');
select set_config('storage.allow_delete_query', 'true', true);
delete from storage.objects where bucket_id = 'company-assets' and name = (select p from paths where k = 'spare');
select is((select count(*)::int from storage.objects where name = (select p from paths where k = 'spare')), 1, 'sales cannot delete a file');
select tests.clear_authentication();
select tests.authenticate_as('owner@a.fixture.artissant.test');
select set_config('storage.allow_delete_query', 'true', true);
select lives_ok($$ select public.update_document_settings('{"doc_logo_path":null}'::jsonb) $$, 'the logo is removed from the settings');
delete from storage.objects where bucket_id = 'company-assets' and name in (select p from paths where k in ('logo', 'stamp', 'spare'));
select is((select string_agg(k, ',' order by k) from paths
           where exists (select 1 from storage.objects o where o.name = paths.p)), 'logo,stamp',
          'files used by settings or snapshots stay; the unreferenced file is deleted');

-- ================================================================ B. Rejected instrument handled
insert into ids select 'traite', (public.create_payment(tests.id('invoice_a_unpaid'), 50, current_date, 'traite', null, 'T-9', 'BNA', current_date + 10)).id;
select public.reject_payment((select id from ids where k = 'traite'), current_date, 'Rejetée par la banque');
insert into nums select 'paid_before_handled', paid from public.invoices where id = tests.id('invoice_a_unpaid');

select is(tests.error_detail($$ select public.mark_rejected_payment_handled(tests.id('payment_a_pending'), null) $$),
          'payment_not_rejected', 'only a rejected instrument can be marked handled');
select is(tests.events_written($$ select public.mark_rejected_payment_handled((select id from ids where k = 'traite'), 'Client relancé') $$),
          1, 'marking handled writes one event');
select lives_ok($$ select public.mark_rejected_payment_handled((select id from ids where k = 'traite'), '  Client relancé  ') $$,
                'the rejection is marked handled');
select is((select status || '/' || rejection_handling_note || '/' || (rejection_handled_at is not null) || '/' || amount
           from public.payments where id = (select id from ids where k = 'traite')),
          'rejected/Client relancé/true/50.000', 'handled fields set, status and amount unchanged');
select is((select paid from public.invoices where id = tests.id('invoice_a_unpaid')), (select n from nums where k = 'paid_before_handled'),
          'the debt stays open');
select is(tests.error_detail($$ select public.mark_rejected_payment_handled((select id from ids where k = 'traite'), null) $$),
          'already_handled', 'a rejection is handled once');
select tests.clear_authentication();
select tests.authenticate_as('sales@a.fixture.artissant.test');
select is(tests.attempt($$ select public.mark_rejected_payment_handled((select id from ids where k = 'traite'), null) $$), 'forbidden',
          'sales cannot mark a rejection handled');
select tests.clear_authentication();

-- ================================================================ C. Undo a confirmed collection
select tests.authenticate_as('owner@a.fixture.artissant.test');
insert into nums select 'paid_before_cheque', paid from public.invoices where id = tests.id('invoice_a_unpaid');
insert into ids select 'cheque', (public.create_payment(tests.id('invoice_a_unpaid'), 200, current_date, 'cheque', null, 'C-5', 'BIAT', current_date + 2)).id;
select public.confirm_payment_collection((select id from ids where k = 'cheque'), current_date + 2);
select is((select paid from public.invoices where id = tests.id('invoice_a_unpaid')), (select n + 200 from nums where k = 'paid_before_cheque'),
          'the confirmed cheque reduces the balance');
select is(tests.error_detail($$ select public.revert_payment_collection((select id from ids where k = 'cheque'), '  ') $$),
          'invalid_state', 'a reason is required');
select is(tests.events_written($$ select public.revert_payment_collection((select id from ids where k = 'cheque'), 'Pas encore crédité') $$),
          1, 'undoing a collection writes one event');
select lives_ok($$ select public.revert_payment_collection((select id from ids where k = 'cheque'), 'Pas encore crédité') $$,
                'the collection is undone');
select is((select status || '/' || coalesce(collected_at::text, 'null') || '/' || (paid_at = current_date)
           from public.payments where id = (select id from ids where k = 'cheque')),
          'pending/null/true', 'the cheque is pending again, paid_at kept');
select is((select paid || '/' || balance || '/' || status from public.invoices where id = tests.id('invoice_a_unpaid')),
          (select n || '/' || (i.total - n) || '/' || case when n > 0 then 'partial' else 'unpaid' end
           from nums, public.invoices i where k = 'paid_before_cheque' and i.id = tests.id('invoice_a_unpaid')),
          'invoice paid, balance and status are restored');
select is((select count(*)::int || '/' || max(reason) || '/' || max(collected_at)::text from public.payment_collection_reversals
           where payment_id = (select id from ids where k = 'cheque')),
          '1/Pas encore crédité/' || (current_date + 2)::text, 'one audit row with the reason and the undone date');
select is(tests.error_detail($$ select public.revert_payment_collection((select id from ids where k = 'cheque'), 'encore') $$),
          'collection_not_revertible', 'a second undo fails');
select is(tests.error_detail($$ select public.revert_payment_collection(tests.id('payment_a'), 'virement') $$),
          'collection_not_revertible', 'a transfer collection cannot be undone');
insert into ids select 'cash', (public.create_payment(tests.id('invoice_a_unpaid'), 30, current_date, 'cash', null)).id;
select is(tests.error_detail($$ select public.revert_payment_collection((select id from ids where k = 'cash'), 'espèces') $$),
          'collection_not_revertible', 'a cash collection cannot be undone');

-- Corrected entry: the cash is reversed with a cheque replacement, which is then collected.
select public.reverse_payment((select id from ids where k = 'cash'), 'Mode erroné',
  jsonb_build_object('amount', 30, 'method', 'cheque', 'reference', 'C-6', 'expected_collection_date', current_date + 1));
insert into ids select 'replacement', id from public.payments where replacement_of_payment_id = (select id from ids where k = 'cash');
select public.confirm_payment_collection((select id from ids where k = 'replacement'), current_date + 1);
select is(tests.error_detail($$ select public.revert_payment_collection((select id from ids where k = 'replacement'), 'erreur') $$),
          'payment_corrected', 'a corrected entry cannot be undone');

-- Advances: undo before the invoice is issued, blocked once allocated to an issued invoice.
insert into ids select 'dep1', public.record_quote_deposit(tests.id('quote_a_accepted_open'), 100, current_date, 'cheque', null, 'C-7', 'BIAT', current_date + 1);
select public.confirm_payment_collection((select id from ids where k = 'dep1'), current_date + 1);
select lives_ok($$ select public.revert_payment_collection((select id from ids where k = 'dep1'), 'Confirmation annulée immédiatement') $$,
                'an unallocated advance collection can be undone');
select is((select sum(collected_amount)::numeric(14,3) || '/' || sum(pending_amount)::numeric(14,3) from public.v_payment_effects
           where quote_id = tests.id('quote_a_accepted_open') and payment_type = 'deposit'), '0.000/100.000',
          'the advance counts as pending again');
select public.confirm_payment_collection((select id from ids where k = 'dep1'), current_date + 1);
insert into ids select 'inv_open', (public.create_invoice_from_quote(tests.id('quote_a_accepted_open'), current_date + 30)).id;
select public.issue_invoice((select id from ids where k = 'inv_open'), true);
select is(tests.error_detail($$ select public.revert_payment_collection((select id from ids where k = 'dep1'), 'erreur') $$),
          'allocated_to_issued_invoice', 'an advance deducted on an issued invoice cannot be undone');
select tests.clear_authentication();

select tests.authenticate_as('sales@a.fixture.artissant.test');
select is(tests.attempt($$ select public.revert_payment_collection((select id from ids where k = 'replacement'), 'x') $$), 'forbidden',
          'sales cannot undo a collection');
select tests.clear_authentication();

select tests.authenticate_as('owner@b.fixture.artissant.test');
select is(tests.attempt($$ select public.revert_payment_collection((select id from ids where k = 'replacement'), 'x') $$), 'not_found',
          'another company cannot undo the collection');
select is(tests.attempt($$ select public.mark_rejected_payment_handled((select id from ids where k = 'traite'), null) $$), 'not_found',
          'another company cannot mark the rejection');
select is((select count(*)::int from public.payment_collection_reversals), 0, 'another company sees no undo records');
select tests.clear_authentication();

select tests.authenticate_as('owner@a.fixture.artissant.test');
select is(tests.error_detail($$ insert into public.payment_collection_reversals (company_id, payment_id, reason)
                               values (tests.id('company_a'), tests.id('payment_a'), 'direct') $$), '42501',
          'undo records are written by the RPC only');
select tests.clear_authentication();

select * from finish();
