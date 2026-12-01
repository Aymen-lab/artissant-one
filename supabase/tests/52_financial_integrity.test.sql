-- Database hardening B: financial integrity enforced by the database itself.
-- Tenant-consistent relationships, no cascading loss of history, issued invoices frozen, retried requests
-- idempotent, internal lock helpers unreachable.
select plan(25);

create temp table ids (k text primary key, id uuid);
grant all on ids to authenticated;

-- ---------------------------------------------------------------- Tenant-consistent relationships
select is(tests.attempt($$ insert into public.invoice_advance_allocations (company_id, invoice_id, payment_id, amount)
                          values (tests.id('company_a'), tests.id('invoice_b'), tests.id('payment_a'), 1) $$),
          'error:23503', 'an allocation of company A cannot reference an invoice of company B');
select is(tests.attempt($$ update public.quotes set customer_id = tests.id('customer_b') where id = tests.id('quote_a_draft') $$),
          'error:23503', 'a quote of company A cannot be moved to a customer of company B');
select is(tests.attempt($$ insert into public.follow_ups (company_id, customer_id, quote_id, status, priority, channel)
                          values (tests.id('company_a'), tests.id('customer_a'), tests.id('quote_b_accepted'),
                                  'new', 'medium', 'whatsapp') $$),
          'error:23503', 'a follow-up cannot point at another company''s quote');
select is((select count(*)::int from pg_constraint where connamespace = 'public'::regnamespace and not convalidated), 0,
          'every constraint is validated');
select is((select count(*)::int from pg_constraint c
           where c.connamespace = 'public'::regnamespace and c.contype = 'f' and c.confrelid <> 'public.companies'::regclass
             and c.confrelid::regclass::text in ('customers', 'quotes', 'quote_revisions', 'invoices', 'payments', 'delivery_notes')
             and c.conrelid::regclass::text <> 'quote_lines' and c.conrelid::regclass::text <> 'invoice_lines'
             and c.conrelid::regclass::text <> 'delivery_note_lines' and array_length(c.conkey, 1) = 1), 0,
          'business relationships between tenant tables are composite (id, company_id) keys');

-- ---------------------------------------------------------------- No cascading loss of history
select is(tests.error_detail($$ delete from public.invoices where id = tests.id('invoice_a') $$), 'issued_document_immutable',
          'an invoice is never deleted');
select is(tests.error_detail($$ delete from public.quotes where id = tests.id('quote_a_draft') $$), 'issued_document_immutable',
          'a quote is never deleted (archive instead)');
select isnt(tests.error_detail($$ delete from public.companies where id = tests.id('company_a') $$), 'ok',
            'a company with documents cannot be deleted');
select is(tests.error_detail($$ update public.document_events set event_type = 'x'
                               where id = (select id from public.document_events limit 1) $$), 'invalid_state',
          'the event journal is append-only');
select is((select confdeltype::text || '/' || array_length(conkey, 1) from pg_constraint where conname = 'payments_invoice_id_fkey'), 'r/2',
          'payments no longer cascade from invoices, through the composite tenant key');
select ok((select count(*) from pg_constraint where connamespace = 'public'::regnamespace and conname in
            ('invoices_quote_id_fkey', 'quote_revisions_quote_id_fkey')) = 2,
          'the foreign-key names used by Data API embeds are unchanged');

-- ---------------------------------------------------------------- Issued invoices are frozen
update public.companies set tax_id = '1234567/A/M/000', legal_name = coalesce(legal_name, name),
  address = coalesce(address, 'Rue de test, Sfax'), default_tax = coalesce(default_tax, 19)
where id = tests.id('company_a');
select tests.authenticate_as('owner@a.fixture.artissant.test');
select lives_ok($$ select public.issue_invoice(tests.id('invoice_a_unpaid'), true) $$, 'the draft is issued');
select tests.clear_authentication();
select is(tests.error_detail($$ update public.invoices set total = total + 1 where id = tests.id('invoice_a_unpaid') $$),
          'issued_document_immutable', 'the total of an issued invoice cannot change, even for the owner role');
