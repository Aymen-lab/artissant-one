-- Read-only overview of Beta accounts (scripts/supabase-beta.mjs accounts). No passwords or tokens.
select u.email,
       u.created_at,
       u.email_confirmed_at is not null as email_confirmed,
       u.last_sign_in_at,
       (select count(*) from auth.mfa_factors f where f.user_id = u.id and f.status = 'verified') as verified_mfa_factors,
       exists (select 1 from public.platform_admins a where a.user_id = u.id) as platform_admin,
       (select c.name from public.profiles p join public.companies c on c.id = p.company_id where p.id = u.id) as workshop
from auth.users u
order by u.created_at;
