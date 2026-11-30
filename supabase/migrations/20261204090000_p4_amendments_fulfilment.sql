-- Phase 4 (T076, T080, T053 fix, F-03): full-scope amendments, one fulfilment per job, delivered transport
-- notes kept, and serialized payment caps.
--
-- Amendments: an amendment is a full copy of the current agreed scope (root or latest accepted amendment),
-- edited as a draft, offered and accepted with the Phase 3 revision RPCs. Only acceptance changes money:
-- the root's current_contract_amount becomes the amendment total. At most one unresolved (draft/offered)
-- amendment per root; none once a final invoice is issued (FR-044..FR-047, FR-054).

-- ---------------------------------------------------------------------------------------------------------
-- Columns
alter table public.quote_lines add column if not exists source_line_id uuid references public.quote_lines(id) on delete set null;

create unique index if not exists quotes_one_unresolved_amendment
  on public.quotes (parent_quote_id)
  where quote_type = 'amendment' and archived_at is null and status in ('draft', 'sent');

-- Current agreed scope of a root: its latest accepted amendment, else the root itself.
create or replace function public.current_scope_quote_id(p_root_quote_id uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select a.id
    from public.quotes a
    join public.quote_acceptances qa on qa.quote_id = a.id
    where a.parent_quote_id = p_root_quote_id
      and a.quote_type = 'amendment'
      and a.status = 'accepted'
    order by qa.recorded_at desc
    limit 1
  ), p_root_quote_id)
$$;
revoke execute on function public.current_scope_quote_id(uuid) from public, anon;
grant execute on function public.current_scope_quote_id(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------------------
-- create_amendment: copy the current scope into a new amendment draft (lines keep source_line_id).
create or replace function public.create_amendment(p_root_quote_id uuid)
returns public.quotes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_root public.quotes;
  v_scope public.quotes;
  v_new public.quotes;
  v_lines jsonb;
begin
  perform public.assert_company_role(variadic array['owner','admin','sales']::public.app_role[]);
  v_company_id := public.current_company_id();

  select * into v_root from public.quotes
  where id = p_root_quote_id and company_id = v_company_id
  for update;
  if not found then
    raise exception 'Devis introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  if v_root.quote_type = 'amendment' then
    raise exception 'Un avenant se crée depuis le devis d''origine.' using errcode = 'P0001', detail = 'not_root_quote';
  end if;
  if v_root.status <> 'accepted' or v_root.archived_at is not null then
    raise exception 'Seul un devis accepté peut recevoir un avenant.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if exists (select 1 from public.invoices i where i.quote_id = v_root.id and i.cancelled_at is null
             and i.issue_state = 'issued') then
    raise exception 'La facture finale est émise : plus d''avenant possible.' using errcode = 'P0001', detail = 'final_invoice_issued';
  end if;
  if exists (select 1 from public.quotes a where a.parent_quote_id = v_root.id and a.quote_type = 'amendment'
             and a.archived_at is null and a.status in ('draft', 'sent')) then
    raise exception 'Un avenant est déjà en cours pour ce devis.' using errcode = 'P0001', detail = 'amendment_unresolved';
  end if;

  select * into v_scope from public.quotes where id = public.current_scope_quote_id(v_root.id);

  select coalesce(jsonb_agg(jsonb_build_object(
           'product_id', l.product_id, 'category', l.category, 'product_type', l.product_type,
           'description', l.description, 'width', l.width, 'height', l.height,
           'width_mm', l.width_mm, 'height_mm', l.height_mm, 'length_mm', l.length_mm,
           'location_label', l.location_label, 'quantity', l.quantity, 'unit', l.unit,
           'unit_price', l.unit_price) order by l.position), '[]'::jsonb)
    into v_lines
  from public.quote_lines l where l.quote_id = v_scope.id;

  v_new := public.create_quote_with_lines(
    v_company_id, v_root.customer_id, v_scope.project_name, v_scope.internal_notes, v_scope.conditions,
    v_scope.discount, v_scope.transport, v_scope.installation, v_scope.tax_rate, auth.uid(),
    'amendment', v_root.id, v_lines,
    jsonb_build_object(
      'project_label', v_scope.project_label,
      'installation_address', v_scope.installation_address,
      'site_contact_name', v_scope.site_contact_name,
      'site_contact_phone', v_scope.site_contact_phone,
      'internal_site_notes', v_scope.internal_site_notes,
      'customer_notes', v_scope.customer_notes,
      'advance_request_mode', 'none'));

  -- Link each copied line to its source (same positions, same order).
  update public.quote_lines n
  set source_line_id = s.id
  from public.quote_lines s
  where n.quote_id = v_new.id and s.quote_id = v_scope.id and s.position = n.position;

  return v_new;
