-- I4 (D17, audit F-AV / F-WK): avenants handled from the original devis, one source of truth for the
-- realised work.
--   1. Avenant lines keep their agreed line through edits (source_line_id), so the review shows a
--      "Modifié" row instead of "Retrait" + "Ajout".
--   2. An avenant always belongs to the customer of its original devis.
--   3. Work status: "completed" only through record_fulfilment, "cancelled" only through cancel_job,
--      and nothing moves once the work is realised.
--   4. Delivery notes marked delivered that cover the whole current scope record the realisation
--      (kind delivery) when no pose is billed or planned.

-- ---------------------------------------------------------------------------------------------------------
-- 1. Line identity through edits.
create or replace function public.normalize_quote_lines(p_lines jsonb)
returns jsonb
language plpgsql
immutable
set search_path = public
as $$
declare
  v_line jsonb;
  v_position integer := 0;
  v_unit public.pricing_unit;
  v_has_mm boolean;
  v_w numeric;
  v_h numeric;
  v_l numeric;
  v_qty numeric;
  v_price numeric;
  v_result jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(coalesce(p_lines, '[]'::jsonb)) <> 'array' then
    raise exception 'Les lignes du devis sont invalides.' using errcode = 'P0001', detail = 'invalid_state';
  end if;

  for v_line in select value from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) loop
    v_unit := coalesce(nullif(v_line->>'unit', ''), 'piece')::public.pricing_unit;
    v_has_mm := coalesce(nullif(v_line->>'width_mm', ''), nullif(v_line->>'height_mm', ''),
                         nullif(v_line->>'length_mm', '')) is not null;
    if v_has_mm then
      v_w := nullif(v_line->>'width_mm', '')::numeric;
      v_h := nullif(v_line->>'height_mm', '')::numeric;
      v_l := nullif(v_line->>'length_mm', '')::numeric;
    else
      -- Current client: metres, and the ml length travels in `width`.
      v_w := nullif(v_line->>'width', '')::numeric * 1000;
      v_h := nullif(v_line->>'height', '')::numeric * 1000;
      v_l := case when v_unit = 'ml' then v_w end;
    end if;
    v_qty := coalesce(nullif(v_line->>'quantity', '')::numeric, 1);
    v_price := coalesce(nullif(v_line->>'unit_price', '')::numeric, 0);

    if coalesce(v_w, 0) < 0 or coalesce(v_h, 0) < 0 or coalesce(v_l, 0) < 0 then
      raise exception 'Ligne %: les dimensions ne peuvent pas être négatives.', v_position + 1
        using errcode = 'P0001', detail = 'invalid_dimensions';
    end if;
    if v_unit = 'm2' and not (coalesce(v_w, 0) > 0 and coalesce(v_h, 0) > 0) then
      raise exception 'Ligne %: une ligne au m² exige une largeur et une hauteur en mm.', v_position + 1
        using errcode = 'P0001', detail = 'invalid_dimensions';
    end if;
    if v_unit = 'ml' and not coalesce(v_l, 0) > 0 then
      raise exception 'Ligne %: une ligne au mètre linéaire exige une longueur en mm.', v_position + 1
        using errcode = 'P0001', detail = 'invalid_dimensions';
    end if;
    if v_qty <= 0 then
      raise exception 'Ligne %: la quantité doit être supérieure à zéro.', v_position + 1
        using errcode = 'P0001', detail = 'invalid_state';
    end if;
    if v_price < 0 then
      raise exception 'Ligne %: le prix unitaire ne peut pas être négatif.', v_position + 1
        using errcode = 'P0001', detail = 'invalid_state';
    end if;

    v_result := v_result || jsonb_build_array(jsonb_build_object(
      'product_id', nullif(v_line->>'product_id', ''),
      'source_line_id', nullif(v_line->>'source_line_id', ''),
      'category', v_line->>'category',
      'product_type', coalesce(nullif(v_line->>'product_type', ''), 'autre'),
      'description', v_line->>'description',
      'unit', v_unit,
      'width', case when v_has_mm
                 then trim_scale(coalesce(case when v_unit = 'ml' then v_l else v_w end, 0) / 1000)
                 else coalesce(nullif(v_line->>'width', '')::numeric, 0) end,
      'height', case when v_has_mm
                  then trim_scale(coalesce(case when v_unit = 'ml' then 0 else v_h end, 0) / 1000)
                  else coalesce(nullif(v_line->>'height', '')::numeric, 0) end,
      'width_mm', case when v_has_mm then v_w end,
      'height_mm', case when v_has_mm then v_h end,
      'length_mm', case when v_has_mm then v_l end,
      'dimension_source', case
                            when not v_has_mm then 'legacy_m'
                            when v_line->>'dimension_source' = 'migrated_from_m' then 'migrated_from_m'
                            else 'mm_entry'
                          end,
      'location_label', nullif(btrim(v_line->>'location_label'), ''),
      'quantity', v_qty,
      'unit_price', v_price,
      'total', public.calc_line_total(v_unit::text, v_w, v_h, v_l, v_qty, v_price),
      'position', v_position));
    v_position := v_position + 1;
  end loop;
  return v_result;
