-- Phase 3 (US3), T055: immutable offered revisions (FR-026–FR-028, research R-04, data-model §3).
--   * quote_revisions: one row per communicated offer, with a frozen snapshot of the customer-visible
--     content only (issuer, customer, chantier, lines in mm, totals, VAT, advance request, validity, notes for
--     the customer and conditions). Internal notes are never part of it (FR-012, D06.3).
--   * offer_quote_revision: called only by the explicit "Avez-vous envoyé ?" confirmation (FR-027); opening
--     WhatsApp or printing never calls it. It supersedes the prior offered revision and sets the live row to sent.
--   * start_quote_revision: sent/rejected -> draft n+1; offered/rejected revisions stay untouched (FR-028).
--   * record_quote_rejection; set_quote_status no longer changes the commercial status (use the actions above).
--   * F-05 (D11.5): follow_up rows map to sent with an event; follow_up can no longer be stored.
--   * Existing sent/accepted/rejected quotes get a backfilled R1 (backfilled = true): its snapshot is taken now
--     from current data and must never be presented as what was communicated at the time.
-- Rollback note: drop the RPCs, quotes.current_revision_id and quote_revisions; restore set_quote_status,
-- validate_quote_status_transition and enforce_quote_transitions from 20261201091000 / 20260629143000.
-- follow_up rows are not restored (the mapping event records the former status).

-- 1. Table.
create table if not exists public.quote_revisions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  quote_id uuid not null references public.quotes(id) on delete restrict,
  root_quote_id uuid not null references public.quotes(id) on delete restrict,
  kind text not null default 'base' check (kind in ('base', 'amendment')),
  revision_no integer not null check (revision_no > 0),
  status text not null check (status in ('offered', 'accepted', 'rejected', 'superseded', 'withdrawn')),
  snapshot jsonb not null,
  totals_ttc numeric(14,3) not null,
  valid_until date,
  delta_ttc numeric(14,3),
  diff jsonb,
  communicated_method text check (communicated_method in ('whatsapp', 'email', 'in_person', 'printed', 'phone', 'other')),
  communicated_on date,
  rounding_contract_version text,
  backfilled boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  recorded_at timestamptz not null default now(),
  status_changed_at timestamptz,
  status_changed_by uuid references auth.users(id) on delete set null,
  status_reason text,
  unique (quote_id, revision_no),
  constraint quote_revisions_communication_check
    check (backfilled or (communicated_method is not null and communicated_on is not null))
);

create unique index if not exists quote_revisions_one_offered_per_quote
  on public.quote_revisions (quote_id) where status = 'offered';
create index if not exists quote_revisions_company_quote_idx on public.quote_revisions (company_id, quote_id);
create index if not exists quote_revisions_root_idx on public.quote_revisions (root_quote_id);

alter table public.quote_revisions enable row level security;
drop policy if exists "company read quote_revisions" on public.quote_revisions;
create policy "company read quote_revisions" on public.quote_revisions
  for select to authenticated using (company_id = public.current_company_id());
revoke all on public.quote_revisions from anon, authenticated;
grant select on public.quote_revisions to authenticated;
grant all on public.quote_revisions to service_role;

alter table public.quotes
  add column if not exists current_revision_id uuid references public.quote_revisions(id);

-- 2. Immutability: only the status may move forward from offered, with its audit columns.
create or replace function public.prevent_quote_revision_change()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Une révision de devis ne peut pas être supprimée.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if (to_jsonb(new) - array['status', 'status_changed_at', 'status_changed_by', 'status_reason'])
     is distinct from (to_jsonb(old) - array['status', 'status_changed_at', 'status_changed_by', 'status_reason']) then
    raise exception 'Une révision offerte est figée : son contenu ne peut pas être modifié.'
      using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if new.status is distinct from old.status
     and not (old.status = 'offered' and new.status in ('accepted', 'rejected', 'superseded', 'withdrawn')) then
    raise exception 'Changement de statut de révision impossible (% vers %).', old.status, new.status
      using errcode = 'P0001', detail = 'invalid_state';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_quote_revision_change on public.quote_revisions;
create trigger trg_prevent_quote_revision_change
  before update or delete on public.quote_revisions
  for each row execute function public.prevent_quote_revision_change();

