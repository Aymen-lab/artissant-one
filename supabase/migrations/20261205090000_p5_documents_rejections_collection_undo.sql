-- Phase 5: document layout settings with immutable per-document snapshots (A), "Marquer comme traité" for
-- rejected cheques/traites (B), and "Annuler l'encaissement" for a wrongly confirmed collection (C).
--
-- A. companies.doc_* settings, private bucket company-assets ('<company_id>/logo|stamp/<uuid>.<ext>'),
--    update_document_settings, company_doc_snapshot. Snapshots are taken by BEFORE triggers so the existing
--    RPCs stay unchanged: issued invoice -> issuer_snapshot.doc, delivered BL / offered or accepted revision ->
--    layout_snapshot. Once set, a snapshot never changes. Documents issued before this migration keep no
--    snapshot (the UI falls back to defaults).
-- B. payments.rejection_handled_*: a rejected instrument is marked handled; amount, status and balances are
--    untouched (the debt stays open).
-- C. revert_payment_collection: a collected cheque/traite goes back to pending (audit row in
--    payment_collection_reversals). Not a refund and not a reversal (reverse_payment). Balances are
--    recomputed by trg_payments_recalc / sync_invoice_totals, which count collected money only.
--
-- Rollback note: drop the functions update_document_settings, company_doc_snapshot, company_asset_in_use,
-- mark_rejected_payment_handled, revert_payment_collection and the three snapshot trigger functions; drop the
-- storage policies "company assets *" and the bucket; drop payment_collection_reversals; drop the new columns;
-- restore validate_payment_not_overpay from 20261204090000 and prevent_payment_on_cancelled_invoice from
-- 20260611120000.

-- ---------------------------------------------------------------------------------------------------------
-- A1. Layout settings on the company.
alter table public.companies
  add column if not exists doc_template text not null default 'classique',
  add column if not exists doc_accent text not null default '#0F1F3D',
  add column if not exists doc_logo_path text,
  add column if not exists doc_stamp_path text,
  add column if not exists doc_rc text,
  add column if not exists doc_bank_name text,
  add column if not exists doc_rib text,
  add column if not exists doc_preprinted boolean not null default false,
  add column if not exists doc_margin_top_mm integer not null default 40,
  add column if not exists doc_margin_bottom_mm integer not null default 25,
  add column if not exists doc_amount_in_words boolean not null default true;

alter table public.companies
  drop constraint if exists companies_doc_template_check,
  drop constraint if exists companies_doc_accent_check,
  drop constraint if exists companies_doc_margin_top_check,
  drop constraint if exists companies_doc_margin_bottom_check,
  drop constraint if exists companies_doc_logo_path_check,
  drop constraint if exists companies_doc_stamp_path_check;
alter table public.companies
  add constraint companies_doc_template_check check (doc_template in ('classique', 'moderne', 'compact')),
  add constraint companies_doc_accent_check check (doc_accent ~ '^#[0-9A-Fa-f]{6}$'),
  add constraint companies_doc_margin_top_check check (doc_margin_top_mm between 0 and 120),
  add constraint companies_doc_margin_bottom_check check (doc_margin_bottom_mm between 0 and 120),
  add constraint companies_doc_logo_path_check check (doc_logo_path is null or doc_logo_path like id::text || '/logo/%'),
  add constraint companies_doc_stamp_path_check check (doc_stamp_path is null or doc_stamp_path like id::text || '/stamp/%');

alter table public.delivery_notes add column if not exists layout_snapshot jsonb;
alter table public.quote_revisions add column if not exists layout_snapshot jsonb;

-- A2. Snapshot of the layout and issuer identity used to render a document.
-- Callable by members for their own company only; trigger and postgres contexts pass any company.
create or replace function public.company_doc_snapshot(p_company_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'template', c.doc_template, 'accent', c.doc_accent, 'logo_path', c.doc_logo_path,
    'stamp_path', c.doc_stamp_path, 'rc', c.doc_rc, 'bank_name', c.doc_bank_name, 'rib', c.doc_rib,
    'preprinted', c.doc_preprinted, 'margin_top_mm', c.doc_margin_top_mm,
    'margin_bottom_mm', c.doc_margin_bottom_mm, 'amount_in_words', c.doc_amount_in_words,
    'name', c.name, 'legal_name', c.legal_name, 'tax_id', c.tax_id, 'address', c.address,
    'phone', c.phone, 'email', c.email, 'payment_terms', c.payment_terms)
  from public.companies c
  where c.id = p_company_id
    and (auth.uid() is null or c.id = public.current_company_id())