end;
$$;
revoke execute on function public.create_amendment(uuid) from public, anon;
grant execute on function public.create_amendment(uuid) to authenticated;

-- withdraw_amendment: abandon a draft or offered amendment. No financial effect; history kept.
create or replace function public.withdraw_amendment(p_amendment_id uuid, p_reason text default null)
returns public.quotes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_quote public.quotes;
begin
  perform public.assert_company_role(variadic array['owner','admin','sales']::public.app_role[]);
  v_company_id := public.current_company_id();
  select * into v_quote from public.quotes
  where id = p_amendment_id and company_id = v_company_id and quote_type = 'amendment'
  for update;
  if not found then
    raise exception 'Avenant introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  if v_quote.archived_at is not null or v_quote.status not in ('draft', 'sent') then
    raise exception 'Cet avenant n''est plus en cours.' using errcode = 'P0001', detail = 'invalid_state';
  end if;

  update public.quote_revisions
  set status = 'withdrawn', status_changed_at = now(), status_changed_by = auth.uid(),
      status_reason = nullif(trim(coalesce(p_reason, '')), '')
  where quote_id = v_quote.id and status = 'offered';

  update public.quotes
  set archived_at = now(), archived_by = auth.uid(),
      archive_reason = coalesce(nullif(trim(coalesce(p_reason, '')), ''), 'Avenant retiré')
  where id = v_quote.id
  returning * into v_quote;

  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, reason, metadata)
  values (v_company_id, 'quote', v_quote.id, 'amendment_withdrawn', auth.uid(), nullif(trim(coalesce(p_reason, '')), ''),
          jsonb_build_object('root_quote_id', v_quote.parent_quote_id, 'quote_number', v_quote.quote_number));
  return v_quote;
end;
$$;
revoke execute on function public.withdraw_amendment(uuid, text) from public, anon;
grant execute on function public.withdraw_amendment(uuid, text) to authenticated;

-- Accepting an amendment (record_quote_acceptance) makes its total the root's contract amount.
create or replace function public.apply_accepted_amendment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.quote_type = 'amendment' and new.parent_quote_id is not null
     and new.status = 'accepted' and old.status is distinct from 'accepted' then
    if exists (select 1 from public.invoices i where i.quote_id = new.parent_quote_id and i.cancelled_at is null
               and i.issue_state = 'issued') then
      raise exception 'La facture finale est émise : l''avenant ne peut plus être accepté.'
        using errcode = 'P0001', detail = 'final_invoice_issued';
    end if;
    update public.quotes set current_contract_amount = new.total where id = new.parent_quote_id;
    -- An open draft invoice follows the new agreed scope (issue rebuilds it again anyway).
    update public.invoices
    set total = new.total, balance = new.total - paid, source_amendment_id = new.id
    where quote_id = new.parent_quote_id and issue_state = 'draft' and cancelled_at is null and paid <= new.total;
    perform public.rebuild_invoice_lines(i.id, new.id)
    from public.invoices i
    where i.quote_id = new.parent_quote_id and i.issue_state = 'draft' and i.cancelled_at is null;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_apply_accepted_amendment on public.quotes;
create trigger trg_apply_accepted_amendment
  after update of status on public.quotes
  for each row execute function public.apply_accepted_amendment();

-- ---------------------------------------------------------------------------------------------------------
-- Fulfilment (T080): one active completion per root (pickup, delivery or installation).
create table if not exists public.quote_fulfilments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  root_quote_id uuid not null references public.quotes(id) on delete restrict,
  kind text not null check (kind in ('pickup', 'delivery', 'installation')),
  business_date date not null,
  notes text,
  evidence_path text,
  recorded_by uuid references auth.users(id) on delete set null,
  recorded_at timestamptz not null default now(),
  voided_at timestamptz
);
create unique index if not exists quote_fulfilments_one_active
  on public.quote_fulfilments (root_quote_id) where voided_at is null;