end;
$$;
revoke execute on function public.normalize_quote_lines(jsonb) from public, anon, authenticated;

create or replace function public.insert_normalized_quote_lines(p_quote_id uuid, p_lines jsonb)
returns void
language sql
set search_path = public
as $$
  insert into public.quote_lines (
    quote_id, product_id, category, product_type, description, unit, width, height,
    width_mm, height_mm, length_mm, dimension_source, location_label, quantity, unit_price, total, position,
    source_line_id
  )
  select p_quote_id, l.product_id, l.category, l.product_type, l.description, l.unit, l.width, l.height,
         l.width_mm, l.height_mm, l.length_mm, l.dimension_source, l.location_label, l.quantity, l.unit_price,
         l.total, l.position, l.source_line_id
  from jsonb_populate_recordset(null::public.quote_lines, p_lines) l
$$;
revoke execute on function public.insert_normalized_quote_lines(uuid, jsonb) from public, anon, authenticated;

-- A source line is a line of the same job (the original devis or an earlier avenant), used once per quote.
create or replace function public.validate_quote_line_source()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_quote public.quotes;
  v_source_quote public.quotes;
  v_root uuid;
begin
  if new.source_line_id is null then
    return new;
  end if;
  select * into v_quote from public.quotes where id = new.quote_id;
  select q.* into v_source_quote
  from public.quote_lines s join public.quotes q on q.id = s.quote_id
  where s.id = new.source_line_id;
  v_root := case when v_quote.quote_type = 'amendment' then v_quote.parent_quote_id else v_quote.id end;
  if v_quote.quote_type <> 'amendment' or v_source_quote.id is null
     or v_source_quote.company_id <> v_quote.company_id
     or v_source_quote.id = v_quote.id
     or coalesce(case when v_source_quote.quote_type = 'amendment' then v_source_quote.parent_quote_id
                      else v_source_quote.id end, '00000000-0000-0000-0000-000000000000'::uuid) <> v_root then
    raise exception 'Ligne d''origine invalide pour cet avenant.' using errcode = 'P0001', detail = 'invalid_source_line';
  end if;
  return new;
end;
$$;
revoke execute on function public.validate_quote_line_source() from public, anon, authenticated;

drop trigger if exists trg_validate_quote_line_source on public.quote_lines;
create trigger trg_validate_quote_line_source
  before insert or update of source_line_id on public.quote_lines
  for each row execute function public.validate_quote_line_source();

create unique index if not exists quote_lines_one_source_per_quote
  on public.quote_lines (quote_id, source_line_id) where source_line_id is not null;

-- ---------------------------------------------------------------------------------------------------------
-- 2. An avenant keeps the customer of its original devis.
create or replace function public.guard_amendment_customer()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.quote_type = 'amendment' and new.customer_id is distinct from
     (select r.customer_id from public.quotes r where r.id = new.parent_quote_id) then
    raise exception 'Un avenant reste au client du devis d''origine.' using errcode = 'P0001', detail = 'amendment_customer_locked';
  end if;
  return new;
end;
$$;
revoke execute on function public.guard_amendment_customer() from public, anon, authenticated;

drop trigger if exists trg_guard_amendment_customer on public.quotes;
create trigger trg_guard_amendment_customer
  before insert or update of customer_id on public.quotes
  for each row execute function public.guard_amendment_customer();

