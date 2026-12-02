# Artissant-One Beta: deployment and operations

Beta is the hosted environment for **controlled demonstrations and synthetic-data testing**. It is built from the
migration history only and becomes production later, without data migration or architecture change.

> **Real customer data is not allowed on Beta yet.** Blockers, all of which must be closed first: platform
> backups and a successful restore drill; custom SMTP (deliverable confirmation and recovery e-mail to any
> address); leaked-password protection (Supabase Pro); legal documents (privacy policy, terms, data-processing
> agreement); a security review of the hosted deployment. Use only invented companies, customers and amounts.

## 1. Architecture and cost

| Layer                 | Service (plan)                                                                          | Recurring cost |
| --------------------- | --------------------------------------------------------------------------------------- | -------------- |
| Application           | Cloudflare Workers Free, `artissant-one-beta.<subdomain>.workers.dev`                   | 0              |
| Database/Auth/Storage | Supabase Free, project `artissant-one-beta`, Frankfurt (eu-central-1), own organization | 0              |
| QA                    | Supabase project `artissant-one-test` (unchanged)                                       | 0              |
| E-mail                | Supabase default SMTP (deferred: Resend + custom domain)                                | 0              |
| Backup                | Manual GitHub Actions dump (prepared, not scheduled)                                    | 0              |

SSR runs on the Worker (TanStack Start, Nitro preset `cloudflare-module`). The browser talks to Supabase directly
with the publishable key; RLS and `SECURITY DEFINER` RPCs enforce every rule. There are no server functions and no
secret on the Worker.

Free-tier limits that matter (verify on the vendor pages before relying on them):

- Workers Free: 100,000 requests/day and **10 ms CPU per request**. Measured values: section 9.
- Supabase Free: 500 MB database, 1 GB storage, no backups, **paused after 7 days without activity** (resume in
  the dashboard), at most 2 active free projects per organization.
- Default SMTP: delivers only to members of the Supabase organization, a few messages per hour. Demo accounts for
  other people: invite their address to the organization, or create the user in Authentication › Users.

Upgrade path, in place, no data migration: Supabase Pro (about $25/month: daily backups, no pausing, leaked-password
protection, custom SMTP-friendly limits) and Workers Paid (about $5/month: 30 s CPU limit) if the measured CPU time
approaches 10 ms. A custom domain and Resend are configuration changes (site URL, redirect list, SMTP settings).

## 2. Environments and guards

`supabase/environments.json` names `test` (QA), `beta` and `obsolete`. The obsolete project
`srvsmcmgcbbigvfnsdjd` is never a target and is neither modified nor deleted by any tool.

| Tool                                                                                                                            | Allowed target    | Refuses                                                     |
| ------------------------------------------------------------------------------------------------------------------------------- | ----------------- | ----------------------------------------------------------- |
| `scripts/supabase-test.mjs`, `pgtap.mjs`, `concurrency-check.mjs`, `qa-subscription-fixtures.mjs`, Playwright, `vite --mode qa` | QA                | Beta, obsolete                                              |
| `scripts/supabase-beta.mjs`, `deploy-beta.mjs`, `vite --mode beta`                                                              | Beta              | QA, obsolete                                                |
| `scripts/schema-fingerprint.mjs`                                                                                                | reads QA and Beta | obsolete                                                    |
| any `vite build`                                                                                                                | —                 | `VITE_*` values that look like a secret or service-role key |

Seeds, fixtures and pgTAP never run on Beta: those tools only accept the QA ref. `supabase-beta.mjs` has no seed
command and never changes the CLI link.

## 3. One-time setup (operator)

1. **Supabase organization and project.** supabase.com › New organization "Artissant-One Production" (Free) ›
   New project `artissant-one-beta`, region Frankfurt, strong generated DB password.
   Store the password: `cortex secret store artissant_beta_db_password`.
   Done on 2026-12-02: organization `jowirtdnyouemfulasff`, project `lxnqqqcrygyefctqtkyw`, created with the
   logged-in Supabase CLI (`supabase orgs create`, `supabase projects create`). The Free limit is two active
   projects per person across all organizations; the obsolete project was paused to make room.
2. **No extra Supabase token.** Every Supabase step uses the existing CLI login (`supabase login`) plus the DB
   password; Auth settings go through `supabase config push`.
3. **Cloudflare.** dash.cloudflare.com sign-up (Free), Workers & Pages › choose the `workers.dev` subdomain, then
   `npx wrangler login` on the operator machine (no API token needed; `CLOUDFLARE_API_TOKEN` also works).