-- 3. Snapshot of the customer-visible content. `terms` is what acceptance compares (D06.3: any change of
-- scope, dimensions, prices, discounts, accessories, VAT, advance request, chantier or terms needs a new offer).
create or replace function public.quote_revision_snapshot(p_quote_id uuid)
returns jsonb
language sql
stable
set search_path = public
as $$
  select jsonb_build_object(
    'schema_version', 1,
    'quote_id', q.id,
    'quote_number', q.quote_number,
    'quote_type', q.quote_type,
    'rounding_contract_version', q.rounding_contract_version,
    'issuer', jsonb_build_object(
      'company_id', co.id, 'name', co.name, 'legal_name', co.legal_name, 'tax_id', co.tax_id,
      'address', co.address, 'phone', co.phone, 'email', co.email, 'logo_url', co.logo_url,
      'currency', co.currency, 'vat_status', co.vat_status),
    'customer', jsonb_build_object(
      'customer_id', c.id, 'customer_type', c.customer_type, 'name', c.name, 'legal_name', c.legal_name,
      'tax_id', c.tax_id, 'phone', c.phone, 'whatsapp', c.whatsapp, 'email', c.email, 'address', c.address,
      'billing_address', c.billing_address, 'contact_person', c.contact_person),
    'terms', jsonb_build_object(
      'customer_id', q.customer_id,
      'chantier', jsonb_build_object(
        'project_label', q.project_label, 'installation_address', q.installation_address,
        'site_contact_name', q.site_contact_name, 'site_contact_phone', q.site_contact_phone),
      'lines', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'position', l.position, 'description', l.description, 'product_type', l.product_type,
                 'category', l.category, 'location_label', l.location_label, 'unit', l.unit,
                 'width_mm', l.width_mm, 'height_mm', l.height_mm, 'length_mm', l.length_mm,
                 'width', l.width, 'height', l.height, 'dimension_source', l.dimension_source,
                 'quantity', l.quantity, 'unit_price', l.unit_price, 'total', l.total)
               order by l.position)
        from public.quote_lines l where l.quote_id = q.id), '[]'::jsonb),
      'totals', jsonb_build_object(
        'subtotal', q.subtotal, 'discount', q.discount, 'transport', q.transport,
        'installation', q.installation, 'tax_rate', q.tax_rate, 'tax_base', q.tax_base,
        'tax_amount', q.tax_amount, 'total', q.total),
      'advance_request', jsonb_build_object(
        'mode', q.advance_request_mode, 'value', q.advance_request_value, 'amount', q.advance_request_amount),
      'customer_notes', q.customer_notes,
      'conditions', q.conditions,
      'valid_until', q.valid_until))
  from public.quotes q
  join public.companies co on co.id = q.company_id
  join public.customers c on c.id = q.customer_id
  where q.id = p_quote_id
$$;

revoke execute on function public.quote_revision_snapshot(uuid) from public, anon, authenticated;

-- 4. Commercial status machine: offer (draft -> sent), answer (sent -> accepted | rejected), revise
-- (sent | rejected -> draft). follow_up is retired (F-05).
create or replace function public.validate_quote_status_transition(p_old_status public.quote_status, p_new_status public.quote_status)
returns boolean
language plpgsql
immutable
as $$
begin
  if p_old_status = p_new_status then
    return true;
  elsif p_old_status = 'draft' then
    return p_new_status = 'sent';
  elsif p_old_status = 'sent' then
    return p_new_status in ('accepted', 'rejected', 'draft');
  elsif p_old_status = 'rejected' then
    return p_new_status = 'draft';
  else
    return false;
  end if;
end;
$$;

create or replace function public.enforce_quote_transitions()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.status <> old.status then
    if old.status = 'accepted' then
      raise exception 'Un devis accepté ne change plus de statut.' using errcode = 'P0001', detail = 'invalid_state';
    end if;
    if not public.validate_quote_status_transition(old.status, new.status) then
      raise exception 'Passage du statut % au statut % impossible.', old.status, new.status
        using errcode = 'P0001', detail = 'invalid_state';
    end if;
    if new.status = 'sent' and new.current_revision_id is null then
      raise exception 'Un devis envoyé doit avoir une révision offerte.' using errcode = 'P0001', detail = 'invalid_state';
    end if;
  end if;
  return new;
end;
$$;

-- 5. F-05 and backfill. Status triggers are bypassed for this one-off data move only.
alter table public.quotes disable trigger trg_enforce_quote_transitions;
alter table public.quotes disable trigger trg_quotes_updated;

with mapped as (
  update public.quotes set status = 'sent' where status = 'follow_up'
  returning id, company_id
)
insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
select company_id, 'quote', id, 'status_changed', null,
       jsonb_build_object('from_status', 'follow_up', 'status', 'sent', 'reason', 'F-05: follow_up retired')
from mapped;

