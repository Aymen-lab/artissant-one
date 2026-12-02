-- Subscriptions A: platform billing model, computed lifecycle and server-side entitlement (decision D15).
--
-- 1. Platform billing is its own domain: plans, settings, promotions, one subscription per workshop,
--    subscription payments, operator notes and an append-only platform audit journal. None of these tables
--    is reachable through the Data API (RLS on, no grants): the platform and workshop RPCs are the only way in.
-- 2. A subscription stores its agreed terms (snapshot); the status is computed from server time on every call
--    (subscription_status_at), so expiry needs no scheduled job and a client can never set it.
-- 3. Every company gets its subscription atomically when the company row is inserted (any creation path).
-- 4. Every business-table write made on behalf of a signed-in user passes through one guard
--    (enforce_subscription_write -> assert_company_writable). Account management (profile, members,
--    invitations, company and document settings) is not gated.
-- 5. Companies that exist when this migration runs become complimentary, reason recorded (D15.11).
--
-- Rollback note: drop the triggers trg_00_subscription_guard and trg_companies_init_subscription, restore the
-- acceptance-evidence insert policy from 20261206090000, then drop the tables and functions created here.

-- ---------------------------------------------------------------------------------------------------------
-- 1. Model.

create table public.subscription_plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9_-]{2,40}$'),
  name text not null check (length(btrim(name)) between 1 and 80),
  description text check (length(description) <= 500),
  monthly_price numeric(12,3) not null check (monthly_price >= 0),
  annual_price numeric(12,3) not null check (annual_price >= 0),
  currency text not null default 'TND' check (currency ~ '^[A-Z]{3}$'),
  available boolean not null default true,
  -- Future feature entitlements, e.g. {"ai_assistant": true}. Read by nothing yet (D15.2).
  entitlements jsonb not null default '{}' check (jsonb_typeof(entitlements) = 'object'),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.subscription_settings (
  id boolean primary key default true check (id),
  currency text not null default 'TND' check (currency ~ '^[A-Z]{3}$'),
  trial_enabled boolean not null default true,
  trial_days integer not null default 60 check (trial_days between 1 and 365),
  trial_grace_days integer not null default 0 check (trial_grace_days between 0 and 60),
  paid_grace_days integer not null default 7 check (paid_grace_days between 0 and 60),
  default_plan_id uuid not null references public.subscription_plans (id),
  reminder_days integer[] not null default '{14,7,1,0}'
    check (cardinality(reminder_days) between 1 and 8 and 0 <= all (reminder_days) and 90 >= all (reminder_days)),
  payment_methods text[] not null default '{bank_transfer,cash}'
    check (cardinality(payment_methods) >= 1 and payment_methods <@ array['bank_transfer', 'cash', 'cheque', 'other']),
  -- Deliberately without default: the tax treatment of the subscription price is an open decision (D15.13).
  price_tax_treatment text check (price_tax_treatment in ('included', 'excluded', 'not_subject')),
  payment_instructions text check (length(payment_instructions) <= 2000),
  support_email text check (support_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  support_phone text check (length(support_phone) <= 40),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index subscription_settings_default_plan_idx on public.subscription_settings (default_plan_id);

create table public.subscription_promotions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9_-]{3,32}$'),
  name text not null check (length(btrim(name)) between 1 and 80),
  discount_percent numeric(5,2) check (discount_percent > 0 and discount_percent <= 100),
  discount_amount numeric(12,3) check (discount_amount > 0),
  trial_bonus_days integer check (trial_bonus_days between 1 and 365),
  plan_id uuid references public.subscription_plans (id),
  valid_from timestamptz,
  valid_until timestamptz,
  max_redemptions integer check (max_redemptions > 0),
  redemption_count integer not null default 0 check (redemption_count >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint subscription_promotions_benefit check (coalesce(discount_percent, discount_amount, trial_bonus_days) is not null),
  constraint subscription_promotions_one_discount check (discount_percent is null or discount_amount is null),
  constraint subscription_promotions_window check (valid_until is null or valid_from is null or valid_until > valid_from),
  constraint subscription_promotions_limit check (max_redemptions is null or redemption_count <= max_redemptions)
);
create index subscription_promotions_plan_idx on public.subscription_promotions (plan_id) where plan_id is not null;

-- One row per workshop: the primary key makes a second subscription impossible.
create table public.company_subscriptions (
  company_id uuid primary key references public.companies (id) on delete restrict,
  plan_id uuid not null references public.subscription_plans (id),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  agreed_monthly_price numeric(12,3) not null check (agreed_monthly_price >= 0),
  agreed_annual_price numeric(12,3) not null check (agreed_annual_price >= 0),
  billing_interval text check (billing_interval in ('month', 'year')),
  trial_started_at timestamptz,
  trial_ends_at timestamptz,
  trial_grace_days integer not null check (trial_grace_days between 0 and 60),
  paid_grace_days integer not null check (paid_grace_days between 0 and 60),
  -- The user who received the trial; a second workshop created by the same user gets none (D15.5).
  trial_granted_to uuid,
  current_period_start timestamptz,
  paid_through timestamptz,
  cancelled_at timestamptz,
  cancel_reason text,
  complimentary boolean not null default false,
  complimentary_until timestamptz,
  complimentary_reason text,
  suspended_at timestamptz,
  suspended_reason text,
  promotion_id uuid references public.subscription_promotions (id),
  price_overridden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint company_subscriptions_trial check (
    (trial_started_at is null and trial_ends_at is null) or (trial_started_at is not null and trial_ends_at > trial_started_at)),
  constraint company_subscriptions_period check (paid_through is null or current_period_start < paid_through),
  constraint company_subscriptions_complimentary check (complimentary or complimentary_until is null),
  constraint company_subscriptions_suspension check ((suspended_at is null) = (suspended_reason is null))
);
create index company_subscriptions_plan_idx on public.company_subscriptions (plan_id);
create index company_subscriptions_promotion_idx on public.company_subscriptions (promotion_id) where promotion_id is not null;
create index company_subscriptions_trial_user_idx on public.company_subscriptions (trial_granted_to) where trial_granted_to is not null;

create table public.subscription_promotion_redemptions (
  id uuid primary key default gen_random_uuid(),
  promotion_id uuid not null references public.subscription_promotions (id) on delete restrict,
  company_id uuid not null references public.companies (id) on delete restrict,
  redeemed_at timestamptz not null default now(),
  redeemed_by uuid,
  -- The terms accepted at redemption (prices and trial end before and after): never recomputed.
  terms jsonb not null,
  unique (promotion_id, company_id)
);
create index subscription_promotion_redemptions_company_idx on public.subscription_promotion_redemptions (company_id);

create table public.subscription_payments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected', 'cancelled', 'reversed')),
  billing_interval text not null check (billing_interval in ('month', 'year')),
  amount numeric(12,3) not null check (amount > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  method text not null check (method in ('bank_transfer', 'cash', 'cheque', 'other')),
  reference text check (length(reference) <= 120),
  paid_on date,
  client_request_id uuid,
  requested_by uuid,
  requested_at timestamptz not null default now(),
  confirmed_at timestamptz,
  confirmed_by uuid,
  period_start timestamptz,
  period_end timestamptz,
  previous_paid_through timestamptz,
  closed_at timestamptz,
  closed_by uuid,
  status_reason text check (length(status_reason) <= 1000),
  note text check (length(note) <= 1000),
  constraint subscription_payments_confirmation check (
    (status in ('confirmed', 'reversed')) = (confirmed_at is not null and period_start is not null and period_end > period_start)),
  constraint subscription_payments_closure check ((status in ('rejected', 'cancelled', 'reversed')) = (closed_at is not null)),
  unique (company_id, client_request_id)
);
create index subscription_payments_company_idx on public.subscription_payments (company_id, requested_at desc);
create unique index subscription_payments_one_pending on public.subscription_payments (company_id) where status = 'pending';
create index subscription_payments_confirmed_idx on public.subscription_payments (confirmed_at) where status = 'confirmed';

create table public.platform_company_notes (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  author_id uuid not null,
  body text not null check (length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index platform_company_notes_company_idx on public.platform_company_notes (company_id, created_at desc);

-- Actors and companies are plain ids so the journal outlives any user or company change.
create table public.platform_audit_events (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id uuid,
  action text not null check (action ~ '^[a-z_]+\.[a-z_]+$'),
  company_id uuid,
  target_type text,
  target_id text,
  previous jsonb,
  result jsonb,
  reason text check (length(reason) <= 1000)
);
create index platform_audit_events_company_idx on public.platform_audit_events (company_id, id desc) where company_id is not null;

alter table public.subscription_plans enable row level security;
alter table public.subscription_settings enable row level security;
alter table public.subscription_promotions enable row level security;
alter table public.company_subscriptions enable row level security;
alter table public.subscription_promotion_redemptions enable row level security;
alter table public.subscription_payments enable row level security;
alter table public.platform_company_notes enable row level security;
alter table public.platform_audit_events enable row level security;

-- ---------------------------------------------------------------------------------------------------------
-- 2. Append-only journal, notes and redemptions; payments are never deleted and frozen once settled.

create or replace function public.prevent_platform_record_change()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  raise exception 'Cet enregistrement est définitif.' using errcode = '55000', detail = 'invalid_state';
end;
$$;

create trigger trg_platform_audit_append_only before update or delete on public.platform_audit_events
  for each row execute function public.prevent_platform_record_change();
create trigger trg_platform_notes_append_only before update or delete on public.platform_company_notes
  for each row execute function public.prevent_platform_record_change();
create trigger trg_promotion_redemptions_append_only before update or delete on public.subscription_promotion_redemptions
  for each row execute function public.prevent_platform_record_change();

create or replace function public.guard_subscription_payment()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Un paiement d''abonnement ne peut pas être supprimé.' using errcode = '55000', detail = 'invalid_state';
  end if;
  if (new.company_id, new.billing_interval, new.amount, new.currency, new.requested_at, new.client_request_id)
     is distinct from (old.company_id, old.billing_interval, old.amount, old.currency, old.requested_at, old.client_request_id) then
    raise exception 'Le montant et la période d''un paiement d''abonnement ne se modifient pas.'
      using errcode = '55000', detail = 'invalid_state';
  end if;
  if old.status = 'pending' then
    return new;
  end if;
  -- Settled: only a confirmed payment can still be reversed, and the confirmation itself stays as it was.
  if not (old.status = 'confirmed' and new.status = 'reversed')
     or (new.method, new.reference, new.paid_on, new.confirmed_at, new.confirmed_by, new.period_start,
         new.period_end, new.previous_paid_through)
        is distinct from (old.method, old.reference, old.paid_on, old.confirmed_at, old.confirmed_by,
                          old.period_start, old.period_end, old.previous_paid_through) then
    raise exception 'Ce paiement d''abonnement est clôturé.' using errcode = '55000', detail = 'invalid_state';
  end if;
  return new;
end;
$$;

create trigger trg_subscription_payments_guard before update or delete on public.subscription_payments
  for each row execute function public.guard_subscription_payment();

-- ---------------------------------------------------------------------------------------------------------
-- 3. Lifecycle (D15.3, D15.4): status and access are always computed, never stored.

create or replace function public.subscription_status_at(s public.company_subscriptions, p_at timestamptz)
returns text
language sql
stable
set search_path = public, pg_temp
as $$
  select case
    when s.suspended_at is not null then 'suspended'
    when s.complimentary and (s.complimentary_until is null or s.complimentary_until > p_at) then 'complimentary'
    when s.paid_through > p_at then 'active'
    when s.cancelled_at is null and s.paid_through + make_interval(days => s.paid_grace_days) > p_at then 'past_due'
    when s.trial_ends_at + make_interval(days => case when s.cancelled_at is null then s.trial_grace_days else 0 end) > p_at
      then 'trialing'
    when s.cancelled_at is not null then 'cancelled'
    else 'expired'
  end
$$;

create or replace function public.subscription_access(p_status text)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select case when p_status in ('trialing', 'active', 'past_due', 'complimentary') then 'full' else 'read_only' end
$$;

-- Raises unless the company may write. Only requests made for a signed-in user are gated: migrations and
-- maintenance sessions (no JWT subject) are not.
create or replace function public.assert_company_writable(p_company uuid)
returns void
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_status text;
begin
  if (select auth.uid()) is null or p_company is null then
    return;
  end if;
  select public.subscription_status_at(s, now()) into v_status
  from public.company_subscriptions s where s.company_id = p_company;
  if public.subscription_access(coalesce(v_status, 'expired')) = 'full' then
    return;
  end if;
  if v_status = 'suspended' then
    raise exception 'L''accès de votre atelier est suspendu. Vos données restent consultables ; contactez le support Artissant-One.'
      using errcode = 'P0001', detail = 'subscription_suspended';
  end if;
  raise exception 'Votre abonnement n''est plus actif. Vos données restent consultables ; activez votre abonnement pour reprendre les opérations.'
    using errcode = 'P0001', detail = 'subscription_inactive';
end;
$$;

-- Used by the storage policy for acceptance evidence: the caller's own company only.
create or replace function public.current_company_writable()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((
    select public.subscription_access(public.subscription_status_at(s, now())) = 'full'
    from public.company_subscriptions s where s.company_id = public.current_company_id()), false)
$$;

create or replace function public.enforce_subscription_write()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row record;
  v_company uuid;
begin
  if (select auth.uid()) is null then
    return coalesce(new, old);
  end if;
  if tg_op = 'DELETE' then v_row := old; else v_row := new; end if;
  if tg_table_name = 'quote_lines' then
    select q.company_id into v_company from public.quotes q where q.id = v_row.quote_id;
  elsif tg_table_name = 'delivery_note_lines' then
    select d.company_id into v_company from public.delivery_notes d where d.id = v_row.delivery_note_id;
  else
    v_company := v_row.company_id;
  end if;
  perform public.assert_company_writable(v_company);
  return v_row;
end;
$$;

-- Every business table. Not gated (account management): companies, profiles, user_roles, member_invitations,
-- document_events (written only by gated or account-management functions), document_number_counters.
do $$
declare
  v_table text;
begin
  foreach v_table in array array[
    'customers', 'products', 'quotes', 'quote_lines', 'quote_revisions', 'quote_acceptances', 'quote_fulfilments',
    'invoices', 'invoice_lines', 'invoice_advance_allocations', 'payments', 'payment_corrections',
    'payment_collection_reversals', 'follow_ups', 'delivery_notes', 'delivery_note_lines'
  ] loop
    execute format(
      'create trigger trg_00_subscription_guard before insert or update or delete on public.%I
         for each row execute function public.enforce_subscription_write()', v_table);
  end loop;
end $$;

-- Acceptance evidence is business data: uploading it needs write access. Logos and stamps (company settings)
-- stay available.
drop policy if exists "acceptance evidence upload own company" on storage.objects;
create policy "acceptance evidence upload own company" on storage.objects for insert to authenticated
with check (
  bucket_id = 'acceptance-evidence'
  and (select public.current_member_role()) is not null
  and (storage.foldername(name))[1] = (select public.current_company_id())::text
  and (select public.current_company_writable())
);

-- ---------------------------------------------------------------------------------------------------------
-- 4. Audit helper and subscription initialisation (D15.5).

create or replace function public.platform_audit(
  p_action text, p_company uuid, p_target_type text, p_target_id text,
  p_previous jsonb, p_result jsonb, p_reason text
)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  insert into public.platform_audit_events (actor_id, action, company_id, target_type, target_id, previous, result, reason)
  values ((select auth.uid()), p_action, p_company, p_target_type, p_target_id, p_previous, p_result, nullif(btrim(p_reason), ''));
$$;

create or replace function public.subscription_snapshot(s public.company_subscriptions)
returns jsonb
language sql
stable
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'plan_id', s.plan_id, 'agreed_monthly_price', s.agreed_monthly_price, 'agreed_annual_price', s.agreed_annual_price,
    'billing_interval', s.billing_interval, 'trial_ends_at', s.trial_ends_at, 'paid_through', s.paid_through,
    'cancelled_at', s.cancelled_at, 'complimentary', s.complimentary, 'complimentary_until', s.complimentary_until,
    'suspended_at', s.suspended_at, 'promotion_id', s.promotion_id, 'status', public.subscription_status_at(s, now()))
$$;

create or replace function public.init_company_subscription()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_settings public.subscription_settings;
  v_plan public.subscription_plans;
  v_creator uuid := coalesce(new.owner_id, (select auth.uid()));
  v_trial boolean;
  v_sub public.company_subscriptions;
begin
  select * into v_settings from public.subscription_settings where id;
  select * into v_plan from public.subscription_plans where id = v_settings.default_plan_id;
  v_trial := v_settings.trial_enabled
    and not exists (select 1 from public.company_subscriptions s where s.trial_granted_to = v_creator);
  insert into public.company_subscriptions (
    company_id, plan_id, currency, agreed_monthly_price, agreed_annual_price, trial_started_at, trial_ends_at,
    trial_grace_days, paid_grace_days, trial_granted_to)
  values (
    new.id, v_plan.id, v_settings.currency, v_plan.monthly_price, v_plan.annual_price,
    case when v_trial then now() end, case when v_trial then now() + make_interval(days => v_settings.trial_days) end,
    v_settings.trial_grace_days, v_settings.paid_grace_days, case when v_trial then v_creator end)
  on conflict (company_id) do nothing
  returning * into v_sub;
  if v_sub.company_id is not null then
    perform public.platform_audit('subscription.created', new.id, 'subscription', new.id::text, null,
      public.subscription_snapshot(v_sub), case when v_trial then null else 'Sans période d''essai' end);
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 5. Initial commercial configuration (operator-editable, D15.2) and existing companies (D15.11).

insert into public.subscription_plans (code, name, description, monthly_price, annual_price, currency, sort_order)
values ('standard', 'Artissant-One Standard',
        'Devis, acomptes, factures, encaissements, relances et bons de livraison pour tout l''atelier.',
        49.000, 490.000, 'TND', 0);

insert into public.subscription_settings (default_plan_id)
select id from public.subscription_plans where code = 'standard';

insert into public.company_subscriptions (
  company_id, plan_id, currency, agreed_monthly_price, agreed_annual_price, trial_grace_days, paid_grace_days,
  complimentary, complimentary_reason)
select c.id, p.id, 'TND', p.monthly_price, p.annual_price, 0, 7, true,
       'Atelier existant avant l''activation des abonnements (QA / démo) : accès offert jusqu''à décision de l''opérateur.'
from public.companies c cross join public.subscription_plans p
where p.code = 'standard';

insert into public.platform_audit_events (action, company_id, target_type, target_id, result, reason)
select 'subscription.migrated', s.company_id, 'subscription', s.company_id::text, public.subscription_snapshot(s),
       s.complimentary_reason
from public.company_subscriptions s;

create trigger trg_companies_init_subscription after insert on public.companies
  for each row execute function public.init_company_subscription();

-- Helpers used inside the storage policy run with the caller's privileges.
grant execute on function public.current_company_writable() to authenticated;
