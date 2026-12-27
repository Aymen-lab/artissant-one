-- Issued invoice vs its payment status (owner 2026-12-26, before I3; audit risk R9).
--
-- An issued invoice is an immutable document: its total, lines, snapshots and the advances it deducted
-- when it was issued never change. Its payment status (paid, balance, status) is dynamic and follows the
-- money (sync_invoice_totals).
--
-- Before this migration, reversing a collected advance after issue DELETED its invoice_advance_allocations
-- row: the record of what the issued invoice deducted was lost, and the printed document (which recomputed
-- the deduction from live payments) could change on reprint.
--
-- * Allocations are append-only history. When an advance leaves "collected", its allocation is released
--   (released_at, released_by, release_reason) instead of deleted. Only released_* may be set, once.
-- * Capacity for later allocations counts active (unreleased) allocations only.
-- * The deduction printed on an issued invoice is the set of allocations recorded by issue_invoice
--   (source = 'issue'), released or not. Later allocations (an advance collected
--   after issue) are payment status, not document content.
-- * The reversed amount becomes payable again through the invoice's dynamic balance (no document change).
--
-- Rollback: restore allocate_collected_deposit from 20261226100000 and drop the trigger and columns below.

alter table public.invoice_advance_allocations
  add column if not exists released_at timestamptz,
  add column if not exists released_by uuid references auth.users(id) on delete set null,
  add column if not exists release_reason text;

-- Where the allocation comes from: issue_invoice (part of the issued document) or an advance collected
-- after issue (payment status only). Existing rows: same timestamp as the issue = issue_invoice.
alter table public.invoice_advance_allocations
  add column if not exists source text not null default 'issue'
    check (source in ('issue', 'collected_after_issue'));
update public.invoice_advance_allocations a
set source = 'collected_after_issue'
from public.invoices i
where i.id = a.invoice_id and (i.issued_at is null or a.created_at <> i.issued_at);

alter table public.invoice_advance_allocations drop constraint if exists invoice_advance_allocations_release_check;
alter table public.invoice_advance_allocations add constraint invoice_advance_allocations_release_check
  check ((released_at is null and release_reason is null) or (released_at is not null and release_reason is not null));

-- Append-only: never deleted; only released once.
create or replace function public.prevent_allocation_change()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Une déduction d''acompte ne peut pas être supprimée.'
      using errcode = 'P0001', detail = 'issued_document_immutable';
  end if;
  if old.released_at is not null
     or new.id is distinct from old.id
     or new.company_id is distinct from old.company_id
     or new.invoice_id is distinct from old.invoice_id
     or new.payment_id is distinct from old.payment_id
     or new.amount is distinct from old.amount
     or new.source is distinct from old.source
     or new.created_at is distinct from old.created_at then
    raise exception 'Une déduction d''acompte ne peut pas être modifiée.'
      using errcode = 'P0001', detail = 'issued_document_immutable';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_invoice_advance_allocations_append_only on public.invoice_advance_allocations;
create trigger trg_invoice_advance_allocations_append_only
  before update or delete on public.invoice_advance_allocations
  for each row execute function public.prevent_allocation_change();

create or replace function public.allocate_collected_deposit()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_invoice public.invoices;
  v_amount numeric;
begin
  if new.payment_type <> 'deposit' then
    return null;
  end if;

  -- An advance that is no longer collected (reversed) is no longer deducted: the allocation is released,
  -- kept as history of what the issued invoice deducted.
  if tg_op = 'UPDATE' and old.status = 'collected' and new.status <> 'collected' then
    update public.invoice_advance_allocations
    set released_at = now(), released_by = auth.uid(), release_reason = 'payment_' || new.status
    where payment_id = new.id and released_at is null;
    return null;
  end if;

  if new.status = 'collected' and (tg_op = 'INSERT' or old.status is distinct from 'collected') then
    select * into v_invoice from public.invoices i
    where i.quote_id = new.quote_id and i.company_id = new.company_id
      and i.issue_state = 'issued' and i.cancelled_at is null;
    if not found then
      return null;
    end if;
    select v_invoice.total - coalesce(sum(a.amount), 0) into v_amount
    from public.invoice_advance_allocations a
    where a.invoice_id = v_invoice.id and a.released_at is null;
    v_amount := least(new.amount, v_amount);
    if v_amount > 0 then
      insert into public.invoice_advance_allocations (company_id, invoice_id, payment_id, amount, source)
      values (v_invoice.company_id, v_invoice.id, new.id, v_amount, 'collected_after_issue')
      on conflict (payment_id) do nothing;
    end if;
  end if;
  return null;
end;
$$;
revoke all on function public.allocate_collected_deposit() from public, anon, authenticated;