$$;
revoke execute on function public.company_doc_snapshot(uuid) from public, anon;
grant execute on function public.company_doc_snapshot(uuid) to authenticated;

-- A3. Snapshots, taken once and then frozen.
create or replace function public.freeze_invoice_document_layout()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.issue_state = 'draft' and new.issue_state = 'issued' then
    new.issuer_snapshot := coalesce(new.issuer_snapshot, '{}'::jsonb)
      || jsonb_build_object('doc', public.company_doc_snapshot(new.company_id));
  elsif old.issue_state = 'issued'
        and (new.issuer_snapshot -> 'doc') is distinct from (old.issuer_snapshot -> 'doc') then
    raise exception 'La mise en page d''une facture émise est figée.' using errcode = 'P0001', detail = 'issued_document_immutable';
  end if;
  return new;
end;
$$;
revoke execute on function public.freeze_invoice_document_layout() from public, anon, authenticated;

drop trigger if exists trg_invoice_document_layout on public.invoices;
create trigger trg_invoice_document_layout
  before update on public.invoices
  for each row execute function public.freeze_invoice_document_layout();

create or replace function public.freeze_delivery_note_layout()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and old.layout_snapshot is not null then
    if new.layout_snapshot is distinct from old.layout_snapshot then
      raise exception 'La mise en page d''un bon de livraison livré est figée.' using errcode = 'P0001', detail = 'issued_document_immutable';
    end if;
    return new;
  end if;
  if new.status = 'delivered' and new.layout_snapshot is null then
    new.layout_snapshot := public.company_doc_snapshot(new.company_id);
  end if;
  return new;
end;
$$;
revoke execute on function public.freeze_delivery_note_layout() from public, anon, authenticated;

drop trigger if exists trg_delivery_note_layout_snapshot on public.delivery_notes;
create trigger trg_delivery_note_layout_snapshot
  before insert or update on public.delivery_notes
  for each row execute function public.freeze_delivery_note_layout();

-- Fires after trg_prevent_quote_revision_change (BEFORE triggers run in name order), so that guard sees the
-- unchanged row; once set, layout_snapshot is one of the columns the guard freezes.
create or replace function public.set_quote_revision_layout()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status in ('offered', 'accepted') and new.layout_snapshot is null then
    new.layout_snapshot := public.company_doc_snapshot(new.company_id);
  end if;
  return new;
end;
$$;
revoke execute on function public.set_quote_revision_layout() from public, anon, authenticated;

drop trigger if exists trg_quote_revision_layout_snapshot on public.quote_revisions;
create trigger trg_quote_revision_layout_snapshot
  before insert or update on public.quote_revisions
  for each row execute function public.set_quote_revision_layout();

-- A4. Logo and stamp storage. Private; one folder per company; files are never overwritten (no update
-- policy) and can be removed only while nothing references them.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('company-assets', 'company-assets', false, 1048576, array['image/png', 'image/jpeg', 'image/svg+xml'])
on conflict (id) do nothing;

create or replace function public.company_asset_in_use(p_path text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.companies c
                 where c.id = public.current_company_id() and p_path in (c.doc_logo_path, c.doc_stamp_path))
      or exists (select 1 from public.invoices i
                 where i.company_id = public.current_company_id()
                   and p_path in (i.issuer_snapshot -> 'doc' ->> 'logo_path', i.issuer_snapshot -> 'doc' ->> 'stamp_path'))
      or exists (select 1 from public.delivery_notes d
                 where d.company_id = public.current_company_id()
                   and p_path in (d.layout_snapshot ->> 'logo_path', d.layout_snapshot ->> 'stamp_path'))
      or exists (select 1 from public.quote_revisions r
                 where r.company_id = public.current_company_id()
                   and p_path in (r.layout_snapshot ->> 'logo_path', r.layout_snapshot ->> 'stamp_path'))
$$;
revoke execute on function public.company_asset_in_use(text) from public, anon;
grant execute on function public.company_asset_in_use(text) to authenticated;

drop policy if exists "company assets read own company" on storage.objects;
create policy "company assets read own company" on storage.objects
  for select to authenticated
  using (bucket_id = 'company-assets'
         and (storage.foldername(name))[1] = public.current_company_id()::text);

drop policy if exists "company assets upload owner admin" on storage.objects;
create policy "company assets upload owner admin" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'company-assets'
              and public.current_member_role() in ('owner', 'admin')
              and (storage.foldername(name))[1] = public.current_company_id()::text
              and (storage.foldername(name))[2] in ('logo', 'stamp'));

