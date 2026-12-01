-- T073, T074, T075 (Phase 4): full-scope amendments, one fulfilment per job, final invoice draft -> issue
-- with the amendment, readiness and early-invoicing gates and exactly-once advance allocation.
select plan(39);

create temp table ids (k text primary key, id uuid);
grant all on ids to authenticated;

-- Amendment lines/details helper: the current lines of a quote as the RPC payload.
create function pg_temp.lines_of(p_quote uuid) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'category', category, 'product_type', product_type, 'description', description,
    'width', width, 'height', height, 'width_mm', width_mm, 'height_mm', height_mm, 'length_mm', length_mm,
    'quantity', quantity, 'unit', unit, 'unit_price', unit_price) order by position), '[]'::jsonb)
  from public.quote_lines where quote_id = p_quote
$$;
-- New functions are private by default (hardening A): the test helper is called as the owner.
grant execute on function pg_temp.lines_of(uuid) to authenticated;

select tests.authenticate_as('owner@a.fixture.artissant.test');
insert into ids values ('root', tests.id('quote_a_accepted_open'));

-- ---------------------------------------------------------------- Amendments (T073)
select is(tests.error_detail($$ select public.create_amendment(tests.id('quote_a_draft')) $$), 'invalid_state',
          'only an accepted quote can be amended');
insert into ids select 'am1', (public.create_amendment((select id from ids where k = 'root'))).id;
select is((select quote_type || '/' || status from public.quotes where id = (select id from ids where k = 'am1')),
          'amendment/draft', 'create_amendment opens an amendment draft');
select is((select count(*) from public.quote_lines where quote_id = (select id from ids where k = 'am1')),
          (select count(*) from public.quote_lines where quote_id = (select id from ids where k = 'root')),
          'the draft copies the full agreed scope');
select is((select count(*) from public.quote_lines where quote_id = (select id from ids where k = 'am1') and source_line_id is null),
          0::bigint, 'every copied line keeps its source line');
select is((select total from public.quotes where id = (select id from ids where k = 'am1')),
          (select total from public.quotes where id = (select id from ids where k = 'root')), 'same scope, same total');
select is(tests.error_detail($$ select public.create_amendment((select id from ids where k = 'root')) $$), 'amendment_unresolved',
          'at most one unresolved amendment per job');
select is(tests.error_detail($$ select public.create_amendment((select id from ids where k = 'am1')) $$), 'not_root_quote',
          'an amendment is created from the root');
select is(tests.error_detail($$ select public.create_invoice_from_quote((select id from ids where k = 'root'), current_date + 30) $$),
          'amendment_unresolved', 'an unresolved amendment blocks the invoice draft');

-- Withdraw: no financial effect, unblocks.
select lives_ok($$ select public.withdraw_amendment((select id from ids where k = 'am1'), 'Client a renoncé') $$, 'a draft amendment can be withdrawn');
select isnt((select archived_at from public.quotes where id = (select id from ids where k = 'am1')), null, 'the withdrawn amendment is kept, archived');

-- Edit, offer and accept a second amendment with a 50 TND discount.
insert into ids select 'am2', (public.create_amendment((select id from ids where k = 'root'))).id;
select lives_ok($$
  select public.update_quote_with_lines(q.id, q.customer_id, q.project_name, q.internal_notes, q.conditions,
    50, q.transport, q.installation, q.tax_rate, pg_temp.lines_of(q.id), '{}'::jsonb)
  from public.quotes q where q.id = (select id from ids where k = 'am2') $$, 'the amendment draft is edited');
insert into ids select 'contract_before', null;
select lives_ok($$ select public.offer_quote_revision((select id from ids where k = 'am2'), 'email', current_date) $$, 'the amendment is offered');
select is((select current_contract_amount from public.quotes where id = (select id from ids where k = 'root')),
          (select total from public.quotes where id = (select id from ids where k = 'root')), 'an offered amendment changes nothing');
select lives_ok($$ select public.record_quote_acceptance(
    (select current_revision_id from public.quotes where id = (select id from ids where k = 'am2')),
    current_date, 'in_person', 'Client (test)') $$, 'the amendment is accepted');
select is((select current_contract_amount from public.quotes where id = (select id from ids where k = 'root')),
          (select total from public.quotes where id = (select id from ids where k = 'am2')), 'acceptance moves the contract to the amendment total');
select ok((select total from public.quotes where id = (select id from ids where k = 'am2'))
          < (select total from public.quotes where id = (select id from ids where k = 'root')), 'the discount lowered the contract');
select is(public.current_scope_quote_id((select id from ids where k = 'root')), (select id from ids where k = 'am2'),
          'the accepted amendment is the current scope');

-- ---------------------------------------------------------------- Fulfilment (T074)
select tests.clear_authentication();
select tests.authenticate_as('sales@a.fixture.artissant.test');
select is(tests.attempt($$ select public.record_fulfilment((select id from ids where k = 'root'), 'installation') $$), 'forbidden',
          'sales cannot record fulfilment');