with source as (
  select q.id, q.company_id, q.status, q.quote_type, q.parent_quote_id, q.total, q.valid_until,
         q.rounding_contract_version,
         (select min(e.created_at)::date from public.document_events e
          where e.document_type = 'quote' and e.document_id = q.id and e.event_type = 'quote_sent') as sent_on
  from public.quotes q
  where q.status in ('sent', 'accepted', 'rejected') and q.current_revision_id is null
),
inserted as (
  insert into public.quote_revisions (
    company_id, quote_id, root_quote_id, kind, revision_no, status, snapshot, totals_ttc, valid_until,
    communicated_method, communicated_on, rounding_contract_version, backfilled
  )
  select s.company_id, s.id,
         case when s.quote_type = 'amendment' and s.parent_quote_id is not null then s.parent_quote_id else s.id end,
         case when s.quote_type = 'amendment' then 'amendment' else 'base' end,
         1,
         case s.status when 'sent' then 'offered' when 'accepted' then 'accepted' else 'rejected' end,
         public.quote_revision_snapshot(s.id)
           || jsonb_build_object('backfilled', true, 'snapshot_taken_at', now()),
         s.total, s.valid_until, null, s.sent_on, s.rounding_contract_version, true
  from source s
  returning id, quote_id
)
update public.quotes q set current_revision_id = i.id
from inserted i where i.quote_id = q.id;

alter table public.quotes enable trigger trg_quotes_updated;
alter table public.quotes enable trigger trg_enforce_quote_transitions;

alter table public.quotes
  drop constraint if exists quotes_status_follow_up_retired,
  add constraint quotes_status_follow_up_retired check (status <> 'follow_up');

-- 6. RPCs.
create or replace function public.offer_quote_revision(p_quote_id uuid, p_method text, p_communicated_on date)
returns public.quote_revisions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_quote public.quotes;
  v_revision public.quote_revisions;
  v_previous_id uuid;
  v_revision_no integer;
begin
  perform public.assert_company_role(variadic array['owner','admin','sales']::public.app_role[]);

  select * into v_quote from public.quotes
  where id = p_quote_id and company_id = public.current_company_id()
  for update;
  if not found then
    raise exception 'Devis introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;

  if v_quote.status <> 'draft' or v_quote.archived_at is not null
     or exists (select 1 from public.invoices where quote_id = p_quote_id and cancelled_at is null) then
    raise exception 'Seul un devis en brouillon peut être envoyé au client.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if p_method is null or p_method not in ('whatsapp', 'email', 'in_person', 'printed', 'phone', 'other') then
    raise exception 'Indiquez comment le devis a été communiqué (WhatsApp, e-mail, en main propre, imprimé, téléphone ou autre).'
      using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if p_communicated_on is null then
    raise exception 'Indiquez la date à laquelle le devis a été communiqué.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if p_communicated_on > current_date then
    raise exception 'La date de communication ne peut pas être dans le futur.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if coalesce(v_quote.total, 0) <= 0 or not exists (select 1 from public.quote_lines where quote_id = p_quote_id) then
    raise exception 'Le devis doit comporter au moins une ligne et un total supérieur à zéro.'
      using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if v_quote.valid_until is null then
    raise exception 'Renseignez la date de validité du devis avant de l''envoyer.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if v_quote.valid_until < p_communicated_on then
    raise exception 'La date de validité (%) est antérieure à la date d''envoi.', to_char(v_quote.valid_until, 'DD/MM/YYYY')
      using errcode = 'P0001', detail = 'invalid_state';
  end if;

  update public.quote_revisions
  set status = 'superseded', status_changed_at = now(), status_changed_by = auth.uid()
  where quote_id = p_quote_id and status = 'offered'
  returning id into v_previous_id;

  select coalesce(max(revision_no), 0) + 1 into v_revision_no from public.quote_revisions where quote_id = p_quote_id;

  insert into public.quote_revisions (
    company_id, quote_id, root_quote_id, kind, revision_no, status, snapshot, totals_ttc, valid_until,
    communicated_method, communicated_on, rounding_contract_version, created_by
  )
  values (
    v_quote.company_id, v_quote.id,
    case when v_quote.quote_type = 'amendment' and v_quote.parent_quote_id is not null
         then v_quote.parent_quote_id else v_quote.id end,
    case when v_quote.quote_type = 'amendment' then 'amendment' else 'base' end,
    v_revision_no, 'offered', public.quote_revision_snapshot(v_quote.id), v_quote.total, v_quote.valid_until,
    p_method, p_communicated_on, v_quote.rounding_contract_version, auth.uid()
  )
  returning * into v_revision;

  update public.quotes set status = 'sent', current_revision_id = v_revision.id where id = p_quote_id;

  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_quote.company_id, 'quote', v_quote.id, 'quote_sent', auth.uid(),
          jsonb_strip_nulls(jsonb_build_object(
            'from_status', 'draft', 'status', 'sent', 'revision_id', v_revision.id, 'revision_no', v_revision_no,
            'method', p_method, 'communicated_on', p_communicated_on, 'total', v_quote.total,
            'superseded_revision_id', v_previous_id)));
  return v_revision;