drop policy if exists "company assets delete unreferenced" on storage.objects;
create policy "company assets delete unreferenced" on storage.objects
  for delete to authenticated
  using (bucket_id = 'company-assets'
         and public.current_member_role() in ('owner', 'admin')
         and (storage.foldername(name))[1] = public.current_company_id()::text
         and not public.company_asset_in_use(name));

-- A5. Settings RPC: partial update of the keys present. Keys are the column names (doc_template, ...);
-- the snapshot names (template, accent, ...) are accepted as aliases.
create or replace function public.update_document_settings(p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_p jsonb := coalesce(p_payload, '{}'::jsonb);
  v_key text;
  v_text text;
  v_keys text[] := '{}';
  v_kind text;
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  v_company_id := public.current_company_id();
  if jsonb_typeof(v_p) <> 'object' then
    raise exception 'Paramètres de mise en page invalides.' using errcode = 'P0001', detail = 'invalid_state';
  end if;

  foreach v_key in array array['template', 'accent', 'logo_path', 'stamp_path', 'rc', 'bank_name', 'rib',
                               'preprinted', 'margin_top_mm', 'margin_bottom_mm', 'amount_in_words'] loop
    if not v_p ? ('doc_' || v_key) and v_p ? v_key then
      v_p := v_p || jsonb_build_object('doc_' || v_key, v_p -> v_key);
    end if;
    if v_p ? ('doc_' || v_key) then
      v_keys := array_append(v_keys, 'doc_' || v_key);
    end if;
  end loop;

  if v_p ? 'doc_template' and (jsonb_typeof(v_p -> 'doc_template') is distinct from 'string'
                               or v_p ->> 'doc_template' not in ('classique', 'moderne', 'compact')) then
    raise exception 'Modèle de document inconnu.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if v_p ? 'doc_accent' and (jsonb_typeof(v_p -> 'doc_accent') is distinct from 'string'
                             or v_p ->> 'doc_accent' !~ '^#[0-9A-Fa-f]{6}$') then
    raise exception 'La couleur doit être au format #RRGGBB.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  foreach v_key in array array['doc_margin_top_mm', 'doc_margin_bottom_mm'] loop
    if v_p ? v_key then
      v_text := v_p ->> v_key;
      if v_text is null or v_text !~ '^\d{1,3}$' or v_text::integer > 120 then
        raise exception 'Les marges doivent être comprises entre 0 et 120 mm.' using errcode = 'P0001', detail = 'invalid_state';
      end if;
    end if;
  end loop;
  foreach v_key in array array['doc_preprinted', 'doc_amount_in_words'] loop
    if v_p ? v_key and jsonb_typeof(v_p -> v_key) is distinct from 'boolean' then
      raise exception 'Valeur oui/non attendue.' using errcode = 'P0001', detail = 'invalid_state';
    end if;
  end loop;
  foreach v_key in array array['doc_rc', 'doc_bank_name', 'doc_rib', 'doc_logo_path', 'doc_stamp_path'] loop
    if v_p ? v_key and jsonb_typeof(v_p -> v_key) not in ('string', 'null') then
      raise exception 'Texte attendu.' using errcode = 'P0001', detail = 'invalid_state';
    end if;
  end loop;

  foreach v_kind in array array['logo', 'stamp'] loop
    v_key := 'doc_' || v_kind || '_path';
    v_text := public.customer_payload_text(v_p, v_key);
    if v_p ? v_key and v_text is not null then
      if left(v_text, length(v_company_id::text || '/' || v_kind || '/')) <> v_company_id::text || '/' || v_kind || '/'
         or not exists (select 1 from storage.objects o where o.bucket_id = 'company-assets' and o.name = v_text) then
        raise exception 'Fichier introuvable : importez à nouveau l''image.' using errcode = 'P0001', detail = 'invalid_document_asset';
      end if;
    end if;
  end loop;

  update public.companies set
    doc_template = case when v_p ? 'doc_template' then v_p ->> 'doc_template' else doc_template end,
    doc_accent = case when v_p ? 'doc_accent' then v_p ->> 'doc_accent' else doc_accent end,
    doc_logo_path = case when v_p ? 'doc_logo_path' then public.customer_payload_text(v_p, 'doc_logo_path') else doc_logo_path end,
    doc_stamp_path = case when v_p ? 'doc_stamp_path' then public.customer_payload_text(v_p, 'doc_stamp_path') else doc_stamp_path end,
    doc_rc = case when v_p ? 'doc_rc' then public.customer_payload_text(v_p, 'doc_rc') else doc_rc end,
    doc_bank_name = case when v_p ? 'doc_bank_name' then public.customer_payload_text(v_p, 'doc_bank_name') else doc_bank_name end,
    doc_rib = case when v_p ? 'doc_rib' then public.customer_payload_text(v_p, 'doc_rib') else doc_rib end,
    doc_preprinted = case when v_p ? 'doc_preprinted' then (v_p ->> 'doc_preprinted')::boolean else doc_preprinted end,
    doc_margin_top_mm = case when v_p ? 'doc_margin_top_mm' then (v_p ->> 'doc_margin_top_mm')::integer else doc_margin_top_mm end,
    doc_margin_bottom_mm = case when v_p ? 'doc_margin_bottom_mm' then (v_p ->> 'doc_margin_bottom_mm')::integer else doc_margin_bottom_mm end,
    doc_amount_in_words = case when v_p ? 'doc_amount_in_words' then (v_p ->> 'doc_amount_in_words')::boolean else doc_amount_in_words end
  where id = v_company_id;

  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_company_id, 'company', v_company_id, 'document_settings_updated', auth.uid(),
          jsonb_build_object('keys', to_jsonb(v_keys)));
  return v_company_id;
