-- T011 (SC-009): a company A user can neither read nor change any company B row. Foreign ids are
-- reported as not found, so they cannot be told apart from missing rows.
select plan(37);

select tests.authenticate_as('owner@a.fixture.artissant.test');
select is((select count(*)::int from public.quotes where company_id = tests.id('company_b')), 0, 'owner@a reads no company B quotes');
select is((select count(*)::int from public.invoices where company_id = tests.id('company_b')), 0, 'owner@a reads no company B invoices');
select is((select count(*)::int from public.invoice_lines where company_id = tests.id('company_b')), 0, 'owner@a reads no company B invoice_lines');
select is((select count(*)::int from public.payments where company_id = tests.id('company_b')), 0, 'owner@a reads no company B payments');
select is((select count(*)::int from public.customers where company_id = tests.id('company_b')), 0, 'owner@a reads no company B customers');
select is((select count(*)::int from public.delivery_notes where company_id = tests.id('company_b')), 0, 'owner@a reads no company B delivery_notes');
select is((select count(*)::int from public.follow_ups where company_id = tests.id('company_b')), 0, 'owner@a reads no company B follow_ups');
select is((select count(*)::int from public.document_events where company_id = tests.id('company_b')), 0, 'owner@a reads no company B document_events');
select is((select count(*)::int from public.products where company_id = tests.id('company_b')), 0, 'owner@a reads no company B products');
select tests.clear_authentication();
select tests.authenticate_as('sales@a.fixture.artissant.test');
select is((select count(*)::int from public.quotes where company_id = tests.id('company_b')), 0, 'sales@a reads no company B quotes');
select is((select count(*)::int from public.invoices where company_id = tests.id('company_b')), 0, 'sales@a reads no company B invoices');
select is((select count(*)::int from public.invoice_lines where company_id = tests.id('company_b')), 0, 'sales@a reads no company B invoice_lines');
select is((select count(*)::int from public.payments where company_id = tests.id('company_b')), 0, 'sales@a reads no company B payments');
select is((select count(*)::int from public.customers where company_id = tests.id('company_b')), 0, 'sales@a reads no company B customers');
select is((select count(*)::int from public.delivery_notes where company_id = tests.id('company_b')), 0, 'sales@a reads no company B delivery_notes');
select is((select count(*)::int from public.follow_ups where company_id = tests.id('company_b')), 0, 'sales@a reads no company B follow_ups');
select is((select count(*)::int from public.document_events where company_id = tests.id('company_b')), 0, 'sales@a reads no company B document_events');
select is((select count(*)::int from public.products where company_id = tests.id('company_b')), 0, 'sales@a reads no company B products');
select tests.clear_authentication();
select tests.authenticate_as('owner@a.fixture.artissant.test');
select is((select count(*)::int from public.quote_lines ql where ql.quote_id = tests.id('quote_b_accepted')), 0, 'quote lines of a B quote are not readable');
select is((select count(*)::int from public.companies where id = tests.id('company_b')), 0, 'company B is not readable');
select is(tests.attempt($sql$select public.update_quote_with_lines(tests.id('quote_b_accepted'), tests.id('customer_a'), 'X', null, null, 0, 0, 0, 19, '[{"description":"T","unit":"piece","quantity":1,"unit_price":10}]'::jsonb)$sql$), 'not_found', 'update_quote_with_lines on a B quote: not found');
select is(tests.attempt($sql$select public.set_quote_status(tests.id('quote_b_accepted'), 'rejected', null)$sql$), 'not_found', 'set_quote_status on a B quote: not found');
select is(tests.attempt($sql$select public.archive_quote(tests.id('quote_b_accepted'), 'x')$sql$), 'not_found', 'archive_quote on a B quote: not found');
select is(tests.attempt($sql$select public.create_invoice_from_quote(tests.id('quote_b_accepted'), current_date)$sql$), 'not_found', 'create_invoice_from_quote on a B quote: not found');
select is(tests.attempt($sql$select public.record_quote_deposit(tests.id('quote_b_accepted'), 1, current_date, 'x', null)$sql$), 'not_found', 'record_quote_deposit on a B quote: not found');
select is(tests.attempt($sql$select public.set_quote_work_status(tests.id('quote_b_accepted'), 'ready', null)$sql$), 'not_found', 'set_quote_work_status on a B quote: not found');
select is(tests.attempt($sql$select * from public.get_quote_delivery_candidates(tests.id('quote_b_accepted'))$sql$), 'not_found', 'get_quote_delivery_candidates on a B quote: not found');
select is(tests.attempt($sql$select public.create_payment(tests.id('invoice_b'), 1, current_date, 'x', null)$sql$), 'not_found', 'create_payment on a B invoice: not found');
select is(tests.attempt($sql$select public.cancel_invoice(tests.id('invoice_b'), 'x')$sql$), 'not_found', 'cancel_invoice on a B invoice: not found');
select is(tests.attempt($sql$select * from public.get_invoice_delivery_candidates(tests.id('invoice_b'))$sql$), 'not_found', 'get_invoice_delivery_candidates on a B invoice: not found');
select is(tests.attempt($sql$select public.update_customer(tests.id('customer_b'), '{"name":"X"}'::jsonb)$sql$), 'not_found', 'update_customer on a B customer: not found');
select is(tests.attempt($sql$select public.archive_customer(tests.id('customer_b'), 'x')$sql$), 'not_found', 'archive_customer on a B customer: not found');
select is(tests.attempt($sql$select public.create_quote_with_lines(tests.id('company_a'), tests.id('customer_b'), 'X', null, null, 0, 0, 0, 19, null, 'initial', null, '[{"description":"T","unit":"piece","quantity":1,"unit_price":10}]'::jsonb)$sql$), 'not_found', 'create_quote_with_lines for a B customer: not found');
select is(tests.attempt($sql$select public.create_quote_with_lines(tests.id('company_b'), tests.id('customer_b'), 'X', null, null, 0, 0, 0, 19, null, 'initial', null, '[{"description":"T","unit":"piece","quantity":1,"unit_price":10}]'::jsonb)$sql$), 'not_found', 'create_quote_with_lines into company B: not found');
select is(tests.attempt($sql$select public.create_follow_up(tests.id('company_a'), tests.id('customer_b'), 'new', 'medium', 'whatsapp', 'x', null, null, null, null, null, 'fr', 'friendly')$sql$), 'not_found', 'create_follow_up for a B customer: not found');
select is(tests.attempt($sql$select public.set_member_role(tests.id('sales_b'), 'admin')$sql$), 'not_found', 'set_member_role on a B member: not found');
select is(tests.attempt($sql$select public.remove_member(tests.id('sales_b'))$sql$), 'not_found', 'remove_member on a B member: not found');
select tests.clear_authentication();

select * from finish();
