# Beta infrastructure and deployment report — 2026-12-02

**Verdicts**

| Use                                                     | Verdict             |
| ------------------------------------------------------- | ------------------- |
| Hosted demonstrations and testing with synthetic data   | **PASS**            |
| Beta with real workshop data                            | **NOT READY** (B-01…B-08) |
| Commercial launch                                       | **NOT READY** (also C-01…C-05) |

Artissant-One runs at **https://artissant-one-beta.aymenbaklouti01.workers.dev** at zero recurring cost. Real
customer data stays blocked until the blockers below are closed.

## 1. Architecture and cost

| Layer                 | Service, plan                                                        | Cost |
| --------------------- | -------------------------------------------------------------------- | ---- |
| Application (SSR)     | Cloudflare Workers Free, worker `artissant-one-beta`, `*.workers.dev` | 0    |
| Database, Auth, Storage | Supabase Free, project `lxnqqqcrygyefctqtkyw`, Frankfurt, own organization `jowirtdnyouemfulasff` | 0 |
| QA                    | Supabase `wpdqbbpecwxbhrswdyxw` (unchanged apart from the password policy) | 0 |
| E-mail                | Supabase default provider (organization members only, rate-limited)  | 0    |
| Backup                | Manual GitHub Actions dump, prepared, never run                      | 0    |

The obsolete project `srvsmcmgcbbigvfnsdjd` was **paused** by the owner (not modified, not deleted) because Supabase
Free allows two active projects per person across organizations. Upgrade path without migration: Supabase Pro
(about $25/month) and, if CPU limits are hit, Workers Paid (about $5/month).

## 2. Database reproduced from migrations

- `scripts/supabase-beta.mjs push --confirm=<ref>` from pushed commit `b67edcd`: 52 migrations, no seed, no fixtures.
- After the push: 0 users, 0 business rows, `registration_mode = invitation`, 1 plan, every `public` table under RLS.
- `scripts/schema-fingerprint.mjs`: **682/682 objects identical** to QA (tables and columns, views, constraints,
  indexes, policies, functions with grants, triggers, table grants, enums, buckets, extensions).
- `supabase-beta.mjs types --check`: Beta API types identical to a fresh generation of QA. The committed
  `types.ts` differs in 8 nullable columns of the view `v_payment_effects`: the generator changed, not the schema.
- Advisors (`supabase db advisors`): 0 errors; 84 WARN `authenticated_security_definer_function_executable`
  (intentional RPC entry points), 11 INFO RLS without policies (by design), 96 INFO unindexed/unused indexes on an
  empty database. Same classes as QA.

## 3. Authentication

| Item                                         | Result |
| -------------------------------------------- | ------ |
| Password policy on the provider (10 chars, letters + digits) | Beta and QA: both weak test passwords refused by Supabase with `weak_password`; no user created |
| Settings as code                             | `supabase config push --workdir supabase/env/<env>` with the existing CLI login; QA file declares the password policy only |
| Site URL, redirect allow-list                | Beta Worker origin only |
| E-mail confirmation, secure e-mail change    | on |
| Google, anonymous sign-ins                   | off; Google button hidden in the UI |
| TOTP MFA                                     | on; platform administrator enrolled (1 verified factor) |
| French e-mail templates                      | ready, **not applied**: Supabase refuses template changes on Free with the default provider |
| Leaked-password protection                   | not available on Free |
| Legacy API keys (`anon`, `service_role`)     | **disabled** 2026-12-02 15:34 UTC (verified: 401 "Legacy API keys are disabled"); publishable key works |

**Incident:** on 2026-12-02 the Beta legacy `service_role` JWT was printed into the agent transcript by a failed
command, before any data existed. The legacy keys were disabled by the owner the same day; the app uses only the
publishable key. No exposure of the new `sb_secret_` key.

## 4. Deployment and SSR CPU

- `scripts/deploy-beta.mjs deploy` (wrangler login session): version `071a9bd3-32d9-4a4f-9707-5778bf175e8b`,
  tagged `3d2d151`; 2,963 KiB, **577 KiB gzipped** (Free limit 3 MiB). Bundle checks: Beta ref present, no QA or
  obsolete ref, no secret-looking key.
- Measured CPU time per request (`wrangler tail`, 73 sampled requests over 8 SSR routes): **median 6 ms, p90 11 ms,
  p99 20 ms**, one cold start 127 ms; 15 % above the nominal 10 ms Free limit, all outcomes `ok`. Wall time p50
  197 ms from the operator's network. Verdict: adequate for demonstrations, small headroom; move to Workers Paid
  when `exceededCpu` appears.
- Not set: security response headers (CSP, `X-Frame-Options`, `Referrer-Policy`), unchanged from before this
  milestone; part of B-07.

## 5. Hosted smoke test (synthetic data only)

