-- Subscriptions B: platform administration (decision D15.10).
--
-- Platform administrators are listed in platform_admins, which no API role can read or write. Every platform
-- RPC calls assert_platform_admin(): membership AND an MFA session (JWT aal = aal2). The functions return
-- commercial and contact data only; none reads quotes, invoices, customers, payments or follow-ups of a
-- workshop. Every change is written to platform_audit_events with its reason.
--
-- Bootstrap of the first administrator: see MIGRATIONS_README.md ("Platform administrators").
--
-- Rollback note: drop the platform_* functions created here and the table platform_admins.

create table public.platform_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  granted_at timestamptz not null default now(),
  granted_by uuid,
  note text check (length(note) <= 500)
);
alter table public.platform_admins enable row level security;

-- ---------------------------------------------------------------------------------------------------------
-- Authorisation.

create or replace function public.assert_platform_admin()
returns uuid
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not exists (select 1 from public.platform_admins a where a.user_id = v_uid) then
    raise exception 'Accès réservé à l''administration de la plateforme.' using errcode = '42501', detail = 'forbidden_role';
  end if;
  if coalesce((select auth.jwt()) ->> 'aal', '') <> 'aal2' then
    raise exception 'Validez la vérification en deux étapes pour continuer.' using errcode = '42501', detail = 'mfa_required';
  end if;
  return v_uid;
end;
$$;

-- What the portal needs to decide between "access denied", "verify MFA" and the portal itself. A caller learns
-- only about themselves.
create or replace function public.platform_whoami()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'is_admin', exists (select 1 from public.platform_admins a where a.user_id = (select auth.uid())),
    'aal', coalesce((select auth.jwt()) ->> 'aal', 'aal1'))
$$;

create or replace function public.platform_require_reason(p_reason text)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
begin
  if length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Indiquez le motif de cette action.' using errcode = '22023', detail = 'reason_required';
  end if;
  return btrim(p_reason);
end;
$$;

-- Locks and returns a workshop's subscription.
create or replace function public.platform_lock_subscription(p_company uuid)
returns public.company_subscriptions
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_sub public.company_subscriptions;
begin
  select * into v_sub from public.company_subscriptions where company_id = p_company for update;
  if not found then
    raise exception 'Atelier introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  return v_sub;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- Read models.

create or replace function public.platform_list_workshops(p_search text default null, p_status text default null)
returns table (
  company_id uuid, name text, registered_at timestamptz, email text, phone text, owner_email text,
  plan_name text, status text, trial_ends_at timestamptz, paid_through timestamptz, billing_interval text,
  agreed_monthly_price numeric, agreed_annual_price numeric, currency text, cancelled boolean,
  pending_payment boolean, members integer
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.assert_platform_admin();
  return query
  select c.id, c.name, c.created_at, c.email, c.phone, u.email::text, p.name,
         public.subscription_status_at(s, now()), s.trial_ends_at, s.paid_through, s.billing_interval,
         s.agreed_monthly_price, s.agreed_annual_price, s.currency, s.cancelled_at is not null,
         exists (select 1 from public.subscription_payments sp where sp.company_id = c.id and sp.status = 'pending'),
         (select count(*)::int from public.user_roles ur where ur.company_id = c.id)
  from public.companies c
  join public.company_subscriptions s on s.company_id = c.id
  join public.subscription_plans p on p.id = s.plan_id
  left join auth.users u on u.id = c.owner_id
  where (p_search is null or c.name ilike '%' || p_search || '%' or c.email ilike '%' || p_search || '%'
         or u.email ilike '%' || p_search || '%' or c.phone ilike '%' || p_search || '%')
    and (p_status is null or public.subscription_status_at(s, now()) = p_status)
  order by c.created_at desc;
end;
$$;

create or replace function public.platform_payment_json(p public.subscription_payments)
returns jsonb
language sql
stable
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'id', p.id, 'company_id', p.company_id, 'status', p.status, 'billing_interval', p.billing_interval,
    'amount', p.amount, 'currency', p.currency, 'method', p.method, 'reference', p.reference, 'paid_on', p.paid_on,
    'requested_at', p.requested_at, 'confirmed_at', p.confirmed_at, 'period_start', p.period_start,
    'period_end', p.period_end, 'closed_at', p.closed_at, 'status_reason', p.status_reason, 'note', p.note,
    'requested_by_operator', p.requested_by is not null and exists (select 1 from public.platform_admins a where a.user_id = p.requested_by))
$$;