end;
$$;

create or replace function public.start_quote_revision(p_quote_id uuid)
returns public.quotes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_quote public.quotes;
  v_from public.quote_status;
  v_next integer;
begin
  perform public.assert_company_role(variadic array['owner','admin','sales']::public.app_role[]);

  select * into v_quote from public.quotes
  where id = p_quote_id and company_id = public.current_company_id()
  for update;
  if not found then
    raise exception 'Devis introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  if v_quote.status not in ('sent', 'rejected') or v_quote.archived_at is not null
     or exists (select 1 from public.invoices where quote_id = p_quote_id and cancelled_at is null) then
    raise exception 'Une nouvelle révision ne peut être ouverte que sur un devis envoyé ou refusé.'
      using errcode = 'P0001', detail = 'invalid_state';
  end if;

  v_from := v_quote.status;
  select coalesce(max(revision_no), 0) + 1 into v_next from public.quote_revisions where quote_id = p_quote_id;
  update public.quotes set status = 'draft' where id = p_quote_id returning * into v_quote;

  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_quote.company_id, 'quote', v_quote.id, 'revision_started', auth.uid(),
          jsonb_build_object('from_status', v_from, 'status', 'draft', 'next_revision_no', v_next,
                             'offered_revision_id', v_quote.current_revision_id));
  return v_quote;
end;
$$;

create or replace function public.record_quote_rejection(p_revision_id uuid, p_reason text default null)
returns public.quote_revisions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_revision public.quote_revisions;
  v_quote public.quotes;
  v_reason text := nullif(btrim(p_reason), '');
begin
  perform public.assert_company_role(variadic array['owner','admin','sales']::public.app_role[]);
  -- The quote is locked before its revision, in the same order as the quote RPCs.
  select q.* into v_quote from public.quotes q
  join public.quote_revisions r on r.quote_id = q.id
  where r.id = p_revision_id and r.company_id = public.current_company_id()
  for update of q;
  if not found then
    raise exception 'Révision introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  select * into v_revision from public.quote_revisions where id = p_revision_id for update;

  if v_revision.status <> 'offered' or v_quote.current_revision_id is distinct from v_revision.id then
    raise exception 'Seule la révision actuellement offerte peut être refusée.' using errcode = 'P0001', detail = 'quote_not_offered';
  end if;

  update public.quote_revisions
  set status = 'rejected', status_changed_at = now(), status_changed_by = auth.uid(), status_reason = v_reason
  where id = p_revision_id
  returning * into v_revision;
  -- A revision being prepared stays a draft; otherwise the live row records the refusal.
  if v_quote.status = 'sent' then
    update public.quotes set status = 'rejected' where id = v_quote.id;
  end if;

  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, reason, metadata)
  values (v_quote.company_id, 'quote', v_quote.id, 'quote_rejected', auth.uid(), v_reason,
          jsonb_build_object('from_status', v_quote.status,
                             'status', case when v_quote.status = 'sent' then 'rejected' else v_quote.status::text end,
                             'revision_id', v_revision.id, 'revision_no', v_revision.revision_no));
  return v_revision;
end;
$$;

-- Kept with its 3-argument signature so the current UI does not break; the commercial status now moves only
-- through offer_quote_revision, record_quote_acceptance, record_quote_rejection and start_quote_revision.
create or replace function public.set_quote_status(p_quote_id uuid, p_status text, p_reason text default null)
returns public.quotes
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_company_role(variadic array['owner','admin','sales']::public.app_role[]);
  perform 1 from public.quotes where id = p_quote_id and company_id = public.current_company_id();
  if not found then
    raise exception 'Devis introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  raise exception 'Le statut d''un devis ne se change plus directement : utilisez « Envoyer au client » puis « Avez-vous envoyé ? », « Enregistrer l''acceptation », « Enregistrer le refus » ou « Modifier (nouvelle révision) ».'
    using errcode = 'P0001', detail = 'invalid_state';
end;
$$;

revoke execute on function public.offer_quote_revision(uuid, text, date) from public, anon;
revoke execute on function public.start_quote_revision(uuid) from public, anon;
revoke execute on function public.record_quote_rejection(uuid, text) from public, anon;
grant execute on function public.offer_quote_revision(uuid, text, date) to authenticated;
grant execute on function public.start_quote_revision(uuid) to authenticated;
grant execute on function public.record_quote_rejection(uuid, text) to authenticated;
