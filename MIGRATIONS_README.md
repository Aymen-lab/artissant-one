# Artissant-One database

The schema is defined only by `supabase/migrations/` (applied in name order). Demo data lives only in
`supabase/seed.sql`, which refuses to run on a database that holds any non-demo account. Nothing in the
migrations creates users, companies or business rows, and no migration contains a project reference or secret.

## Environments

| Role                | Project ref            | Use                                                                 |
| ------------------- | ---------------------- | ------------------------------------------------------------------- |
| QA / test           | `wpdqbbpecwxbhrswdyxw` | migrations, seed, pgTAP, concurrency, browser tests                 |
| Beta (→ production) | `beta.projectRef`      | migrations only, no seed, no fixtures; `scripts/supabase-beta.mjs`  |
| Obsolete production | `srvsmcmgcbbigvfnsdjd` | earlier iteration; never a target, not modified or deleted by tools |

`supabase/environments.json` is the single source of truth. `scripts/supabase-env-guard.mjs` makes QA tooling
refuse Beta and the obsolete project, and Beta tooling refuse QA and the obsolete project; the Vite build refuses
secret keys in `VITE_*` variables. The DB passwords are injected from the Cortex secret store
(`artissant_test_db_password`, `artissant_beta_db_password`), never committed. Beta operations:
[docs/operations/beta-deployment.md](docs/operations/beta-deployment.md).

```bash
cortex secret run --map artissant_test_db_password=SUPABASE_TEST_DB_PASSWORD -- node scripts/supabase-test.mjs status
cortex secret run --map artissant_test_db_password=SUPABASE_TEST_DB_PASSWORD -- node scripts/pgtap.mjs --with-pending
cortex secret run --map artissant_test_db_password=SUPABASE_TEST_DB_PASSWORD -- node scripts/supabase-test.mjs push --dry-run
cortex secret run --map artissant_test_db_password=SUPABASE_TEST_DB_PASSWORD -- node scripts/supabase-test.mjs push --yes
cortex secret run --map artissant_test_db_password=SUPABASE_TEST_DB_PASSWORD -- node scripts/concurrency-check.mjs
node scripts/supabase-test.mjs types   # regenerate src/integrations/supabase/types.ts
```

`pgtap.mjs` runs each `supabase/tests/*.test.sql` in its own transaction that is always rolled back; `--with-pending`
applies unrecorded migrations inside that transaction first. Statement, lock, connect and whole-run timeouts are
bounded (`PGTAP_*_TIMEOUT_MS`). `concurrency-check.mjs` races two real sessions per scenario in a synthetic tenant
created for the run and removed afterwards.

## Rules for new migrations

- **Nothing is exposed by default.** Default privileges give `anon` and `authenticated` nothing on new tables,
  sequences or functions in `public`, and `PUBLIC` no `EXECUTE`. A migration that adds a table the app reads must
  `grant select ... to authenticated`; a new RPC must `grant execute ... to authenticated` explicitly.
- **Clients never write tables directly** (exception: `products`, guarded by RLS and `stamp_product_author`).
  Business writes are `SECURITY DEFINER` RPCs that call `assert_company_role(...)` and scope every row with
  `current_company_id()`. Internal helpers are not granted.
- **Tenant authority is membership.** `current_company_id()` returns the profile's active company only when a
  `user_roles` row backs it, and `profiles(id, company_id)` is a foreign key onto `user_roles(user_id, company_id)`.
  Never derive a tenant from a client argument.
- **Tenant-scoped relationships are composite keys** `(child_id, company_id) -> parent (id, company_id)`; add new
  ones the same way. Financial and legal history is `ON DELETE RESTRICT`.
- **Lock order for money movements is quote -> invoice -> payment** (`lock_company_payment`, `issue_invoice`).
- Every function sets `search_path = public, pg_temp`. RLS policies wrap helpers as `(select public.current_company_id())`.
- Run `--with-pending` pgTAP before `push`, regenerate types after, and check the Security/Performance Advisors.

## Financial definitions (single source)

Only collected money changes balances. Pending cheques and traites are shown, never counted.

| Term                         | Definition                                                                                                             |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Total TTC                    | `quotes.current_contract_amount` (after accepted amendments), else `quotes.total`; copied to `invoices.total` at issue |
| Encaissé                     | sum of `payments.amount` with `status = 'collected'` (`v_payment_effects.collected_amount`)                            |
| En attente                   | sum with `status = 'pending'` (`v_payment_effects.pending_amount`)                                                     |
| Reste à payer                | `invoices.balance` = `total - paid`, `paid` = collected invoice payments + collected advances of the job               |
| Non couvert                  | Total TTC - Encaissé - En attente (what is neither collected nor promised by an instrument)                            |
| Advances allocated           | `invoice_advance_allocations`: collected advances deducted on the issued invoice, once per payment (unique)            |
| Rejected / reversed / voided | never counted; a rejected instrument marked handled keeps the debt open                                                |

`invoices.paid`, `balance` and `status` are stored for list screens; `sync_invoice_totals()` is their only writer
(called by the payments trigger) and `invoices_valid_amounts_check` enforces `balance = total - paid`. Overdue is
derived from `due_date` in `src/features/invoices/invoice-domain.ts`; the stored `overdue` value is refreshed only
when a payment changes.

## Subscriptions and platform administration (decision D15)

Migrations `20261207090000`–`20261207093000`. Platform billing is a separate domain: `subscription_plans`,
`subscription_settings` (one row), `subscription_promotions` and `subscription_promotion_redemptions`,
`company_subscriptions` (one row per company, keyed by `company_id`), `subscription_payments`,
`platform_company_notes`, `platform_audit_events` and `platform_admins`. None of these tables has a client grant
(RLS on, no policy): the workshop RPCs (`get_my_subscription`, `request_subscription_payment`,
`cancel_subscription_payment_request`, `redeem_subscription_promotion`) and the `platform_*` RPCs are the only access.