end;
$$;
revoke execute on function public.update_document_settings(jsonb) from public, anon;
grant execute on function public.update_document_settings(jsonb) to authenticated;

-- ---------------------------------------------------------------------------------------------------------
-- B. Rejected instrument marked as handled (follow-up done); the debt stays open.
alter table public.payments
  add column if not exists rejection_handled_at timestamptz,
  add column if not exists rejection_handled_by uuid references auth.users (id),
  add column if not exists rejection_handling_note text;
alter table public.payments drop constraint if exists payments_rejection_handled_check;
alter table public.payments add constraint payments_rejection_handled_check
  check (rejection_handled_at is null or status = 'rejected');

-- A rejected cheque may sit on a draft that was abandoned afterwards: marking it handled must still work.
create or replace function public.prevent_payment_on_cancelled_invoice()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE'
     and (to_jsonb(new) - array['rejection_handled_at', 'rejection_handled_by', 'rejection_handling_note'])
         = (to_jsonb(old) - array['rejection_handled_at', 'rejection_handled_by', 'rejection_handling_note']) then
    return new;
  end if;
  if exists (
    select 1
    from public.invoices
    where id = new.invoice_id
      and cancelled_at is not null
  ) then
    raise exception 'Cannot add or update payments on a cancelled invoice'
      using errcode = '55000';
  end if;

  return new;
end;
$$;

create or replace function public.mark_rejected_payment_handled(p_payment_id uuid, p_note text default null)
returns public.payments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payment public.payments;
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  v_payment := public.lock_company_payment(p_payment_id);
  if v_payment.status <> 'rejected' then
    raise exception 'Seul un chèque ou une traite rejeté(e) peut être marqué(e) comme traité(e).'
      using errcode = 'P0001', detail = 'payment_not_rejected';
  end if;
  if v_payment.rejection_handled_at is not null then
    raise exception 'Ce rejet est déjà marqué comme traité.' using errcode = 'P0001', detail = 'already_handled';
  end if;
  update public.payments set
    rejection_handled_at = now(),
    rejection_handled_by = auth.uid(),
    rejection_handling_note = nullif(btrim(coalesce(p_note, '')), '')
  where id = p_payment_id
  returning * into v_payment;
  perform public.log_payment_event(v_payment, 'rejection_handled', jsonb_build_object('note', v_payment.rejection_handling_note));
  return v_payment;