alter table public.quote_fulfilments enable row level security;
drop policy if exists "company read fulfilments" on public.quote_fulfilments;
create policy "company read fulfilments" on public.quote_fulfilments
  for select to authenticated using (company_id = public.current_company_id());
revoke insert, update, delete on public.quote_fulfilments from anon, authenticated;
grant select on public.quote_fulfilments to authenticated;

create or replace function public.record_fulfilment(
  p_root_quote_id uuid,
  p_kind text,
  p_business_date date default null,
  p_notes text default null,
  p_evidence_path text default null
)
returns public.quote_fulfilments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_root public.quotes;
  v_row public.quote_fulfilments;
  v_date date := coalesce(p_business_date, current_date);
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  v_company_id := public.current_company_id();
  select * into v_root from public.quotes
  where id = p_root_quote_id and company_id = v_company_id
  for update;
  if not found then
    raise exception 'Devis introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  if v_root.quote_type = 'amendment' then
    raise exception 'La réalisation s''enregistre sur le devis d''origine.' using errcode = 'P0001', detail = 'not_root_quote';
  end if;
  if v_root.status <> 'accepted' then
    raise exception 'Seul un travail accepté peut être réalisé.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if p_kind not in ('pickup', 'delivery', 'installation') then
    raise exception 'Type de réalisation inconnu.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if v_date > current_date then
    raise exception 'La date de réalisation ne peut pas être dans le futur.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if exists (select 1 from public.quote_fulfilments f where f.root_quote_id = v_root.id and f.voided_at is null) then
    raise exception 'La réalisation est déjà enregistrée pour ce travail.' using errcode = 'P0001', detail = 'already_fulfilled';
  end if;
  if p_evidence_path is not null and split_part(p_evidence_path, '/', 1) <> v_company_id::text then
    raise exception 'Justificatif invalide.' using errcode = 'P0001', detail = 'invalid_state';
  end if;

  insert into public.quote_fulfilments (company_id, root_quote_id, kind, business_date, notes, evidence_path, recorded_by)
  values (v_company_id, v_root.id, p_kind, v_date, nullif(trim(coalesce(p_notes, '')), ''), p_evidence_path, auth.uid())
  returning * into v_row;

  -- Legacy progress column stays readable by the current screens.
  update public.quotes set work_status = 'completed' where id = v_root.id;

  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_company_id, 'quote', v_root.id, 'fulfilment_recorded', auth.uid(),
          jsonb_build_object('kind', p_kind, 'business_date', v_date, 'fulfilment_id', v_row.id));
  return v_row;
end;
$$;
revoke execute on function public.record_fulfilment(uuid, text, date, text, text) from public, anon;
grant execute on function public.record_fulfilment(uuid, text, date, text, text) to authenticated;

-- ---------------------------------------------------------------------------------------------------------
-- F-03: a delivered transport note is evidence and cannot be cancelled.
create or replace function public.cancel_delivery_note(p_delivery_note_id uuid, p_reason text)
returns public.delivery_notes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_note public.delivery_notes;
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  v_company_id := public.current_company_id();
  select * into v_note from public.delivery_notes
  where id = p_delivery_note_id and company_id = v_company_id
  for update;
  if not found then
    raise exception 'Bon de livraison introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  if v_note.status = 'cancelled' then
    raise exception 'Ce bon de livraison est déjà annulé.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if v_note.status = 'delivered' then
    raise exception 'Un bon livré ne peut pas être annulé.' using errcode = 'P0001', detail = 'invalid_state';
  end if;

  update public.delivery_notes
  set status = 'cancelled', cancelled_at = now(), cancelled_by = auth.uid(),
      cancel_reason = nullif(trim(coalesce(p_reason, '')), '')
  where id = p_delivery_note_id
  returning * into v_note;

  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_company_id, 'delivery_note', p_delivery_note_id, 'delivery_note_cancelled', auth.uid(),
          jsonb_build_object('reason', v_note.cancel_reason));
  return v_note;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- T053: serialize concurrent entries on the same job/invoice. The deposit cap now locks the root quote row
-- (the invoice branch already locks the invoice), and caps at the current contract amount.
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
  if tg_op = 'UPDATE' and new.amount = old.amount and new.status = 'collected' and old.status = 'pending' then
    return new; -- confirming a pending instrument changes no promised amount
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