select tests.clear_authentication();
select tests.authenticate_as('owner@a.fixture.artissant.test');
select is(tests.error_detail($$ select public.record_fulfilment((select id from ids where k = 'root'), 'installation', current_date + 1) $$),
          'invalid_state', 'no future fulfilment date');
select is(tests.events_written($$ select public.record_fulfilment((select id from ids where k = 'root'), 'installation', current_date, 'Posé') $$),
          1, 'recording fulfilment writes one event');
select lives_ok($$ select public.record_fulfilment((select id from ids where k = 'root'), 'installation', current_date, 'Posé') $$, 'recording fulfilment');
select is(tests.error_detail($$ select public.record_fulfilment((select id from ids where k = 'root'), 'delivery') $$),
          'already_fulfilled', 'one completion per job');

-- ---------------------------------------------------------------- Final invoice (T075)
-- Advances: one collected (cash) and one pending (cheque) on the root before invoicing.
insert into ids select 'cash', public.record_quote_deposit((select id from ids where k = 'root'), 100, current_date, 'cash', null);
insert into ids select 'cheque', public.record_quote_deposit((select id from ids where k = 'root'), 40, current_date, 'cheque', null,
                                                            'C-77', 'BIAT', current_date + 10);

insert into ids select 'inv', (public.create_invoice_from_quote((select id from ids where k = 'root'), current_date + 30)).id;
select is((select issue_state || '/' || coalesce(invoice_number, 'none') from public.invoices where id = (select id from ids where k = 'inv')),
          'draft/none', 'the draft has no number');
select is((select total from public.invoices where id = (select id from ids where k = 'inv')),
          (select current_contract_amount from public.quotes where id = (select id from ids where k = 'root')), 'the draft bills the current contract');
select is((select count(*) from public.invoice_lines where invoice_id = (select id from ids where k = 'inv')),
          (select count(*) from public.quote_lines where quote_id = (select id from ids where k = 'am2')), 'draft lines come from the current scope');

-- Readiness: clear the fiscal id (as the database owner), then restore it.
select tests.clear_authentication();
update public.companies set tax_id = null where id = tests.id('company_a');
select tests.authenticate_as('owner@a.fixture.artissant.test');
select is(tests.error_detail($$ select public.issue_invoice((select id from ids where k = 'inv'), false) $$),
          'fiscal_readiness_incomplete', 'missing fiscal data blocks issue');
select ok('company.tax_id' = any(public.check_fiscal_readiness(tests.id('customer_a'))), 'the missing list names the field');
select tests.clear_authentication();
update public.companies set tax_id = '1234567/A/M/000', address = coalesce(address, 'Rue de test, Tunis'),
  legal_name = coalesce(legal_name, name), default_tax = coalesce(default_tax, 19) where id = tests.id('company_a');
select tests.authenticate_as('owner@a.fixture.artissant.test');

-- Early invoicing on a job with no fulfilment needs confirmation.
select is(tests.error_detail($$ select public.issue_invoice(tests.id('invoice_a'), false) $$),
          'early_invoicing_requires_confirmation', 'invoicing before completion must be confirmed');

select is(tests.events_written($$ select public.issue_invoice((select id from ids where k = 'inv'), false) $$), 1, 'issue writes one event');
select lives_ok($$ select public.issue_invoice((select id from ids where k = 'inv'), false) $$, 'the fulfilled job is invoiced');
select matches((select invoice_number from public.invoices where id = (select id from ids where k = 'inv')), '^FAC-\d{2}-\d+$',
               'issue assigns the FAC number');
select is((select count(*)::int || '/' || sum(amount)::text from public.invoice_advance_allocations where invoice_id = (select id from ids where k = 'inv')),
          '1/100.000', 'only the collected advance is allocated, once');
select is((select paid from public.invoices where id = (select id from ids where k = 'inv')), 100.000, 'the pending cheque is not deducted');
select is(tests.error_detail($$ select public.issue_invoice((select id from ids where k = 'inv'), false) $$), 'invalid_state', 'a second issue is rejected');
select is(tests.error_detail($$ select public.cancel_invoice((select id from ids where k = 'inv'), 'oops') $$),
          'issued_document_immutable', 'an issued invoice cannot be cancelled');
select is(tests.error_detail($$ select public.create_amendment((select id from ids where k = 'root')) $$),
          'final_invoice_issued', 'no amendment after the final invoice');

-- ---------------------------------------------------------------- Customer type confirmation (T039)
select is(tests.error_detail($$ select public.confirm_customer_type(tests.id('customer_a'), 'societe') $$), 'invalid_state', 'unknown customer type refused');
select is(tests.attempt($$ select public.confirm_customer_type(tests.id('customer_b'), 'particulier') $$), 'not_found', 'another company''s customer is not found');
select is((public.confirm_customer_type(tests.id('customer_a'), 'entreprise')).customer_type, 'entreprise', 'the type is confirmed');

select * from finish();
