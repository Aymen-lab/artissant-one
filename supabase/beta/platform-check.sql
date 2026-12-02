-- Read-only checks after the first platform actions (scripts/supabase-beta.mjs platform-check).
select
  (select count(*) from auth.mfa_factors f join auth.users u on u.id = f.user_id
     join public.platform_admins a on a.user_id = u.id where f.status = 'verified' and f.factor_type = 'totp') as admin_verified_totp,
  (select string_agg(email || coalesce(' used=' || (used_at is not null)::text, ''), ', ') from public.beta_admissions) as admissions,
  (select string_agg(action || ' / ' || coalesce(reason, ''), ', ' order by id) from public.platform_audit_events) as audit,
  (select registration_mode from public.subscription_settings where id) as registration_mode;