-- ---------------------------------------------------------------------------------------------------------
-- 3. Work status: progress steps only. Completion and cancellation have their own RPCs.
create or replace function public.set_quote_work_status(p_quote_id uuid, p_work_status text, p_planned_installation_date date default null::date)
returns public.quotes
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_company_id uuid;
  v_quote public.quotes;
  v_status text := coalesce(nullif(trim(coalesce(p_work_status, '')), ''), 'not_started');
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user' using errcode = '42501';
  end if;

  if v_status = 'completed' then
    raise exception 'Enregistrez la réalisation (livraison, pose ou retrait) pour terminer le travail.'
      using errcode = 'P0001', detail = 'use_record_fulfilment';
  end if;
  if v_status = 'cancelled' then
    raise exception 'Utilisez « Annuler le chantier » pour annuler ce travail.'
      using errcode = 'P0001', detail = 'use_cancel_job';
  end if;
  if v_status not in ('not_started', 'materials_purchase', 'in_production', 'ready', 'installation_scheduled') then
    raise exception 'Invalid quote work status: %', v_status using errcode = '22023';
  end if;

  select * into v_quote from public.quotes
  where id = p_quote_id and company_id = v_company_id
  for update;
  if not found then
    raise exception 'Quote not found' using errcode = 'P0002';
  end if;
  if v_quote.status <> 'accepted' then
    raise exception 'Quote must be accepted before updating work status' using errcode = '55000';
  end if;
  if v_quote.archived_at is not null then
    raise exception 'Cannot update work status on an archived quote' using errcode = '55000';
  end if;
  if exists (select 1 from public.quote_fulfilments f where f.root_quote_id = v_quote.id and f.voided_at is null) then
    raise exception 'Le travail est déjà réalisé.' using errcode = 'P0001', detail = 'already_fulfilled';
  end if;

  update public.quotes
  set work_status = v_status,
      planned_installation_date = p_planned_installation_date
  where id = p_quote_id
  returning * into v_quote;

  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_company_id, 'quote', p_quote_id, 'work_status_updated', auth.uid(),
          jsonb_build_object('work_status', v_status, 'planned_installation_date', p_planned_installation_date));
  return v_quote;
end;
$function$;
revoke execute on function public.set_quote_work_status(uuid, text, date) from public, anon;
grant execute on function public.set_quote_work_status(uuid, text, date) to authenticated;

-- ---------------------------------------------------------------------------------------------------------
-- 4. Delivered notes covering the whole current scope realise the work (no pose billed or planned).
create or replace function public.fulfil_on_full_delivery()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_quote public.quotes;
  v_root public.quotes;
  v_scope public.quotes;
  v_ordered numeric;
  v_delivered numeric;
  v_row public.quote_fulfilments;
  v_date date := least(current_date, coalesce(new.delivery_date, current_date));
begin
  if new.status <> 'delivered' or old.status = 'delivered' then
    return new;
  end if;

  select q.* into v_quote from public.quotes q
  where q.id = coalesce(new.quote_id, (select i.quote_id from public.invoices i where i.id = new.invoice_id));
  if v_quote.id is null then
    return new;
  end if;
  select * into v_root from public.quotes
  where id = case when v_quote.quote_type = 'amendment' then v_quote.parent_quote_id else v_quote.id end
  for update;

  if v_root.status <> 'accepted' or v_root.archived_at is not null or v_root.cancelled_at is not null
     or v_root.work_status = 'installation_scheduled'
     or exists (select 1 from public.quote_fulfilments f where f.root_quote_id = v_root.id and f.voided_at is null) then
    return new;
  end if;

  select * into v_scope from public.quotes where id = public.current_scope_quote_id(v_root.id);
  if coalesce(v_scope.installation, 0) > 0 then
    return new;
  end if;

  select coalesce(sum(l.quantity), 0) into v_ordered from public.quote_lines l where l.quote_id = v_scope.id;
  select coalesce(sum(dl.quantity), 0) into v_delivered
  from public.delivery_note_lines dl
  join public.delivery_notes d on d.id = dl.delivery_note_id
  where d.company_id = v_root.company_id
    and d.status = 'delivered'
    and (d.quote_id in (select a.id from public.quotes a where a.id = v_root.id or a.parent_quote_id = v_root.id)
         or d.invoice_id in (select i.id from public.invoices i where i.quote_id = v_root.id));
  if v_ordered <= 0 or v_delivered < v_ordered then
    return new;
  end if;

  insert into public.quote_fulfilments (company_id, root_quote_id, kind, business_date, notes, recorded_by)
  values (v_root.company_id, v_root.id, 'delivery', v_date, new.delivery_number, auth.uid())
  returning * into v_row;
  update public.quotes set work_status = 'completed' where id = v_root.id;
  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_root.company_id, 'quote', v_root.id, 'fulfilment_recorded', auth.uid(),
          jsonb_build_object('kind', 'delivery', 'business_date', v_date, 'fulfilment_id', v_row.id,
                             'delivery_note_id', new.id, 'source', 'delivery_note'));
  return new;
end;
$$;
revoke execute on function public.fulfil_on_full_delivery() from public, anon, authenticated;

drop trigger if exists trg_fulfil_on_full_delivery on public.delivery_notes;
create trigger trg_fulfil_on_full_delivery
  after update of status on public.delivery_notes
  for each row execute function public.fulfil_on_full_delivery();
