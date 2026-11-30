-- Phase 3 (US3), T056: owner-recorded acceptance of one exact offered revision (FR-029–FR-034, D06.3, R-05).
--   * quote_acceptances: immutable; business acceptance date distinct from the system recording time; the
--     recording user is auth.uid(). An owner-recorded acceptance is never a verified customer signature.
--   * An expired offer needs an explicit unchanged-terms reconfirmation (date and method); changed terms need
--     a new revision (quote_expired_requires_reconfirmation / terms_changed_requires_revision, AS-007/AS-008).
--   * quotes.accepted_revision_id and current_contract_amount (the accepted total TTC; amendments add their
--     deltas in Phase 4).
--   * Storage bucket acceptance-evidence (private): objects live under '<company_id>/...'.
--   * Accepted quotes from before this phase get a backfilled acceptance (method 'legacy', backfilled = true).
-- Rollback note: drop record_quote_acceptance, the storage policies and quote_acceptances; drop the two quote
-- columns; restore record_quote_deposit from 20261203090000 and enforce_quote_transitions from 20261203092000.

-- 1. Table.
create table if not exists public.quote_acceptances (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  quote_id uuid not null references public.quotes(id) on delete restrict,
  root_quote_id uuid not null references public.quotes(id) on delete restrict,
  revision_id uuid not null unique references public.quote_revisions(id) on delete restrict,
  acceptance_date date not null,
  method text not null check (method in ('signed_paper', 'in_person', 'whatsapp', 'email', 'phone', 'legacy')),
  accepting_person text not null,
  notes text,
  evidence_path text,
  was_expired boolean not null default false,
  reconfirmed_on date,
  reconfirmation_method text check (reconfirmation_method in ('signed_paper', 'in_person', 'whatsapp', 'email', 'phone')),
  backfilled boolean not null default false,
  recorded_by uuid references auth.users(id) on delete set null,
  recorded_at timestamptz not null default now(),
  constraint quote_acceptances_legacy_check check (method <> 'legacy' or backfilled),
  constraint quote_acceptances_reconfirmation_check
    check (not was_expired or backfilled or (reconfirmed_on is not null and reconfirmation_method is not null)),
  constraint quote_acceptances_evidence_path_check
    check (evidence_path is null or evidence_path like company_id::text || '/%')
);

create index if not exists quote_acceptances_company_quote_idx on public.quote_acceptances (company_id, quote_id);

alter table public.quote_acceptances enable row level security;
drop policy if exists "company read quote_acceptances" on public.quote_acceptances;
create policy "company read quote_acceptances" on public.quote_acceptances
  for select to authenticated using (company_id = public.current_company_id());
revoke all on public.quote_acceptances from anon, authenticated;
grant select on public.quote_acceptances to authenticated;
grant all on public.quote_acceptances to service_role;

create or replace function public.prevent_quote_acceptance_change()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  raise exception 'Une acceptation enregistrée ne peut être ni modifiée ni supprimée.'
    using errcode = 'P0001', detail = 'invalid_state';
end;
$$;

drop trigger if exists trg_prevent_quote_acceptance_change on public.quote_acceptances;
create trigger trg_prevent_quote_acceptance_change
  before update or delete on public.quote_acceptances
  for each row execute function public.prevent_quote_acceptance_change();

alter table public.quotes
  add column if not exists accepted_revision_id uuid references public.quote_revisions(id),
  add column if not exists current_contract_amount numeric(14,3);

-- 2. Backfill accepted quotes (R1 was backfilled by 20261203092000). The business date is the first
-- recorded quote_accepted event, else the last update; the accepting person is not known.
alter table public.quotes disable trigger trg_quotes_updated;
with source as (
  select q.id, q.company_id, r.id as revision_id, r.root_quote_id, r.totals_ttc,
         coalesce((select min(e.created_at)::date from public.document_events e
                   where e.document_type = 'quote' and e.document_id = q.id and e.event_type = 'quote_accepted'),
                  q.updated_at::date) as accepted_on
  from public.quotes q
  join public.quote_revisions r on r.id = q.current_revision_id and r.status = 'accepted'
  where q.status = 'accepted' and q.accepted_revision_id is null
),
inserted as (
  insert into public.quote_acceptances (
    company_id, quote_id, root_quote_id, revision_id, acceptance_date, method, accepting_person, backfilled
  )
  select company_id, id, root_quote_id, revision_id, accepted_on, 'legacy',
         'Non renseigné (acceptation antérieure)', true
  from source
  returning quote_id, revision_id
)
update public.quotes q
set accepted_revision_id = i.revision_id,
    current_contract_amount = s.totals_ttc
