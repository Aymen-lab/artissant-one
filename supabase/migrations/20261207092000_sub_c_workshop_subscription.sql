-- Subscriptions C: what a workshop sees and can do about its own subscription (decision D15).
--
-- Every member can read the subscription of their own company. Owners and admins can declare a payment
-- ("Activer mon abonnement"), withdraw their pending declaration and redeem a promotion code. These functions
-- work in read-only states on purpose (renewal must stay possible), except during an administrative suspension.
-- Nothing here can change dates, status or agreed prices directly: amounts are always computed server-side.
--
-- Rollback note: drop the four functions below.

create or replace function public.subscription_member_context(p_manage boolean)
returns public.company_subscriptions
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_company uuid := public.current_company_id();
  v_role public.app_role := public.current_member_role();
  v_sub public.company_subscriptions;
begin
  if v_company is null or v_role is null then
    raise exception 'Accès réservé aux membres de l''atelier.' using errcode = '42501', detail = 'forbidden_role';
  end if;
  if p_manage and v_role not in ('owner', 'admin') then
    raise exception 'Seuls le propriétaire et les administrateurs gèrent l''abonnement.'
      using errcode = '42501', detail = 'forbidden_role';
  end if;
  if p_manage then
    select * into v_sub from public.company_subscriptions where company_id = v_company for update;
  else
    select * into v_sub from public.company_subscriptions where company_id = v_company;
  end if;
  if not found then
    raise exception 'Abonnement introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  return v_sub;
end;
$$;

create or replace function public.get_my_subscription()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_sub public.company_subscriptions := public.subscription_member_context(false);
  v_settings public.subscription_settings;
  v_now timestamptz := now();
  v_status text := public.subscription_status_at(v_sub, v_now);
  v_end timestamptz;
  v_days integer;
  v_notice jsonb;
begin
  select * into v_settings from public.subscription_settings where id;
  v_end := case v_status
    when 'trialing' then v_sub.trial_ends_at
    when 'active' then v_sub.paid_through
    when 'past_due' then v_sub.paid_through + make_interval(days => v_sub.paid_grace_days)
    when 'complimentary' then v_sub.complimentary_until
  end;
  v_days := case when v_end is not null then ceil(extract(epoch from v_end - v_now) / 86400)::int end;
  v_notice := case
    when v_status in ('expired', 'cancelled', 'suspended', 'past_due') then jsonb_build_object('kind', v_status, 'days_left', v_days)
    when v_days is not null and v_days <= (select max(d) from unnest(v_settings.reminder_days) d)
      then jsonb_build_object('kind', case v_status when 'trialing' then 'trial_ending' else 'renewal_due' end,
                              'days_left', v_days)
  end;
  return jsonb_build_object(
    'status', v_status,
    'access', public.subscription_access(v_status),
    'can_manage', public.current_member_role() in ('owner', 'admin'),
    'plan', (select jsonb_build_object('id', p.id, 'code', p.code, 'name', p.name, 'description', p.description,
                                       'entitlements', p.entitlements)
             from public.subscription_plans p where p.id = v_sub.plan_id),
    'currency', v_sub.currency,
    'agreed_monthly_price', v_sub.agreed_monthly_price,
    'agreed_annual_price', v_sub.agreed_annual_price,
    'billing_interval', v_sub.billing_interval,
    'trial_started_at', v_sub.trial_started_at,
    'trial_ends_at', v_sub.trial_ends_at,
    'paid_through', v_sub.paid_through,
    'current_period_start', v_sub.current_period_start,
    'grace_ends_at', case when v_status = 'past_due' then v_end end,
    'cancelled_at', v_sub.cancelled_at,
    'complimentary_until', v_sub.complimentary_until,
    'ends_at', v_end,
    'days_left', v_days,
    'notice', v_notice,
    'promotion', (select jsonb_build_object('code', pr.code, 'name', pr.name) from public.subscription_promotions pr
                  where pr.id = v_sub.promotion_id),
    'pending_payment', (select jsonb_build_object('id', sp.id, 'billing_interval', sp.billing_interval, 'amount', sp.amount,
                                                  'currency', sp.currency, 'method', sp.method, 'reference', sp.reference,
                                                  'paid_on', sp.paid_on, 'requested_at', sp.requested_at)
                        from public.subscription_payments sp
                        where sp.company_id = v_sub.company_id and sp.status = 'pending'),
    'payments', coalesce((select jsonb_agg(jsonb_build_object(
                            'id', sp.id, 'status', sp.status, 'billing_interval', sp.billing_interval, 'amount', sp.amount,
                            'currency', sp.currency, 'method', sp.method, 'reference', sp.reference,
                            'requested_at', sp.requested_at, 'confirmed_at', sp.confirmed_at,
                            'period_start', sp.period_start, 'period_end', sp.period_end) order by sp.requested_at desc)
                          from public.subscription_payments sp where sp.company_id = v_sub.company_id), '[]'),
    'payment_instructions', v_settings.payment_instructions,
    'payment_methods', to_jsonb(v_settings.payment_methods),
    'price_tax_treatment', v_settings.price_tax_treatment,
    'support_email', v_settings.support_email,
    'support_phone', v_settings.support_phone);