4. Put the Beta ref in `supabase/environments.json` (`beta.projectRef`) and the Worker origin in `beta.siteUrl`
   (`https://artissant-one-beta.<subdomain>.workers.dev`).
5. `.env.beta.local` (git-ignored) holds the Beta URL, ref and publishable key. Never put a secret key there.
6. **Legacy API keys off.** Project Settings › API Keys › Legacy API keys › Disable. The app uses only the
   publishable key; the legacy `service_role` JWT bypasses RLS and must not stay usable.

## 4. Database from migrations

```bash
M="--map artissant_beta_db_password=SUPABASE_BETA_DB_PASSWORD"
cortex secret run $M -- node scripts/supabase-beta.mjs push --dry-run          # lists every migration
cortex secret run $M -- node scripts/supabase-beta.mjs push --confirm=<beta-ref> # clean tree, pushed commit
cortex secret run $M -- node scripts/supabase-beta.mjs verify                   # 0 users, invitation mode
cortex secret run --map artissant_test_db_password=SUPABASE_TEST_DB_PASSWORD $M -- node scripts/schema-fingerprint.mjs
node scripts/supabase-beta.mjs types --check                                    # Beta API = fresh QA API
```

Then the Security and Performance Advisors of the Beta project (`supabase db advisors --remote=<beta-ref>`).
Expected findings are the same as on QA (intentional `SECURITY DEFINER` RPCs, tables with RLS and no policy,
INFO notices on an empty database, leaked-password protection on Free).

## 5. Auth settings (provider-side)

`scripts/supabase-auth-config.mjs` uses the CLI login: `supabase config diff/push --workdir supabase/env/<env>`
against that environment's ref only. Each file declares only the settings it manages; everything else on the
project is left unchanged. Without `--apply` it only previews.

```bash
node scripts/supabase-auth-config.mjs --env=qa --apply     # password policy only
node scripts/supabase-auth-config.mjs --env=beta --apply   # takes the site URL from environments.json
```

| Setting                                           | Beta                                                                                                                                                                                                                  | QA        |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| Minimum password length / required characters     | 10, letters and digits                                                                                                                                                                                                | same      |
| Site URL, redirect allow-list                     | `beta.siteUrl`, `beta.siteUrl/**`                                                                                                                                                                                     | unchanged |
| Confirm e-mail, secure e-mail change              | on                                                                                                                                                                                                                    | unchanged |
| E-mail link validity                              | 3600 s                                                                                                                                                                                                                | unchanged |
| Google, anonymous sign-ins                        | off                                                                                                                                                                                                                   | unchanged |
| TOTP MFA (platform administrators)                | enroll + verify on                                                                                                                                                                                                    | unchanged |
| Templates (confirmation, recovery, e-mail change) | French files ready in `supabase/env/beta/supabase/templates/`; **not applied**: Supabase refuses template changes on Free with the default e-mail provider (`entitlement_required`). Apply together with custom SMTP. | unchanged |
| Leaked-password protection                        | not available on Free (blocker for real data)                                                                                                                                                                         | —         |

The UI applies the same password rule (`src/features/auth/password.ts`) only to answer early in French.
Password recovery: "Mot de passe oublié ?" on the sign-in page always shows the same message;
the e-mail link opens `/reset-password`, which works only in the browser that requested it (PKCE) and only for
that recovery session. Google sign-in is hidden unless `VITE_AUTH_GOOGLE=1` is set at build time.

## 6. Release and rollback

```bash
git push                                   # deploy only pushed commits
node scripts/deploy-beta.mjs --dry-run     # build + bundle checks, nothing uploaded
node scripts/deploy-beta.mjs deploy        # after `npx wrangler login`
```

Order for a release with migrations: QA push + pgTAP + e2e → commit + push → Beta `push --confirm` → fingerprint →
deploy. Migrations must stay backward compatible with the previous app version for the minutes between the two.

The deploy refuses a dirty tree or an unpushed commit, builds with `--mode beta`, fails if the bundle references QA
or the obsolete project, lacks the Beta ref or contains a secret-looking key, and tags the Worker version with
the commit. Rollback of the application:

```bash
... -- node scripts/deploy-beta.mjs versions
... -- node scripts/deploy-beta.mjs rollback <version-id>
```

Database changes are not rolled back automatically: write a forward migration (each migration carries a
rollback note).

## 7. Platform administrator and beta access