from inserted i join source s on s.revision_id = i.revision_id
where q.id = i.quote_id;
alter table public.quotes enable trigger trg_quotes_updated;

-- 3. An accepted quote always carries its acceptance.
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
    if new.status = 'accepted' and new.accepted_revision_id is null then
      raise exception 'Un devis accepté doit avoir une acceptation enregistrée.' using errcode = 'P0001', detail = 'invalid_state';
    end if;
  end if;
  return new;
end;
$$;

-- 4. RPC.
create or replace function public.record_quote_acceptance(
  p_revision_id uuid,
  p_acceptance_date date default null,
  p_method text default null,
  p_accepting_person text default null,
  p_notes text default null,
  p_evidence_path text default null,
  p_reconfirmed_on date default null,
  p_reconfirmation_method text default null
)
returns public.quote_acceptances
language plpgsql
security definer
set search_path = public
as $$
declare
  v_quote public.quotes;
  v_revision public.quote_revisions;
  v_acceptance public.quote_acceptances;
  v_date date := coalesce(p_acceptance_date, current_date);
  v_person text := nullif(btrim(p_accepting_person), '');
  v_evidence text := nullif(btrim(p_evidence_path), '');
  v_expired boolean;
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
    raise exception 'Seule la révision actuellement offerte peut être acceptée.' using errcode = 'P0001', detail = 'quote_not_offered';
  end if;
  if v_quote.status = 'draft' then
    -- A revision n+1 is being prepared: the offered terms may no longer be the agreed ones (D06.3).
    if (public.quote_revision_snapshot(v_quote.id)->'terms') is distinct from (v_revision.snapshot->'terms') then
      raise exception 'Les conditions ont changé depuis la révision R% : envoyez la nouvelle révision avant d''enregistrer l''acceptation.', v_revision.revision_no
        using errcode = 'P0001', detail = 'terms_changed_requires_revision';
    end if;
    raise exception 'Une nouvelle révision est en préparation : envoyez-la avant d''enregistrer l''acceptation.'
      using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if v_quote.status <> 'sent' or v_quote.archived_at is not null then
    raise exception 'Ce devis n''attend pas de réponse du client.' using errcode = 'P0001', detail = 'quote_not_offered';
  end if;

  if p_method is null or p_method not in ('signed_paper', 'in_person', 'whatsapp', 'email', 'phone') then
    raise exception 'Indiquez comment le client a accepté (papier signé, en personne, WhatsApp, e-mail ou téléphone).'
      using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if v_person is null then
    raise exception 'Indiquez la personne qui a accepté le devis.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if v_date > current_date then
    raise exception 'La date d''acceptation ne peut pas être dans le futur.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if v_revision.communicated_on is not null and v_date < v_revision.communicated_on then
    raise exception 'La date d''acceptation précède l''envoi de la révision R% (%).', v_revision.revision_no,
      to_char(v_revision.communicated_on, 'DD/MM/YYYY')
      using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if v_evidence is not null and v_evidence not like v_quote.company_id::text || '/%' then
    raise exception 'Le justificatif doit être déposé dans l''espace de l''atelier.' using errcode = 'P0001', detail = 'invalid_state';
  end if;

  -- An expired offer is never silently accepted (FR-033).
  v_expired := v_revision.valid_until is not null and v_date > v_revision.valid_until;
  if v_expired then
    if p_reconfirmed_on is null or p_reconfirmation_method is null
       or p_reconfirmation_method not in ('signed_paper', 'in_person', 'whatsapp', 'email', 'phone') then
      raise exception 'Offre expirée le % : confirmez que le client a reconfirmé les conditions inchangées (date et moyen).',
        to_char(v_revision.valid_until, 'DD/MM/YYYY')
        using errcode = 'P0001', detail = 'quote_expired_requires_reconfirmation';
    end if;
    if p_reconfirmed_on > current_date or p_reconfirmed_on <= v_revision.valid_until then
      raise exception 'La date de reconfirmation doit être postérieure à l''expiration (%) et ne pas être dans le futur.',
        to_char(v_revision.valid_until, 'DD/MM/YYYY')
        using errcode = 'P0001', detail = 'quote_expired_requires_reconfirmation';
    end if;
  end if;

  insert into public.quote_acceptances (
    company_id, quote_id, root_quote_id, revision_id, acceptance_date, method, accepting_person, notes,
    evidence_path, was_expired, reconfirmed_on, reconfirmation_method, recorded_by
  )
  values (
    v_quote.company_id, v_quote.id, v_revision.root_quote_id, v_revision.id, v_date, p_method, v_person,
    nullif(btrim(p_notes), ''), v_evidence, v_expired,
    case when v_expired then p_reconfirmed_on end, case when v_expired then p_reconfirmation_method end, auth.uid()
  )
  returning * into v_acceptance;

  update public.quote_revisions
  set status = 'accepted', status_changed_at = now(), status_changed_by = auth.uid()
  where id = v_revision.id;
  update public.quotes
  set status = 'accepted', accepted_revision_id = v_revision.id, current_contract_amount = v_revision.totals_ttc
  where id = v_quote.id;

  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_quote.company_id, 'quote', v_quote.id, 'quote_accepted', auth.uid(),
          jsonb_strip_nulls(jsonb_build_object(
            'from_status', 'sent', 'status', 'accepted', 'revision_id', v_revision.id,
            'revision_no', v_revision.revision_no, 'acceptance_id', v_acceptance.id,
            'acceptance_date', v_date, 'method', p_method, 'was_expired', v_expired,
            'reconfirmed_on', v_acceptance.reconfirmed_on, 'total', v_revision.totals_ttc)));
  return v_acceptance;
