# Artissant-One database

The schema is defined only by `supabase/migrations/` (applied in name order). Demo data lives only in
`supabase/seed.sql`, which refuses to run on a database that holds any non-demo account. Nothing in the
migrations creates users, companies or business rows, and no migration contains a project reference or secret.

## Environments

| Role                | Project ref            | Use                                                       |
| ------------------- | ---------------------- | --------------------------------------------------------- |
| QA / test           | `wpdqbbpecwxbhrswdyxw` | migrations, seed, pgTAP, concurrency, browser tests       |
| Obsolete production | `srvsmcmgcbbigvfnsdjd` | earlier iteration, will be replaced; never a write target |
| Future production   | to be created          | fresh deploy of the migration history, no seed            |

`supabase/environments.json` is the single source of truth; every write tool goes through
`scripts/supabase-env-guard.mjs`, which refuses the production ref. The DB password is injected from the Cortex
secret store (`artissant_test_db_password`), never committed.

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

## Fresh production deployment (baseline)

The baseline is the full migration history, not a squashed dump: it has been replayed and tested on QA, it carries
the reasoning for each step, and a squash cannot be validated without a second isolated project (Docker and
`pg_dump` are not available in this environment). Squash only after a fresh project has reproduced the history and
the dump has been diffed against it.

1. Create the project (EU region, same Postgres major as QA: 17). Add its ref to `environments.json` as the new
   `production` entry **after** QA work is finished, so the guard refuses it for test tooling.
2. Configure Auth in the dashboard (not representable in SQL; reproduce exactly):
   - Email sign-in on; **Confirm email ON** (invitations are claimed only by a confirmed address).
   - Leaked password protection ON (HaveIBeenPwned; requires the Pro plan), minimum password length 10+.
   - Site URL and redirect allow-list = the production app origin only; custom SMTP for invitation/recovery mail.
   - JWT expiry 3600 s or less (membership changes apply on the next request regardless).
   - Anonymous sign-ins OFF.
3. Data API: expose `public` only (default). Do not add other schemas.
4. Apply migrations with the CLI linked to the new project (`supabase db push`), never `seed.sql`.
5. Verify: Security and Performance Advisors; `select count(*) from pg_proc p where p.pronamespace='public'::regnamespace and has_function_privilege('anon', p.oid, 'execute')` = 0; storage buckets `acceptance-evidence` and `company-assets` exist and are private.
6. App environment: `VITE_SUPABASE_URL` and the publishable key only; the service-role key never reaches the browser.

## Backup and recovery

- QA: Supabase daily backups depend on the plan; QA holds only synthetic data and is reproducible from migrations + seed.
- Production: Pro plan daily backups (7 days) are the minimum; enable PITR before real customer money is recorded.
  Restore drills must use a separate project (restore-to-new-project), never the live one.
- Schema reproducibility: `supabase/migrations/` + this guide. Data: the backups above. Storage objects are not
  in database backups; evidence files must be covered by a storage export if the plan's backup does not include them.
- Every RPC is a single transaction; a failure rolls back the whole money movement.

## Monitoring

- Security and Performance Advisors after every migration batch.
- `pg_stat_statements` is installed (extensions schema): review top statements by total time monthly.
- Postgres and API logs (dashboard) for `42501`/`P0001` spikes, which indicate client bugs or probing.