create or replace function public.platform_workshop(p_company uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_result jsonb;
begin
  perform public.assert_platform_admin();
  select jsonb_build_object(
    'company', jsonb_build_object('id', c.id, 'name', c.name, 'registered_at', c.created_at, 'email', c.email,
                                  'phone', c.phone, 'address', c.address, 'owner_email', u.email,
                                  'members', (select count(*) from public.user_roles ur where ur.company_id = c.id)),
    'subscription', to_jsonb(s) || jsonb_build_object('status', public.subscription_status_at(s, now()),
                                                       'plan_name', p.name, 'plan_code', p.code),
    'promotion', (select jsonb_build_object('code', pr.code, 'name', pr.name) from public.subscription_promotions pr
                  where pr.id = s.promotion_id),
    'payments', coalesce((select jsonb_agg(public.platform_payment_json(sp) order by sp.requested_at desc)
                          from public.subscription_payments sp where sp.company_id = c.id), '[]'),
    'notes', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'body', n.body, 'created_at', n.created_at,
                                                            'author_email', au.email) order by n.created_at desc)
                       from public.platform_company_notes n left join auth.users au on au.id = n.author_id
                       where n.company_id = c.id), '[]'),
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'occurred_at', e.occurred_at, 'action', e.action,
                                                             'reason', e.reason, 'actor_email', ae.email,
                                                             'previous', e.previous, 'result', e.result) order by e.id desc)
                        from public.platform_audit_events e left join auth.users ae on ae.id = e.actor_id
                        where e.company_id = c.id), '[]'))
  into v_result
  from public.companies c
  join public.company_subscriptions s on s.company_id = c.id
  join public.subscription_plans p on p.id = s.plan_id
  left join auth.users u on u.id = c.owner_id
  where c.id = p_company;
  if v_result is null then
    raise exception 'Atelier introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  return v_result;
end;
$$;

-- Metric definitions: decision D15.9 and MIGRATIONS_README.md.
create or replace function public.platform_dashboard()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := now();
  v_month_start timestamptz := date_trunc('month', v_now at time zone 'Africa/Tunis') at time zone 'Africa/Tunis';
  v_result jsonb;
begin
  perform public.assert_platform_admin();
  with subs as (
    select s.*, public.subscription_status_at(s, v_now) as status from public.company_subscriptions s
  ), current_paid as (
    select sp.company_id,
           sum(case when sp.billing_interval = 'year' then sp.amount / 12 else sp.amount end) as monthly
    from public.subscription_payments sp
    join subs on subs.company_id = sp.company_id
    where sp.status = 'confirmed' and sp.period_start <= v_now and sp.period_end > v_now
      and subs.status = 'active' and subs.cancelled_at is null
    group by sp.company_id
  ), trial_done as (
    select subs.company_id,
           exists (select 1 from public.subscription_payments sp
                   where sp.company_id = subs.company_id and sp.status = 'confirmed') as converted
    from subs where subs.trial_ends_at <= v_now
  )
  select jsonb_build_object(
    'as_of', v_now,
    'currency', (select currency from public.subscription_settings where id),
    'workshops', (select count(*) from subs),
    'active', (select count(*) from subs where status = 'active'),
    'past_due', (select count(*) from subs where status = 'past_due'),
    'trialing', (select count(*) from subs where status = 'trialing'),
    'trials_ending_14d', (select count(*) from subs where status = 'trialing' and trial_ends_at <= v_now + interval '14 days'),
    'expired', (select count(*) from subs where status = 'expired'),
    'cancelled', (select count(*) from subs where status = 'cancelled'),
    'suspended', (select count(*) from subs where status = 'suspended'),
    'complimentary', (select count(*) from subs where status = 'complimentary'),
    'pending_payments', (select count(*) from public.subscription_payments where status = 'pending'),
    'pending_amount', (select coalesce(sum(amount), 0) from public.subscription_payments where status = 'pending'),
    'mrr', (select round(coalesce(sum(monthly), 0), 3) from current_paid),
    'arr', (select round(coalesce(sum(monthly), 0) * 12, 3) from current_paid),
    'collected_month', (select coalesce(sum(amount), 0) from public.subscription_payments
                        where status = 'confirmed' and confirmed_at >= v_month_start),
    'collected_total', (select coalesce(sum(amount), 0) from public.subscription_payments where status = 'confirmed'),
    'trials_ended', (select count(*) from trial_done),
    'trials_converted', (select count(*) from trial_done where converted))
  into v_result;
  return v_result;
end;
$$;