end;
$$;

revoke execute on function public.record_quote_acceptance(uuid, date, text, text, text, text, date, text) from public, anon;
grant execute on function public.record_quote_acceptance(uuid, date, text, text, text, text, date, text) to authenticated;

-- 5. Deposits need the acceptance record (from the live 20261203090000 definition).
create or replace function public.record_quote_deposit(
  p_quote_id uuid, p_amount numeric, p_paid_at date, p_method text, p_notes text default null,
  p_reference text default null, p_bank_name text default null, p_expected_collection_date date default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_quote public.quotes;
  v_payment public.payments;
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  select * into v_quote from public.quotes
  where id = p_quote_id and company_id = public.current_company_id()
  for update;
  if not found then
    raise exception 'Devis introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  if v_quote.status <> 'accepted' or v_quote.accepted_revision_id is null or v_quote.archived_at is not null then
    raise exception 'Un acompte ne peut être enregistré que sur un devis accepté.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if exists (select 1 from public.invoices where quote_id = p_quote_id and cancelled_at is null) then
    raise exception 'Une facture existe : enregistrez le paiement sur la facture.' using errcode = 'P0001', detail = 'invoice_exists';
  end if;
  v_payment := public.insert_payment_instrument(
    v_quote.company_id, v_quote.customer_id, v_quote.id, null, 'deposit',
    p_amount, p_paid_at, p_method, p_notes, p_reference, p_bank_name, p_expected_collection_date);
  perform public.log_payment_event(v_payment, 'deposit_recorded');
  return v_payment.id;
end;
$$;

-- 6. Evidence storage: private bucket, one folder per company ('<company_id>/<quote_id>/<file>').
-- Members of the company can read and upload; a file can be removed only while no acceptance references it.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('acceptance-evidence', 'acceptance-evidence', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'])
on conflict (id) do nothing;

drop policy if exists "acceptance evidence read own company" on storage.objects;
create policy "acceptance evidence read own company" on storage.objects
  for select to authenticated
  using (bucket_id = 'acceptance-evidence'
         and (storage.foldername(name))[1] = public.current_company_id()::text);

drop policy if exists "acceptance evidence upload own company" on storage.objects;
create policy "acceptance evidence upload own company" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'acceptance-evidence'
              and public.current_member_role() is not null
              and (storage.foldername(name))[1] = public.current_company_id()::text);

drop policy if exists "acceptance evidence delete unreferenced" on storage.objects;
create policy "acceptance evidence delete unreferenced" on storage.objects
  for delete to authenticated
  using (bucket_id = 'acceptance-evidence'
         and (storage.foldername(name))[1] = public.current_company_id()::text
         and not exists (select 1 from public.quote_acceptances a where a.evidence_path = name));