- **Lifecycle.** `subscription_status_at(subscription, time)` computes the status from server time on every
  call; nothing stores it and no scheduled job is needed. Access is `full` for `trialing`, `active`, `past_due`
  and `complimentary`, and `read_only` for `expired`, `cancelled` and `suspended`.
- **Enforcement.** The trigger `trg_00_subscription_guard` on every business table calls
  `assert_company_writable(company)` for any write made for a signed-in user (`subscription_inactive` /
  `subscription_suspended`). The acceptance-evidence upload policy checks `current_company_writable()`. Account
  management (companies, profiles, members, invitations, document settings) is not gated.
  **A new business table must get the same trigger.**
- **Creation.** `trg_companies_init_subscription` creates the subscription atomically with the company, from the
  current settings (trial, default plan, grace days snapshotted). A user gets one trial.
- **Payments.** A workshop declaration is `pending` until `platform_confirm_payment`. `apply_subscription_payment`
  locks the payment, then the subscription, applies the period once, and returns an already-confirmed payment
  unchanged. Settled payments cannot be edited or deleted (`guard_subscription_payment`). Only the latest confirmed
  payment can be reversed, which restores the previous paid-through date.

| Metric (portal)           | Definition                                                                                                             |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| MRR                       | sum of confirmed payments whose period contains now, annual ÷ 12, for `active` workshops not cancelled                 |
| ARR                       | MRR × 12                                                                                                               |
| Encaissé ce mois          | sum of `confirmed` payments by `confirmed_at` in the current calendar month (Africa/Tunis); reversed payments excluded |
| Conversion essai → payant | workshops with a confirmed payment ÷ workshops whose trial has ended                                                   |
| Essais finissant bientôt  | `trialing` with `trial_ends_at` within 14 days                                                                         |

### Platform administrators

Platform access is the `platform_admins` table plus an MFA session (`aal2`). No API path can add the first
administrator, and workshop roles never grant platform access.

1. The future administrator creates an ordinary account (sign-up) and confirms the e-mail address.
2. The project owner runs, in the Supabase SQL editor of the target project (not through the app):
   ```sql
   insert into public.platform_admins (user_id, note)
   select id, 'Initial platform administrator' from auth.users where email = 'operator@example.com' and email_confirmed_at is not null;
   ```
3. The administrator opens `/platform`, enrols an authenticator app (TOTP) on first access and verifies a code.
   Every platform function refuses calls without `aal2`. TOTP MFA must stay enabled in Authentication settings.
4. Further administrators are added from Plateforme › Paramètres (audited, reason required). An administrator
   cannot remove their own access.

### QA scenarios

`node scripts/qa-subscription-fixtures.mjs` (password injected as above) recreates the synthetic workshops of
`supabase/qa/subscription-fixtures.sql`: a trial ending in 7 days, an expired workshop with data, a user
without a workshop (onboarding), and the automation operator `platform.automation@demo.artissant.test` (its MFA
factors are reset for each browser run). The personal QA operator `platform.admin@demo.artissant.test` is never
modified: the runner rolls back if its authenticator would change. The existing demo
companies are complimentary and are not touched. `e2e/subscription.spec.ts` runs the module in the browser.

## Fresh deployment (Beta, later production)

The baseline is the full migration history, not a squashed dump: it has been replayed and tested on QA and carries
the reasoning for each step. Beta is built from it with `scripts/supabase-beta.mjs push` (never `seed.sql`), then
compared with QA by `scripts/schema-fingerprint.mjs` and `supabase-beta.mjs types --check`. Auth settings that SQL
cannot express are applied by `scripts/supabase-auth-config.mjs`. The full procedure, the checks and the settings
are in [docs/operations/beta-deployment.md](docs/operations/beta-deployment.md).

Invariants of a fresh database: no users or business rows; one `subscription_settings` row with
`registration_mode = 'invitation'` (migration `20261208090000`, beta allowlist); the plans created by the
subscription migrations; private buckets `acceptance-evidence` and `company-assets`; `anon` executes no `public`
function. Data API: expose `public` only.

### Beta access (allowlist)

`subscription_settings.registration_mode` is `invitation` on a fresh database and `open` on installations that
already had workshops (QA). In `invitation` mode `create_company_with_owner` accepts only a confirmed address on
`beta_admissions` (`admission_required` otherwise); invited members join through `accept_member_invitation` and
are not affected. The list and the mode are managed in Plateforme › Paramètres › Accès bêta (administrator + MFA,
reason, audited as `admission.added` / `admission.removed` / `settings.updated`).

## Backup and recovery

- QA: synthetic data only, reproducible from migrations + seed.
- Beta on Supabase Free has **no platform backups**. A manual, encrypted logical dump is prepared in
  `.github/workflows/beta-backup.yml` (`workflow_dispatch` only, nothing scheduled). This is acceptable for
  synthetic demonstration data only. Before real customer data: Pro plan daily backups (or a scheduled, tested dump)
  and a restore drill into a separate project, never the live one.
- Schema reproducibility: `supabase/migrations/` + this guide. Storage objects are not in database dumps.
- Every RPC is a single transaction; a failure rolls back the whole money movement.

## Monitoring

- Security and Performance Advisors after every migration batch.
- `pg_stat_statements` is installed (extensions schema): review top statements by total time monthly.
- Postgres and API logs (dashboard) for `42501`/`P0001` spikes, which indicate client bugs or probing.
