-- I4: avenant line identity through edits, avenant customer lock, one owner per work status
-- (record_fulfilment / cancel_job), no progress change after realisation, and delivered notes covering
-- the whole scope recording the realisation.
select plan(20);

create temp table ids (k text primary key, id uuid);
grant all on ids to authenticated;
create function pg_temp.v(p_k text) returns uuid language sql as $$ select id from ids where k = p_k $$;
-- Lines as the editor sends them back, source_line_id included.
create function pg_temp.lines_of(p_quote uuid) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'category', category, 'product_type', product_type, 'description', description,
    'width', width, 'height', height, 'width_mm', width_mm, 'height_mm', height_mm, 'length_mm', length_mm,
    'quantity', quantity, 'unit', unit, 'unit_price', unit_price, 'source_line_id', source_line_id)
    order by position), '[]'::jsonb)
  from public.quote_lines where quote_id = p_quote
$$;
-- An accepted job of two lines (qty 2 and 1), with or without a billed pose.
create function pg_temp.new_job(p_label text, p_pose numeric default 0) returns uuid language plpgsql as $$
declare v_id uuid;
begin
  v_id := (public.create_quote_with_lines(tests.id('company_a'), tests.id('customer_a'), p_label, null, null,
    0, 0, p_pose, 19, null, 'initial', null,
    '[{"unit":"piece","quantity":2,"unit_price":100,"description":"Porte"},
      {"unit":"piece","quantity":1,"unit_price":300,"description":"Fenêtre"}]'::jsonb)).id;
  perform public.offer_quote_revision(v_id, 'email', current_date);
  perform public.record_quote_acceptance((select current_revision_id from public.quotes where id = v_id),
    current_date, 'in_person', 'Client (test)');
  return v_id;
end $$;
create function pg_temp.save(p_quote uuid, p_lines jsonb, p_customer uuid default null) returns void
language sql as $$
  select null::void from (select public.update_quote_with_lines(q.id, coalesce(p_customer, q.customer_id),
    q.project_name, q.internal_notes, q.conditions, q.discount, q.transport, q.installation, q.tax_rate,
    p_lines, '{}'::jsonb) from public.quotes q where q.id = p_quote) s
$$;
-- A delivery note for the given quantities of the root lines (by position), marked delivered.
create function pg_temp.deliver(p_root uuid, p_qty numeric[]) returns uuid language plpgsql as $$
declare v_note uuid;
begin
  v_note := (public.create_delivery_note_from_quote(p_root,
    (select jsonb_agg(jsonb_build_object('source_quote_line_id', l.id, 'quantity', p_qty[l.position + 1]))
     from public.quote_lines l where l.quote_id = p_root and p_qty[l.position + 1] > 0), null, null));
  perform public.mark_delivery_note_delivered(v_note, 'Client');
  return v_note;
end $$;
grant execute on function pg_temp.v(text), pg_temp.lines_of(uuid), pg_temp.new_job(text, numeric),
  pg_temp.save(uuid, jsonb, uuid), pg_temp.deliver(uuid, numeric[]) to authenticated;

update public.companies set tax_id = '1234567/A/M/000', address = coalesce(address, 'Rue de test, Tunis'),
  legal_name = coalesce(legal_name, name), default_tax = coalesce(default_tax, 19) where id = tests.id('company_a');
select tests.authenticate_as('owner@a.fixture.artissant.test');

-- ---------------------------------------------------------------- 1. avenant line identity
insert into ids (k, id) select 'j', pg_temp.new_job('Avenant identité');
insert into ids (k, id) select 'am', (public.create_amendment(pg_temp.v('j'))).id;
select is((select count(*)::int from public.quote_lines where quote_id = pg_temp.v('am') and source_line_id is not null),
          2, 'create_amendment links every copied line to its agreed line');

-- The editor changes the quantity of line 1 and adds a line: the edited line keeps its source.
select pg_temp.save(pg_temp.v('am'),
  jsonb_set(pg_temp.lines_of(pg_temp.v('am')), '{0,quantity}', '3')
  || '[{"unit":"piece","quantity":1,"unit_price":50,"description":"Seuil"}]'::jsonb);
select is((select count(*)::int from public.quote_lines where quote_id = pg_temp.v('am') and source_line_id is not null),
          2, 'an edited avenant keeps the link of its unchanged and changed lines');
select is((select source_line_id from public.quote_lines where quote_id = pg_temp.v('am') and position = 0),
          (select id from public.quote_lines where quote_id = pg_temp.v('j') and position = 0),
          'the changed line still points at its agreed line ("Modifié", not "Retrait" + "Ajout")');
select is((select source_line_id from public.quote_lines where quote_id = pg_temp.v('am') and position = 2),
          null, 'a line added in the editor has no source');
select is((select quantity from public.quote_lines where quote_id = pg_temp.v('am') and position = 0),
          3::numeric, 'the edit itself is saved');

-- Integrity: foreign source, duplicate source, source on a non-avenant.
insert into ids (k, id) select 'other', pg_temp.new_job('Autre chantier');
select is(tests.error_detail(format($$ select pg_temp.save(%L, jsonb_set(pg_temp.lines_of(%L), '{0,source_line_id}', to_jsonb(%L::text))) $$,
            pg_temp.v('am'), pg_temp.v('am'), (select id from public.quote_lines where quote_id = pg_temp.v('other') limit 1))),
          'invalid_source_line', 'a line of another job cannot be a source');
select matches(tests.error_detail(format($$ select pg_temp.save(%L, jsonb_set(pg_temp.lines_of(%L), '{1,source_line_id}', pg_temp.lines_of(%L)->0->'source_line_id')) $$,
            pg_temp.v('am'), pg_temp.v('am'), pg_temp.v('am'))),
          'already exists', 'two lines of one avenant cannot share a source');
insert into ids (k, id) select 'draft', (public.create_quote_with_lines(tests.id('company_a'), tests.id('customer_a'),
  'Brouillon', null, null, 0, 0, 0, 19, null, 'initial', null, '[{"unit":"piece","quantity":1,"unit_price":10}]'::jsonb)).id;
select is(tests.error_detail(format($$ select pg_temp.save(%L, jsonb_set(pg_temp.lines_of(%L), '{0,source_line_id}', to_jsonb(%L::text))) $$,
            pg_temp.v('draft'), pg_temp.v('draft'), (select id from public.quote_lines where quote_id = pg_temp.v('j') limit 1))),
          'invalid_source_line', 'only an avenant line has a source');

-- ---------------------------------------------------------------- 2. avenant customer lock
select is(tests.error_detail(format($$ select pg_temp.save(%L, pg_temp.lines_of(%L), %L) $$,
            pg_temp.v('am'), pg_temp.v('am'), tests.id('customer_a_unused'))),
          'amendment_customer_locked', 'an avenant keeps the customer of its original devis');

-- ---------------------------------------------------------------- 3. work status owners
insert into ids (k, id) select 'w', pg_temp.new_job('Suivi');
select is(tests.error_detail($$ select public.set_quote_work_status(pg_temp.v('w'), 'completed', null) $$),
          'use_record_fulfilment', '"completed" is only set by record_fulfilment');
select is(tests.error_detail($$ select public.set_quote_work_status(pg_temp.v('w'), 'cancelled', null) $$),
          'use_cancel_job', '"cancelled" is only set by cancel_job');
select is(tests.error_detail($$ select public.set_quote_work_status(pg_temp.v('w'), 'in_production', null) $$),
          'ok', 'progress steps still work (D17.2: no advance gate)');
select public.record_fulfilment(pg_temp.v('w'), 'installation', current_date);
select is((select work_status from public.quotes where id = pg_temp.v('w')), 'completed',
          'record_fulfilment completes the work');
select is(tests.error_detail($$ select public.set_quote_work_status(pg_temp.v('w'), 'ready', null) $$),
          'already_fulfilled', 'a realised job cannot move back to an earlier step');

-- ---------------------------------------------------------------- 4. delivered notes realise the work
insert into ids (k, id) select 'd', pg_temp.new_job('Livraison');
insert into ids (k, id) select 'n1', pg_temp.deliver(pg_temp.v('d'), array[1, 1]);
select is((select count(*)::int from public.quote_fulfilments where root_quote_id = pg_temp.v('d')), 0,
          'a partial delivery does not realise the work');
insert into ids (k, id) select 'n2', pg_temp.deliver(pg_temp.v('d'), array[1, 0]);
select is((select kind from public.quote_fulfilments where root_quote_id = pg_temp.v('d') and voided_at is null),
          'delivery', 'the delivery note completing the scope records a delivery realisation');
select is((select work_status from public.quotes where id = pg_temp.v('d')), 'completed',
          'and the work status follows');
select is((select count(*)::int from public.document_events where document_id = pg_temp.v('d')
           and event_type = 'fulfilment_recorded' and metadata->>'delivery_note_id' = pg_temp.v('n2')::text), 1,
          'the realisation is traced to the delivery note');

-- A billed pose is realised by the pose, not by the delivery.
insert into ids (k, id) select 'p', pg_temp.new_job('Livraison + pose', 150);
select pg_temp.deliver(pg_temp.v('p'), array[2, 1]);
select is((select count(*)::int from public.quote_fulfilments where root_quote_id = pg_temp.v('p')), 0,
          'with a billed pose, a full delivery leaves the realisation to the pose');

-- Delivering after an explicit realisation adds nothing.
select pg_temp.deliver(pg_temp.v('w'), array[2, 1]);
select is((select count(*)::int from public.quote_fulfilments where root_quote_id = pg_temp.v('w')), 1,
          'a delivery after the realisation records no second one');

select tests.clear_authentication();
select * from finish();
rollback;