select is(tests.error_detail($$ update public.invoices set customer_snapshot = '{}'::jsonb where id = tests.id('invoice_a_unpaid') $$),
          'issued_document_immutable', 'the customer snapshot of an issued invoice cannot change');
select is(tests.error_detail($$ update public.invoice_lines set unit_price = unit_price + 1 where invoice_id = tests.id('invoice_a_unpaid') $$),
          'issued_document_immutable', 'the lines of an issued invoice cannot change');
select is(tests.error_detail($$ delete from public.invoice_lines where invoice_id = tests.id('invoice_a_unpaid') $$),
          'issued_document_immutable', 'the lines of an issued invoice cannot be deleted');
select is(tests.attempt($$ update public.invoices set balance = balance + 1 where id = tests.id('invoice_a_unpaid') $$),
          'error:23514', 'balance always equals total - paid');

-- ---------------------------------------------------------------- Retried requests are idempotent
select tests.authenticate_as('owner@a.fixture.artissant.test');
insert into ids select 'p1', (public.create_payment(tests.id('invoice_a_unpaid'), 10, current_date, 'cash', null,
                                                    null, null, null, '00000000-0000-4000-8000-00000000c001')).id;
insert into ids select 'p2', (public.create_payment(tests.id('invoice_a_unpaid'), 10, current_date, 'cash', null,
                                                    null, null, null, '00000000-0000-4000-8000-00000000c001')).id;
select is((select id from ids where k = 'p2'), (select id from ids where k = 'p1'), 'a replayed payment returns the first one');
select is((select count(*)::int from public.payments where client_request_id = '00000000-0000-4000-8000-00000000c001'), 1,
          'a replayed payment is recorded once');
select is((select paid from public.invoices where id = tests.id('invoice_a_unpaid')), 10.000,
          'collected money on the issued invoice still updates paid');
select is(tests.error_detail($$ select public.create_payment(tests.id('invoice_a_unpaid'), 11, current_date, 'cash', null,
                                 null, null, null, '00000000-0000-4000-8000-00000000c001') $$),
          'idempotency_conflict', 'a replay with a different amount is refused');
insert into ids select 'd1', public.record_quote_deposit(tests.id('quote_a_accepted_open'), 20, current_date, 'cash', null,
                                                         null, null, null, '00000000-0000-4000-8000-00000000d001');
insert into ids select 'd2', public.record_quote_deposit(tests.id('quote_a_accepted_open'), 20, current_date, 'cash', null,
                                                         null, null, null, '00000000-0000-4000-8000-00000000d001');
select is((select id from ids where k = 'd2'), (select id from ids where k = 'd1'), 'a replayed advance returns the first one');
select tests.clear_authentication();
select tests.authenticate_as('owner@b.fixture.artissant.test');
select is(tests.error_detail($$ select public.create_payment(tests.id('invoice_b'), 10, current_date, 'cash', null,
                                 null, null, null, '00000000-0000-4000-8000-00000000c001') $$),
          'ok', 'request ids are scoped per company');
select tests.clear_authentication();

-- ---------------------------------------------------------------- Internal helpers stay internal
select ok(not has_function_privilege('authenticated', 'public.lock_company_payment(uuid)', 'execute')
          and not has_function_privilege('authenticated', 'public.replayed_payment(uuid, uuid, text, uuid, numeric)', 'execute')
          and not has_function_privilege('authenticated', 'public.insert_payment_instrument(uuid, uuid, uuid, uuid, text, numeric, date, text, text, text, text, date, uuid, uuid)', 'execute'),
          'payment internals are not executable by clients');
select is((select count(*)::int from pg_proc where pronamespace = 'public'::regnamespace
           and proname in ('create_payment', 'record_quote_deposit', 'insert_payment_instrument')), 3,
          'one overload each for the payment entry points');

select * from finish();