Personal administrator `aymenbaklouti01@gmail.com`: e-mail confirmed, bootstrapped as platform administrator
(`supabase-beta.mjs bootstrap-admin`), TOTP enrolled by the owner, no workshop. It was not modified otherwise.
Synthetic account `atelier.test@beta.synthetic.artissant.test` (reserved, undeliverable domain; pre-confirmed via
`supabase-beta.mjs synthetic-user`; password in the Cortex secret `artissant_beta_synthetic_password`).

`scripts/beta-smoke.mjs`, desktop 1440 px and 390 px:

| Check                                                                 | Result |
| --------------------------------------------------------------------- | ------ |
| Sign-in, sign-out (`/dashboard` → `/login`), sign-in again            | pass, both viewports |
| Not admitted: workshop creation refused with the "bêta sur invitation" message; 0 workshops in the database | pass, both viewports |
| Owner admits the address in the portal with MFA; audited `admission.added` with reason | pass (owner, manual) |
| Admitted: "Atelier Test Synthétique" created; admission marked used; subscription created and audited | pass; verified in the database |
| `/customers`, `/quotes`, `/invoices`, `/settings` render inside the workshop | pass, both viewports |
| No horizontal overflow                                                | pass, both viewports |
| Password reset request: neutral answer, no account enumeration        | pass (UI); Supabase rejects the undeliverable domain and then rate-limits — expected |
| Invalid / expired reset link → "Lien non valide"                      | pass |
| Sign-up below the policy blocked in the browser, no request sent      | pass |
| Console errors other than the expected refusal/reset messages         | none |
| Hosts contacted                                                       | only the Worker and the Beta Supabase project |

Final state: 2 users, 1 workshop, 1 platform administrator, 1 used admission, invitation mode.

A first run of the workshop phase reported success although the onboarding had not been submitted; the database
check caught it, the script was made strict and re-run. Only the strict run is reported above.

**Not tested end to end:** delivery of the confirmation and recovery e-mails to an external address and a
completed password change through a real recovery link (default e-mail provider; needs B-02).

## 6. Backup

`.github/workflows/beta-backup.yml`: `workflow_dispatch` only, encrypted `pg_dump`, 7-day artifact. Repository
secrets `BETA_DB_URL` and `BACKUP_PASSPHRASE` are not set; the workflow has **never run** and no restore was tested.

## 7. Release blockers (updated)

### Beta with real workshop data

| ID   | Blocker | Status |
| ---- | ------- | ------ |
| B-01 | Fiscal validation by a Tunisian accountant or tax adviser (mentions, numbering, VAT, stamp duty, rounding; credit-note decision) | open |
| B-02 | Real e-mail: custom SMTP (e.g. Resend) and a sender domain; then French templates, and a tested end-to-end confirmation and recovery | open (templates ready) |
| B-03 | Hosting and data protection: Frankfurt and Cloudflare chosen; processor agreements (Supabase, Cloudflare), privacy policy, terms | partly closed (hosting decided); legal open |
| B-04 | Leaked-password protection | open (Supabase Pro). Password policy on the provider: **closed** |
| B-05 | Backups with one restore actually tested (Pro daily backups or a scheduled dump) | open (manual workflow prepared) |
| B-06 | Free-tier operations: project pauses after 7 days of inactivity; Worker CPU close to the 10 ms limit | open (accepted for demos) |
| B-07 | Security review of the deployed application, including security response headers (CSP etc.) | open |
| B-08 | Platform administrator recovery: a second administrator or a documented, tested MFA recovery | open (procedure documented) |

### Commercial launch (in addition)

| ID   | Item | Status |
| ---- | ---- | ------ |
| C-01 | Subscription tax treatment (D15.13), compliant subscription invoices (D15.14) | open |
| C-02 | Fresh database reproduced from the migrations and diffed | **closed** (section 2) |
| C-03 | Production bootstrap: first administrator with MFA, `environments.json`, guards | **closed** for Beta (becomes production) |
| C-04 | Remaining D14 decisions and gated tasks (G-SEC-01, G-PIL-01, G-FIS-*) | open |
| C-05 | Owner launch authorisation recorded in the decision log | open |
| C-06 | Custom domain on the Worker (site URL and redirect list follow `environments.json`) | open (deferred) |

## 8. Reproduce

```
node scripts/deploy-beta.mjs --dry-run
cortex secret run --map artissant_beta_db_password=SUPABASE_BETA_DB_PASSWORD -- node scripts/supabase-beta.mjs verify
cortex secret run --map artissant_test_db_password=SUPABASE_TEST_DB_PASSWORD --map artissant_beta_db_password=SUPABASE_BETA_DB_PASSWORD -- node scripts/schema-fingerprint.mjs
node scripts/supabase-beta.mjs types --check
node scripts/supabase-auth-config.mjs --env=beta        # declared differences, read-only
cortex secret run --map artissant_beta_synthetic_password=SYNTHETIC_PASSWORD -- node scripts/beta-smoke.mjs workshop
```

Operations, release, rollback and incident procedures: `docs/operations/beta-deployment.md`.