create or replace function public.platform_list_payments(p_status text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.assert_platform_admin();
  return coalesce((
    select jsonb_agg(public.platform_payment_json(sp) || jsonb_build_object('company_name', c.name)
                     order by (sp.status = 'pending') desc, sp.requested_at desc)
    from public.subscription_payments sp join public.companies c on c.id = sp.company_id
    where p_status is null or sp.status = p_status), '[]');
end;
$$;

create or replace function public.platform_get_config()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.assert_platform_admin();
  return jsonb_build_object(
    'settings', (select to_jsonb(st) from public.subscription_settings st where st.id),
    'plans', coalesce((select jsonb_agg(to_jsonb(p) || jsonb_build_object(
                         'subscriptions', (select count(*) from public.company_subscriptions s where s.plan_id = p.id))
                       order by p.sort_order, p.name) from public.subscription_plans p), '[]'),
    'promotions', coalesce((select jsonb_agg(to_jsonb(pr) order by pr.created_at desc)
                            from public.subscription_promotions pr), '[]'));
end;
$$;

create or replace function public.platform_audit_log(p_limit integer default 100, p_before bigint default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.assert_platform_admin();
  return coalesce((
    select jsonb_agg(row order by (row ->> 'id')::bigint desc) from (
      select jsonb_build_object('id', e.id, 'occurred_at', e.occurred_at, 'action', e.action,
                                'actor_email', u.email, 'company_id', e.company_id, 'company_name', c.name,
                                'target_type', e.target_type, 'target_id', e.target_id,
                                'previous', e.previous, 'result', e.result, 'reason', e.reason) as row
      from public.platform_audit_events e
      left join auth.users u on u.id = e.actor_id
      left join public.companies c on c.id = e.company_id
      where p_before is null or e.id < p_before
      order by e.id desc
      limit least(greatest(coalesce(p_limit, 100), 1), 500)) rows), '[]');
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- Subscription actions. Each one locks the subscription, records previous and resulting terms and a reason.

create or replace function public.platform_extend_trial(p_company uuid, p_trial_ends_at timestamptz, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_reason text;
  v_before public.company_subscriptions;
  v_after public.company_subscriptions;
begin
  perform public.assert_platform_admin();
  v_reason := public.platform_require_reason(p_reason);
  v_before := public.platform_lock_subscription(p_company);
  if p_trial_ends_at is null or p_trial_ends_at <= now() or p_trial_ends_at > now() + interval '2 years' then
    raise exception 'La nouvelle fin d''essai doit être future (au plus 2 ans).' using errcode = '22023', detail = 'invalid_state';
  end if;
  if v_before.paid_through is not null then
    raise exception 'Cet atelier a déjà payé : prolongez son abonnement par un paiement ou un accès offert.'
      using errcode = '55000', detail = 'invalid_state';
  end if;
  update public.company_subscriptions
  set trial_started_at = coalesce(trial_started_at, now()), trial_ends_at = p_trial_ends_at, updated_at = now()
  where company_id = p_company returning * into v_after;
  perform public.platform_audit('trial.extended', p_company, 'subscription', p_company::text,
    public.subscription_snapshot(v_before), public.subscription_snapshot(v_after), v_reason);
  return public.subscription_snapshot(v_after);
end;
$$;

create or replace function public.platform_set_complimentary(
  p_company uuid, p_enabled boolean, p_until timestamptz, p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_reason text;
  v_before public.company_subscriptions;
  v_after public.company_subscriptions;
begin
  perform public.assert_platform_admin();
  v_reason := public.platform_require_reason(p_reason);
  v_before := public.platform_lock_subscription(p_company);
  if p_enabled and p_until is not null and p_until <= now() then
    raise exception 'La fin de l''accès offert doit être future.' using errcode = '22023', detail = 'invalid_state';
  end if;
  update public.company_subscriptions
  set complimentary = p_enabled,
      complimentary_until = case when p_enabled then p_until end,
      complimentary_reason = case when p_enabled then v_reason end,
      updated_at = now()
  where company_id = p_company returning * into v_after;
  perform public.platform_audit(case when p_enabled then 'complimentary.granted' else 'complimentary.ended' end,
    p_company, 'subscription', p_company::text, public.subscription_snapshot(v_before),
    public.subscription_snapshot(v_after), v_reason);
  return public.subscription_snapshot(v_after);
end;
$$;

-- An individual price applies to future payments only; confirmed payments keep their amount.
create or replace function public.platform_set_price(
  p_company uuid, p_monthly numeric, p_annual numeric, p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_reason text;
  v_before public.company_subscriptions;
  v_after public.company_subscriptions;
begin
  perform public.assert_platform_admin();
  v_reason := public.platform_require_reason(p_reason);
  v_before := public.platform_lock_subscription(p_company);
  if p_monthly is null or p_annual is null or p_monthly < 0 or p_annual < 0
     or p_monthly <> round(p_monthly, 3) or p_annual <> round(p_annual, 3) then
    raise exception 'Prix invalide (montant positif, 3 décimales au plus).' using errcode = '22023', detail = 'invalid_state';
  end if;
  update public.company_subscriptions
  set agreed_monthly_price = p_monthly, agreed_annual_price = p_annual, price_overridden = true, updated_at = now()
  where company_id = p_company returning * into v_after;
  perform public.platform_audit('price.overridden', p_company, 'subscription', p_company::text,
    public.subscription_snapshot(v_before), public.subscription_snapshot(v_after), v_reason);
  return public.subscription_snapshot(v_after);
end;
$$;

create or replace function public.platform_change_plan(
  p_company uuid, p_plan uuid, p_apply_plan_prices boolean, p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_reason text;
  v_plan public.subscription_plans;
  v_before public.company_subscriptions;
  v_after public.company_subscriptions;
begin
  perform public.assert_platform_admin();
  v_reason := public.platform_require_reason(p_reason);
  v_before := public.platform_lock_subscription(p_company);
  select * into v_plan from public.subscription_plans where id = p_plan;
  if not found then
    raise exception 'Formule introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  update public.company_subscriptions
  set plan_id = v_plan.id,
      agreed_monthly_price = case when p_apply_plan_prices then v_plan.monthly_price else agreed_monthly_price end,
      agreed_annual_price = case when p_apply_plan_prices then v_plan.annual_price else agreed_annual_price end,
      price_overridden = case when p_apply_plan_prices then false else price_overridden end,
      updated_at = now()
  where company_id = p_company returning * into v_after;
  perform public.platform_audit('plan.changed', p_company, 'subscription', p_company::text,
    public.subscription_snapshot(v_before), public.subscription_snapshot(v_after), v_reason);
  return public.subscription_snapshot(v_after);
end;
$$;

create or replace function public.platform_set_suspension(p_company uuid, p_suspended boolean, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_reason text;
  v_before public.company_subscriptions;
  v_after public.company_subscriptions;
begin
  perform public.assert_platform_admin();
  v_reason := public.platform_require_reason(p_reason);
  v_before := public.platform_lock_subscription(p_company);
  if p_suspended = (v_before.suspended_at is not null) then
    raise exception 'Aucun changement : l''accès est déjà dans cet état.' using errcode = '55000', detail = 'already_handled';
  end if;
  update public.company_subscriptions
  set suspended_at = case when p_suspended then now() end,
      suspended_reason = case when p_suspended then v_reason end,
      updated_at = now()
  where company_id = p_company returning * into v_after;
  perform public.platform_audit(case when p_suspended then 'access.suspended' else 'access.restored' end,
    p_company, 'subscription', p_company::text, public.subscription_snapshot(v_before),
    public.subscription_snapshot(v_after), v_reason);
  return public.subscription_snapshot(v_after);
end;
$$;

create or replace function public.platform_set_cancellation(p_company uuid, p_cancelled boolean, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_reason text;
  v_before public.company_subscriptions;
  v_after public.company_subscriptions;
begin
  perform public.assert_platform_admin();
  v_reason := public.platform_require_reason(p_reason);
  v_before := public.platform_lock_subscription(p_company);
  if p_cancelled = (v_before.cancelled_at is not null) then
    raise exception 'Aucun changement : l''abonnement est déjà dans cet état.' using errcode = '55000', detail = 'already_handled';
  end if;
  update public.company_subscriptions
  set cancelled_at = case when p_cancelled then now() end,
      cancel_reason = case when p_cancelled then v_reason end,
      updated_at = now()
  where company_id = p_company returning * into v_after;
  perform public.platform_audit(case when p_cancelled then 'subscription.cancelled' else 'subscription.resumed' end,
    p_company, 'subscription', p_company::text, public.subscription_snapshot(v_before),
    public.subscription_snapshot(v_after), v_reason);
  return public.subscription_snapshot(v_after);
end;
$$;

create or replace function public.platform_add_note(p_company uuid, p_body text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := public.assert_platform_admin();
  v_id uuid;
begin
  perform public.platform_lock_subscription(p_company);
  insert into public.platform_company_notes (company_id, author_id, body) values (p_company, v_uid, btrim(p_body))
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- Subscription payments (D15.6, D15.7). Lock order: subscription_payments row, then company_subscriptions row.

-- Applies a pending payment once. A payment already confirmed is returned unchanged (idempotent).
create or replace function public.apply_subscription_payment(p_payment uuid, p_actor uuid, p_note text)
returns public.subscription_payments
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_payment public.subscription_payments;
  v_sub public.company_subscriptions;
  v_now timestamptz := now();
  v_start timestamptz;
  v_end timestamptz;
begin
  select * into v_payment from public.subscription_payments where id = p_payment for update;
  if not found then
    raise exception 'Paiement introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  if v_payment.status = 'confirmed' then
    return v_payment;
  end if;
  if v_payment.status <> 'pending' then
    raise exception 'Ce paiement n''est plus en attente.' using errcode = '55000', detail = 'payment_not_pending';
  end if;
  v_sub := public.platform_lock_subscription(v_payment.company_id);

  if v_sub.paid_through + make_interval(days => v_sub.paid_grace_days) > v_now then
    v_start := v_sub.paid_through;      -- early renewal or payment within the grace period: no gap, no free days
  elsif v_sub.paid_through is null and v_sub.trial_ends_at > v_now then
    v_start := v_sub.trial_ends_at;     -- paid during the trial: the trial days are kept
  else
    v_start := v_now;                   -- renewal after expiry: a new period from the confirmation
  end if;
  v_end := v_start + case v_payment.billing_interval when 'year' then interval '1 year' else interval '1 month' end;

  update public.subscription_payments
  set status = 'confirmed', confirmed_at = v_now, confirmed_by = p_actor, period_start = v_start, period_end = v_end,
      previous_paid_through = v_sub.paid_through, note = coalesce(nullif(btrim(p_note), ''), note)
  where id = v_payment.id returning * into v_payment;
  update public.company_subscriptions
  set paid_through = v_end, current_period_start = v_start, billing_interval = v_payment.billing_interval,
      cancelled_at = null, cancel_reason = null, updated_at = v_now
  where company_id = v_payment.company_id;
  perform public.platform_audit('payment.confirmed', v_payment.company_id, 'subscription_payment', v_payment.id::text,
    public.subscription_snapshot(v_sub), public.platform_payment_json(v_payment), nullif(btrim(p_note), ''));
  return v_payment;
end;
$$;

create or replace function public.platform_confirm_payment(p_payment uuid, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := public.assert_platform_admin();
begin
  return public.platform_payment_json(public.apply_subscription_payment(p_payment, v_uid, p_note));
end;
$$;

-- Records a payment received outside the app and confirms it in the same transaction. A retry with the same
-- request id returns the first result.
create or replace function public.platform_record_payment(
  p_company uuid, p_interval text, p_amount numeric, p_method text, p_reference text, p_paid_on date,
  p_note text, p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := public.assert_platform_admin();
  v_sub public.company_subscriptions;
  v_existing public.subscription_payments;
  v_agreed numeric;
  v_id uuid;
begin
  if p_request_id is null then
    raise exception 'Identifiant de requête manquant.' using errcode = '22023', detail = 'invalid_state';
  end if;
  select * into v_existing from public.subscription_payments
  where company_id = p_company and client_request_id = p_request_id;
  if found then
    return public.platform_payment_json(v_existing);
  end if;
  v_sub := public.platform_lock_subscription(p_company);
  if p_interval not in ('month', 'year') or p_method not in ('bank_transfer', 'cash', 'cheque', 'other') then
    raise exception 'Période ou moyen de paiement invalide.' using errcode = '22023', detail = 'invalid_state';
  end if;
  v_agreed := case p_interval when 'year' then v_sub.agreed_annual_price else v_sub.agreed_monthly_price end;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 3) then
    raise exception 'Montant invalide (positif, 3 décimales au plus).' using errcode = '22023', detail = 'invalid_state';
  end if;
  if p_amount <> v_agreed and length(btrim(coalesce(p_note, ''))) < 3 then
    raise exception 'Le montant diffère du prix convenu : indiquez le motif dans la note.'
      using errcode = '22023', detail = 'reason_required';
  end if;
  if exists (select 1 from public.subscription_payments where company_id = p_company and status = 'pending') then
    raise exception 'Un paiement déclaré attend déjà : confirmez-le ou refusez-le d''abord.'
      using errcode = '55000', detail = 'payment_request_pending';
  end if;
  insert into public.subscription_payments (company_id, billing_interval, amount, currency, method, reference, paid_on,
                                            client_request_id, requested_by)
  values (p_company, p_interval, p_amount, v_sub.currency, p_method, nullif(btrim(p_reference), ''), p_paid_on,
          p_request_id, v_uid)
  returning id into v_id;
  return public.platform_payment_json(public.apply_subscription_payment(v_id, v_uid, p_note));
end;
$$;

create or replace function public.platform_reject_payment(p_payment uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := public.assert_platform_admin();
  v_reason text := public.platform_require_reason(p_reason);
  v_payment public.subscription_payments;
begin
  select * into v_payment from public.subscription_payments where id = p_payment for update;
  if not found then
    raise exception 'Paiement introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  if v_payment.status <> 'pending' then
    raise exception 'Ce paiement n''est plus en attente.' using errcode = '55000', detail = 'payment_not_pending';
  end if;
  update public.subscription_payments
  set status = 'rejected', closed_at = now(), closed_by = v_uid, status_reason = v_reason
  where id = p_payment returning * into v_payment;
  perform public.platform_audit('payment.rejected', v_payment.company_id, 'subscription_payment', v_payment.id::text,
    null, public.platform_payment_json(v_payment), v_reason);
  return public.platform_payment_json(v_payment);
end;
$$;

-- Financial correction: only the latest confirmed payment can be reversed; the previous paid-through date
-- comes back. Reversing an older one first requires reversing the later ones.
create or replace function public.platform_reverse_payment(p_payment uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := public.assert_platform_admin();
  v_reason text := public.platform_require_reason(p_reason);
  v_payment public.subscription_payments;
  v_before public.company_subscriptions;
  v_after public.company_subscriptions;
begin
  select * into v_payment from public.subscription_payments where id = p_payment for update;
  if not found then
    raise exception 'Paiement introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  if v_payment.status <> 'confirmed' then
    raise exception 'Seul un paiement confirmé peut être corrigé.' using errcode = '55000', detail = 'invalid_state';
  end if;
  v_before := public.platform_lock_subscription(v_payment.company_id);
  if v_before.paid_through is distinct from v_payment.period_end
     or exists (select 1 from public.subscription_payments sp
                where sp.company_id = v_payment.company_id and sp.status = 'confirmed'
                  and sp.confirmed_at > v_payment.confirmed_at) then
    raise exception 'Corrigez d''abord le paiement le plus récent.' using errcode = '55000', detail = 'invalid_state';
  end if;
  update public.subscription_payments
  set status = 'reversed', closed_at = now(), closed_by = v_uid, status_reason = v_reason
  where id = p_payment returning * into v_payment;
  update public.company_subscriptions
  set paid_through = v_payment.previous_paid_through,
      current_period_start = case when v_payment.previous_paid_through is null then null else (
        select max(sp.period_start) from public.subscription_payments sp
        where sp.company_id = v_payment.company_id and sp.status = 'confirmed') end,
      updated_at = now()
  where company_id = v_payment.company_id returning * into v_after;
  perform public.platform_audit('payment.reversed', v_payment.company_id, 'subscription_payment', v_payment.id::text,
    public.subscription_snapshot(v_before), public.subscription_snapshot(v_after), v_reason);
  return public.platform_payment_json(v_payment);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- Commercial configuration. Changes apply to new registrations; existing agreements keep their snapshot.

create or replace function public.platform_update_settings(p_settings jsonb, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := public.assert_platform_admin();
  v_reason text := public.platform_require_reason(p_reason);
  v_before public.subscription_settings;
  v_after public.subscription_settings;
  v_days integer[];
begin
  select * into v_before from public.subscription_settings where id for update;
  if p_settings ? 'reminder_days' then
    select array_agg(distinct d order by d desc) into v_days
    from jsonb_array_elements_text(p_settings -> 'reminder_days') d(x), lateral (select x::int) v(d);
  end if;
  if p_settings ? 'default_plan_id' and not exists (
       select 1 from public.subscription_plans where id = (p_settings ->> 'default_plan_id')::uuid and available) then
    raise exception 'La formule par défaut doit exister et être disponible.' using errcode = '22023', detail = 'invalid_state';
  end if;
  update public.subscription_settings set
    trial_enabled = coalesce((p_settings ->> 'trial_enabled')::boolean, trial_enabled),
    trial_days = coalesce((p_settings ->> 'trial_days')::int, trial_days),
    trial_grace_days = coalesce((p_settings ->> 'trial_grace_days')::int, trial_grace_days),
    paid_grace_days = coalesce((p_settings ->> 'paid_grace_days')::int, paid_grace_days),
    default_plan_id = coalesce((p_settings ->> 'default_plan_id')::uuid, default_plan_id),
    reminder_days = coalesce(v_days, reminder_days),
    payment_methods = coalesce((select array_agg(x) from jsonb_array_elements_text(p_settings -> 'payment_methods') x),
                               payment_methods),
    price_tax_treatment = case when p_settings ? 'price_tax_treatment' then nullif(p_settings ->> 'price_tax_treatment', '')
                               else price_tax_treatment end,
    payment_instructions = case when p_settings ? 'payment_instructions'
                                then nullif(btrim(p_settings ->> 'payment_instructions'), '') else payment_instructions end,
    support_email = case when p_settings ? 'support_email' then nullif(btrim(p_settings ->> 'support_email'), '')
                         else support_email end,
    support_phone = case when p_settings ? 'support_phone' then nullif(btrim(p_settings ->> 'support_phone'), '')
                         else support_phone end,
    updated_at = now(), updated_by = v_uid
  where id returning * into v_after;
  perform public.platform_audit('settings.updated', null, 'subscription_settings', 'global',
    to_jsonb(v_before) - 'updated_at' - 'updated_by', to_jsonb(v_after) - 'updated_at' - 'updated_by', v_reason);
  return to_jsonb(v_after);
exception
  when invalid_text_representation or check_violation or numeric_value_out_of_range then
    raise exception 'Paramètres invalides : vérifiez les durées, les jours de rappel, les moyens de paiement et le contact.'
      using errcode = '22023', detail = 'invalid_state';
end;
$$;

create or replace function public.platform_save_plan(
  p_id uuid, p_code text, p_name text, p_description text, p_monthly_price numeric, p_annual_price numeric,
  p_available boolean, p_entitlements jsonb, p_sort_order integer, p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_reason text;
  v_before public.subscription_plans;
  v_after public.subscription_plans;
begin
  perform public.assert_platform_admin();
  v_reason := public.platform_require_reason(p_reason);
  if p_monthly_price <> round(p_monthly_price, 3) or p_annual_price <> round(p_annual_price, 3) then
    raise exception 'Prix invalide (3 décimales au plus).' using errcode = '22023', detail = 'invalid_state';
  end if;
  if p_id is null then
    insert into public.subscription_plans (code, name, description, monthly_price, annual_price, currency, available,
                                           entitlements, sort_order)
    values (lower(btrim(p_code)), btrim(p_name), nullif(btrim(p_description), ''), p_monthly_price, p_annual_price,
            (select currency from public.subscription_settings where id), coalesce(p_available, true),
            coalesce(p_entitlements, '{}'), coalesce(p_sort_order, 0))
    returning * into v_after;
  else
    select * into v_before from public.subscription_plans where id = p_id for update;
    if not found then
      raise exception 'Formule introuvable.' using errcode = 'P0002', detail = 'not_found';
    end if;
    if not coalesce(p_available, true)
       and exists (select 1 from public.subscription_settings where id and default_plan_id = p_id) then
      raise exception 'La formule par défaut doit rester disponible.' using errcode = '55000', detail = 'invalid_state';
    end if;
    update public.subscription_plans
    set name = btrim(p_name), description = nullif(btrim(p_description), ''), monthly_price = p_monthly_price,
        annual_price = p_annual_price, available = coalesce(p_available, available),
        entitlements = coalesce(p_entitlements, entitlements), sort_order = coalesce(p_sort_order, sort_order),
        updated_at = now()
    where id = p_id returning * into v_after;
  end if;
  perform public.platform_audit(case when p_id is null then 'plan.created' else 'plan.updated' end, null,
    'subscription_plan', v_after.id::text, to_jsonb(v_before) - 'updated_at', to_jsonb(v_after) - 'updated_at', v_reason);
  return v_after.id;
exception
  when unique_violation then
    raise exception 'Ce code de formule existe déjà.' using errcode = '23505', detail = 'invalid_state';
  when check_violation or not_null_violation then
    raise exception 'Formule invalide : code (minuscules, chiffres, - ou _), nom et prix positifs requis.'
      using errcode = '22023', detail = 'invalid_state';
end;
$$;

create or replace function public.platform_save_promotion(
  p_id uuid, p_code text, p_name text, p_discount_percent numeric, p_discount_amount numeric,
  p_trial_bonus_days integer, p_plan_id uuid, p_valid_from timestamptz, p_valid_until timestamptz,
  p_max_redemptions integer, p_active boolean, p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_reason text;
  v_before public.subscription_promotions;
  v_after public.subscription_promotions;
begin
  perform public.assert_platform_admin();
  v_reason := public.platform_require_reason(p_reason);
  if p_id is null then
    insert into public.subscription_promotions (code, name, discount_percent, discount_amount, trial_bonus_days, plan_id,
                                                valid_from, valid_until, max_redemptions, active)
    values (upper(btrim(p_code)), btrim(p_name), p_discount_percent, p_discount_amount, p_trial_bonus_days, p_plan_id,
            p_valid_from, p_valid_until, p_max_redemptions, coalesce(p_active, true))
    returning * into v_after;
  else
    select * into v_before from public.subscription_promotions where id = p_id for update;
    if not found then
      raise exception 'Promotion introuvable.' using errcode = 'P0002', detail = 'not_found';
    end if;
    -- Redeemed terms are already stored on each workshop: editing a promotion only affects later redemptions.
    update public.subscription_promotions
    set code = case when redemption_count = 0 then upper(btrim(p_code)) else code end,
        name = btrim(p_name), discount_percent = p_discount_percent, discount_amount = p_discount_amount,
        trial_bonus_days = p_trial_bonus_days, plan_id = p_plan_id, valid_from = p_valid_from,
        valid_until = p_valid_until, max_redemptions = p_max_redemptions, active = coalesce(p_active, active),
        updated_at = now()
    where id = p_id returning * into v_after;
  end if;
  perform public.platform_audit(case when p_id is null then 'promotion.created' else 'promotion.updated' end, null,
    'subscription_promotion', v_after.id::text, to_jsonb(v_before) - 'updated_at', to_jsonb(v_after) - 'updated_at',
    v_reason);
  return v_after.id;
exception
  when unique_violation then
    raise exception 'Ce code promotionnel existe déjà.' using errcode = '23505', detail = 'invalid_state';
  when check_violation or not_null_violation or foreign_key_violation then
    raise exception 'Promotion invalide : un code (A-Z, 0-9, - ou _), un avantage, une remise unique et une période cohérente sont requis.'
      using errcode = '22023', detail = 'invalid_state';
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- Platform administrators. The first one is bootstrapped in SQL (no client path can create it).

create or replace function public.platform_list_admins()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.assert_platform_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('user_id', a.user_id, 'email', u.email, 'granted_at', a.granted_at,
                                                       'mfa', exists (select 1 from auth.mfa_factors f
                                                                      where f.user_id = a.user_id and f.status = 'verified'))
                                    order by a.granted_at)
                   from public.platform_admins a join auth.users u on u.id = a.user_id), '[]');
end;
$$;

create or replace function public.platform_grant_admin(p_email text, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := public.assert_platform_admin();
  v_reason text := public.platform_require_reason(p_reason);
  v_target uuid;
begin
  select id into v_target from auth.users where lower(email) = lower(btrim(p_email)) and email_confirmed_at is not null;
  if v_target is null then
    raise exception 'Aucun compte confirmé avec cette adresse.' using errcode = 'P0002', detail = 'not_found';
  end if;
  insert into public.platform_admins (user_id, granted_by, note) values (v_target, v_uid, v_reason)
  on conflict (user_id) do nothing;
  if found then
    perform public.platform_audit('admin.granted', null, 'platform_admin', v_target::text, null, null, v_reason);
  end if;
  return v_target;
end;
$$;

create or replace function public.platform_revoke_admin(p_user uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := public.assert_platform_admin();
  v_reason text := public.platform_require_reason(p_reason);
begin
  if p_user = v_uid then
    raise exception 'Vous ne pouvez pas retirer votre propre accès.' using errcode = '55000', detail = 'invalid_state';
  end if;
  delete from public.platform_admins where user_id = p_user;
  if found then
    perform public.platform_audit('admin.revoked', null, 'platform_admin', p_user::text, null, null, v_reason);
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- Exposed platform RPCs (each asserts the platform role itself).

do $$
declare
  v_name text;
  v_fn regprocedure;
begin
  foreach v_name in array array[
    'platform_whoami', 'platform_list_workshops', 'platform_workshop', 'platform_dashboard', 'platform_list_payments',
    'platform_get_config', 'platform_audit_log', 'platform_extend_trial', 'platform_set_complimentary',
    'platform_set_price', 'platform_change_plan', 'platform_set_suspension', 'platform_set_cancellation',
    'platform_add_note', 'platform_confirm_payment', 'platform_record_payment', 'platform_reject_payment',
    'platform_reverse_payment', 'platform_update_settings', 'platform_save_plan', 'platform_save_promotion',
    'platform_list_admins', 'platform_grant_admin', 'platform_revoke_admin'
  ] loop
    for v_fn in select p.oid::regprocedure from pg_proc p
                where p.pronamespace = 'public'::regnamespace and p.proname = v_name loop
      execute format('grant execute on function %s to authenticated', v_fn);
    end loop;
  end loop;
end $$;
