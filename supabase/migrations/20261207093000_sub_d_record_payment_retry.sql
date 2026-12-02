-- Subscriptions D: a retried operator recording delivered twice at the same moment returns the first payment.
--
-- platform_record_payment looked up its request id before locking the subscription, so two simultaneous
-- deliveries of one retry could both miss it and the second failed on the unique key instead of returning the
-- first payment (found by scripts/concurrency-check.mjs, scenario 12). The subscription row is now locked
-- before the lookup. The function is otherwise unchanged.
--
-- Rollback note: restore platform_record_payment from 20261207091000_sub_b_platform_admin.sql.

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
  -- Lock first: a concurrent delivery of the same request waits here, then finds the first payment.
  v_sub := public.platform_lock_subscription(p_company);
  select * into v_existing from public.subscription_payments
  where company_id = p_company and client_request_id = p_request_id;
  if found then
    return public.platform_payment_json(v_existing);
  end if;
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