end;
$$;

-- "Activer mon abonnement": a declaration the operator confirms (D15.7). Allowed while read-only, refused
-- during a suspension. A retry with the same request id returns the first declaration.
create or replace function public.request_subscription_payment(
  p_interval text, p_method text, p_reference text default null, p_paid_on date default null,
  p_request_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_sub public.company_subscriptions := public.subscription_member_context(true);
  v_settings public.subscription_settings;
  v_existing public.subscription_payments;
  v_amount numeric;
  v_payment public.subscription_payments;
begin
  if p_request_id is not null then
    select * into v_existing from public.subscription_payments
    where company_id = v_sub.company_id and client_request_id = p_request_id;
    if found then
      return to_jsonb(v_existing) - 'note' - 'confirmed_by' - 'closed_by' - 'requested_by';
    end if;
  end if;
  if v_sub.suspended_at is not null then
    raise exception 'L''accès de votre atelier est suspendu : contactez le support Artissant-One.'
      using errcode = 'P0001', detail = 'subscription_suspended';
  end if;
  select * into v_settings from public.subscription_settings where id;
  if p_interval is null or p_interval not in ('month', 'year') then
    raise exception 'Choisissez une formule mensuelle ou annuelle.' using errcode = '22023', detail = 'invalid_state';
  end if;
  if p_method is null or not (p_method = any (v_settings.payment_methods)) then
    raise exception 'Ce moyen de paiement n''est pas proposé.' using errcode = '22023', detail = 'invalid_state';
  end if;
  if p_paid_on is not null and (p_paid_on > (now() at time zone 'Africa/Tunis')::date + 1 or p_paid_on < current_date - 90) then
    raise exception 'La date du paiement n''est pas valide.' using errcode = '22023', detail = 'invalid_state';
  end if;
  if exists (select 1 from public.subscription_payments where company_id = v_sub.company_id and status = 'pending') then
    raise exception 'Un paiement déclaré attend déjà la confirmation d''Artissant-One.'
      using errcode = '55000', detail = 'payment_request_pending';
  end if;
  v_amount := case p_interval when 'year' then v_sub.agreed_annual_price else v_sub.agreed_monthly_price end;
  if v_amount <= 0 then
    raise exception 'Aucun montant à régler pour cette formule : contactez le support.' using errcode = '55000', detail = 'invalid_state';
  end if;
  insert into public.subscription_payments (company_id, billing_interval, amount, currency, method, reference, paid_on,
                                            client_request_id, requested_by)
  values (v_sub.company_id, p_interval, v_amount, v_sub.currency, p_method, nullif(btrim(p_reference), ''), p_paid_on,
          p_request_id, (select auth.uid()))
  returning * into v_payment;
  perform public.platform_audit('payment.requested', v_sub.company_id, 'subscription_payment', v_payment.id::text,
    null, public.platform_payment_json(v_payment), null);
  return to_jsonb(v_payment) - 'note' - 'confirmed_by' - 'closed_by' - 'requested_by';
end;
$$;

create or replace function public.cancel_subscription_payment_request(p_payment_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_sub public.company_subscriptions := public.subscription_member_context(true);
  v_payment public.subscription_payments;
begin
  select * into v_payment from public.subscription_payments
  where id = p_payment_id and company_id = v_sub.company_id for update;
  if not found then
    raise exception 'Paiement introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  if v_payment.status <> 'pending' then
    raise exception 'Ce paiement n''est plus en attente.' using errcode = '55000', detail = 'payment_not_pending';
  end if;
  update public.subscription_payments
  set status = 'cancelled', closed_at = now(), closed_by = (select auth.uid()), status_reason = 'Retiré par l''atelier'
  where id = p_payment_id returning * into v_payment;
  perform public.platform_audit('payment.withdrawn', v_sub.company_id, 'subscription_payment', v_payment.id::text,
    null, public.platform_payment_json(v_payment), null);
end;
$$;

-- One promotion per workshop (D15.8). Unknown, inactive, out-of-window and wrong-plan codes get the same answer.
create or replace function public.redeem_subscription_promotion(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_sub public.company_subscriptions := public.subscription_member_context(true);
  v_promo public.subscription_promotions;
  v_status text := public.subscription_status_at(v_sub, now());
  v_after public.company_subscriptions;
  v_trial_bonus boolean;
begin
  if v_sub.suspended_at is not null then
    raise exception 'L''accès de votre atelier est suspendu : contactez le support Artissant-One.'
      using errcode = 'P0001', detail = 'subscription_suspended';
  end if;
  if v_sub.promotion_id is not null then
    raise exception 'Une offre est déjà appliquée à votre abonnement.' using errcode = '55000', detail = 'promotion_already_applied';
  end if;
  if exists (select 1 from public.subscription_payments where company_id = v_sub.company_id and status = 'pending') then
    raise exception 'Un paiement déclaré attend déjà : appliquez le code avant de déclarer le paiement.'
      using errcode = '55000', detail = 'payment_request_pending';
  end if;
  select * into v_promo from public.subscription_promotions
  where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found or not v_promo.active
     or (v_promo.valid_from is not null and v_promo.valid_from > now())
     or (v_promo.valid_until is not null and v_promo.valid_until <= now())
     or (v_promo.plan_id is not null and v_promo.plan_id <> v_sub.plan_id) then
    raise exception 'Ce code n''est pas valable.' using errcode = '22023', detail = 'promotion_invalid';
  end if;
  if v_promo.max_redemptions is not null and v_promo.redemption_count >= v_promo.max_redemptions then
    raise exception 'Cette offre n''est plus disponible.' using errcode = '55000', detail = 'promotion_exhausted';
  end if;
  v_trial_bonus := v_promo.trial_bonus_days is not null and v_status = 'trialing' and v_sub.paid_through is null;
  if v_promo.discount_percent is null and v_promo.discount_amount is null and not v_trial_bonus then
    raise exception 'Cette offre s''applique pendant la période d''essai uniquement.'
      using errcode = '55000', detail = 'promotion_invalid';
  end if;

  update public.company_subscriptions
  set agreed_monthly_price = case
        when v_promo.discount_percent is not null then round(agreed_monthly_price * (1 - v_promo.discount_percent / 100), 3)
        when v_promo.discount_amount is not null then greatest(agreed_monthly_price - v_promo.discount_amount, 0)
        else agreed_monthly_price end,
      agreed_annual_price = case
        when v_promo.discount_percent is not null then round(agreed_annual_price * (1 - v_promo.discount_percent / 100), 3)
        when v_promo.discount_amount is not null then greatest(agreed_annual_price - v_promo.discount_amount, 0)
        else agreed_annual_price end,
      trial_ends_at = case when v_trial_bonus then trial_ends_at + make_interval(days => v_promo.trial_bonus_days)
                           else trial_ends_at end,
      promotion_id = v_promo.id,
      updated_at = now()
  where company_id = v_sub.company_id returning * into v_after;
  update public.subscription_promotions set redemption_count = redemption_count + 1 where id = v_promo.id;
  insert into public.subscription_promotion_redemptions (promotion_id, company_id, redeemed_by, terms)
  values (v_promo.id, v_sub.company_id, (select auth.uid()),
          jsonb_build_object('before', public.subscription_snapshot(v_sub), 'after', public.subscription_snapshot(v_after),
                             'promotion', to_jsonb(v_promo) - 'redemption_count' - 'updated_at'));
  perform public.platform_audit('promotion.redeemed', v_sub.company_id, 'subscription_promotion', v_promo.id::text,
    public.subscription_snapshot(v_sub), public.subscription_snapshot(v_after), v_promo.code);
  return public.subscription_snapshot(v_after);
end;
$$;

grant execute on function
  public.get_my_subscription(),
  public.request_subscription_payment(text, text, text, date, uuid),
  public.cancel_subscription_payment_request(uuid),
  public.redeem_subscription_promotion(text)
  to authenticated;