1. The administrator signs up on Beta and confirms the e-mail (no workshop is needed for platform access).
2. The project owner bootstraps the role (done for the owner on 2026-12-02):
   ```bash
   cortex secret run --map artissant_beta_db_password=SUPABASE_BETA_DB_PASSWORD -- node scripts/supabase-beta.mjs bootstrap-admin --email=<operator e-mail> --confirm=<beta-ref>
   cortex secret run --map artissant_beta_db_password=SUPABASE_BETA_DB_PASSWORD -- node scripts/supabase-beta.mjs accounts   # read-only check
   ```
   Equivalent SQL in the Beta SQL editor:
   ```sql
   insert into public.platform_admins (user_id, note)
   select id, 'Initial platform administrator' from auth.users
   where email = '<operator e-mail>' and email_confirmed_at is not null;
   ```
3. `/platform`: enrol the authenticator app (TOTP) and verify a code.
4. Plateforme › Paramètres › Accès bêta: admit each demonstration address (reason required, audited). Only admitted,
   confirmed addresses can create a workshop; others see the "bêta sur invitation" message after sign-up.

**Lost authenticator** (only administrator): the project owner removes the factor in the SQL editor, the
administrator enrols a new one at the next `/platform` visit. Record the reason in the incident log.

```sql
delete from auth.mfa_factors where user_id = (select id from auth.users where email = '<operator e-mail>');
```

## 8. Backup and restore (prepared, not active)

`.github/workflows/beta-backup.yml` runs only on manual start (no schedule): `pg_dump` of `public`, `auth` and
`storage` metadata, encrypted with `BACKUP_PASSPHRASE`, kept 7 days as a workflow artifact. Repository secrets
needed: `BETA_DB_URL` (session pooler URI) and `BACKUP_PASSPHRASE`. Files in Storage buckets are not included.

Restore drill (before real data): create a scratch Free project in the Beta organization, download and decrypt
the artifact (`gpg -d`), `pg_restore --no-owner --dbname=<scratch session URI> <file>.dump`, run
`supabase/beta/verify.sql` against it, then delete the scratch project. Never restore into the live project or QA.

## 9. Monitoring and CPU budget

- Cloudflare dashboard › Workers › `artissant-one-beta` › Logs / Metrics: requests, errors, **CPU time per
  request** (Workers Logs are enabled in the build; kept 3 days on Free). `npx wrangler tail artissant-one-beta`
  streams live logs.
- Supabase dashboard: API and Auth logs (1 day on Free), Advisors after each migration, database size vs 500 MB.
- Weekly during the beta: Workers error rate and CPU p99, Supabase usage page, Auth logs for repeated failures.
- Measured SSR CPU time (2026-12-02, version `071a9bd3`, 73 sampled requests over 8 server-rendered routes, via
  `npx wrangler tail artissant-one-beta --format json`): median 6 ms, p75 9 ms, p90 11 ms, p99 20 ms, one cold
  start 127 ms; 15 % above the nominal 10 ms, all with outcome `ok`. The Free plan holds for demonstrations;
  headroom is small. Move to Workers Paid if `exceededCpu` outcomes or 1102 errors appear in the logs.

## 10. Incident runbook

| Symptom                               | First checks                                                                                                           | Action                                                                                                                                                                                  |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Site down or 5xx                      | Workers Logs (exceptions, `exceededCpu`)                                                                               | `deploy-beta.mjs rollback <previous>`; if CPU limit, plan Workers Paid                                                                                                                  |
| Every API call fails                  | Supabase project paused?                                                                                               | Dashboard › Restore project; consider Pro before demos                                                                                                                                  |
| Sign-up or reset mail not received    | Auth logs, SMTP rate limit, recipient in the organization?                                                             | Wait for the hourly limit; add custom SMTP (deferred)                                                                                                                                   |
| "Trop de tentatives" on sign-up/reset | `supabase logs --remote=<beta-ref> --service auth --since 3h --output-format json`: `over_email_send_rate_limit` (429) | Built-in mail quota shared by sign-up, recovery and e-mail change: wait one hour; do not run reset tests on Beta without SMTP; for demo accounts use `supabase-beta.mjs synthetic-user` |
| Suspected credential leak             | Which key?                                                                                                             | Rotate in Supabase (API keys / DB password) or Cloudflare; update Cortex secrets; redeploy                                                                                              |
| Unexpected data                       | `supabase-beta.mjs verify`, platform audit log                                                                         | Stop demos; investigate before deleting anything                                                                                                                                        |

Every incident: note date, impact, cause and follow-up in the release report.

## 11. Deferred on purpose

Custom domain, Resend/custom SMTP, paid plans, scheduled backups, Google sign-in. Each is a configuration change on
the same projects.