end;
$$;
revoke execute on function public.mark_rejected_payment_handled(uuid, text) from public, anon;
grant execute on function public.mark_rejected_payment_handled(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------------------------------------
-- C. Undo a wrongly confirmed collection.
create table if not exists public.payment_collection_reversals (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  payment_id uuid not null references public.payments (id),
  collected_at date,
  reason text not null,
  reverted_by uuid references auth.users (id),
  reverted_at timestamptz not null default now()
);
create index if not exists payment_collection_reversals_payment_idx
  on public.payment_collection_reversals (company_id, payment_id);
alter table public.payment_collection_reversals enable row level security;
drop policy if exists "company read payment collection reversals" on public.payment_collection_reversals;
create policy "company read payment collection reversals" on public.payment_collection_reversals
  for select to authenticated using (company_id = public.current_company_id());
revoke all on public.payment_collection_reversals from anon, authenticated;
grant select on public.payment_collection_reversals to authenticated;

-- collected -> pending keeps the promised amount (the cap counts both), like pending -> collected.
create or replace function public.validate_payment_not_overpay()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_invoice public.invoices;
  v_other numeric;
  v_quote_total numeric;
begin
  if new.status not in ('pending', 'collected') then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.amount = old.amount
     and ((new.status = 'collected' and old.status = 'pending') or (new.status = 'pending' and old.status = 'collected')) then
    return new; -- confirming or un-confirming a collection changes no promised amount
  end if;
  if new.amount is null or new.amount <= 0 then
    raise exception 'Le montant doit être positif.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if new.company_id is null or new.customer_id is null then
    raise exception 'Payment company and customer are required' using errcode = '23502';
  end if;

  if new.payment_type = 'deposit' then
    select coalesce(q.current_contract_amount, q.total) into v_quote_total from public.quotes q
    where q.id = new.quote_id and q.company_id = new.company_id and q.customer_id = new.customer_id
    for update;
    if not found then
      raise exception 'Devis introuvable pour cet acompte.' using errcode = 'P0002', detail = 'not_found';
    end if;
    select coalesce(sum(p.amount), 0) into v_other from public.payments p
    where p.quote_id = new.quote_id and p.payment_type = 'deposit' and p.status in ('pending', 'collected')
      and p.id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid);
    if v_other + new.amount > v_quote_total then
      raise exception 'Le montant dépasse le reste à couvrir (contrat %, déjà encaissé ou en attente %).', v_quote_total, v_other
        using errcode = 'P0001', detail = 'amount_exceeds_remaining';
    end if;
    return new;
  end if;

  select * into v_invoice from public.invoices where id = new.invoice_id for update;
  if not found then
    raise exception 'Facture introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  if v_invoice.company_id <> new.company_id or v_invoice.customer_id <> new.customer_id then
    raise exception 'Invoice payment company/customer mismatch' using errcode = '42501';
  end if;
  if v_invoice.cancelled_at is not null then
    raise exception 'Impossible d''enregistrer un paiement sur une facture annulée.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  select coalesce(sum(amount), 0) into v_other from public.payments
  where status in ('pending', 'collected')
    and id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid)
    and ((payment_type = 'invoice_payment' and invoice_id = new.invoice_id)
         or (payment_type = 'deposit' and quote_id = v_invoice.quote_id));
  if v_other + new.amount > v_invoice.total then
    raise exception 'Le montant dépasse le reste à couvrir (facture %, déjà encaissé ou en attente %).', v_invoice.total, v_other
      using errcode = 'P0001', detail = 'amount_exceeds_remaining';
  end if;
  return new;
end;
$$;

create or replace function public.revert_payment_collection(p_payment_id uuid, p_reason text)
returns public.payments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payment public.payments;
  v_collected_at date;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  v_payment := public.lock_company_payment(p_payment_id);
  if v_payment.status <> 'collected' or v_payment.method not in ('cheque', 'traite')
     or v_payment.expected_collection_date is null then
    raise exception 'Seul l''encaissement confirmé d''un chèque ou d''une traite peut être annulé.'
      using errcode = 'P0001', detail = 'collection_not_revertible';
  end if;
  if exists (select 1 from public.invoice_advance_allocations a
             join public.invoices i on i.id = a.invoice_id
             where a.payment_id = v_payment.id and i.issue_state = 'issued' and i.cancelled_at is null) then
    raise exception 'Cet acompte est déjà déduit d''une facture émise : son encaissement ne peut plus être annulé.'
      using errcode = 'P0001', detail = 'allocated_to_issued_invoice';
  end if;
  if v_payment.reversal_of_payment_id is not null or v_payment.replacement_of_payment_id is not null
     or exists (select 1 from public.payment_corrections c
                where c.payment_id = v_payment.id or c.replacement_payment_id = v_payment.id)
     or exists (select 1 from public.payments p
                where p.reversal_of_payment_id = v_payment.id or p.replacement_of_payment_id = v_payment.id) then
    raise exception 'Ce paiement a été corrigé : son encaissement ne peut plus être annulé.'
      using errcode = 'P0001', detail = 'payment_corrected';
  end if;
  if v_reason is null then
    raise exception 'Indiquez le motif de l''annulation.' using errcode = 'P0001', detail = 'invalid_state';
  end if;

  v_collected_at := v_payment.collected_at;
  insert into public.payment_collection_reversals (company_id, payment_id, collected_at, reason, reverted_by)
  values (v_payment.company_id, v_payment.id, v_collected_at, v_reason, auth.uid());

  update public.payments set status = 'pending', collected_at = null
  where id = p_payment_id
  returning * into v_payment;

  perform public.log_payment_event(v_payment, 'collection_reverted',
    jsonb_build_object('reason', v_reason, 'collected_at', v_collected_at));
  return v_payment;
end;
$$;
revoke execute on function public.revert_payment_collection(uuid, text) from public, anon;
grant execute on function public.revert_payment_collection(uuid, text) to authenticated;
