# Test environment (D12)

**Status**: Provisioned and verified on 2026-11-30. Hand-over reference for the implementation session.
**Rule**: Production `srvsmcmgcbbigvfnsdjd` is read-only for all tooling. Every write, seed, migration and browser test targets the test project. No Docker is required.

## 1. Projects

| | Production | Test |
|---|---|---|
| Supabase project | `Artissant-One` | `artissant-one-test` |
| Ref | `srvsmcmgcbbigvfnsdjd` | `wpdqbbpecwxbhrswdyxw` |
| Region / org | Frankfurt / `eumwajmulxezjhpihvlc` | Frankfurt / `eumwajmulxezjhpihvlc` |
| Cortex MCP server | `supabase`: `project_ref` + `read_only=true`, features `database,debugging,development,docs` | `supabase-test`: `project_ref`, read/write, same features |
| Frontend env | `.env` / `.env.local` (`npm run dev`) | `.env.qa.local` (`npm run dev:qa`) |
| CLI link (`supabase/.temp`) | — | linked to the test ref |
| DB password | — | Cortex secret `artissant_test_db_password` |

Both MCP servers use OAuth (dynamic client registration). Authorize each once in an interactive Cortex session: `/mcp` → select the server → Authenticate.

The Supabase CLI prints `· production` next to the test project. That is Supabase's own default environment label for every project, not ours.

## 2. Safeguards against production writes

All guards read one file, `supabase/environments.json` (production ref, test ref), through `scripts/supabase-env-guard.mjs`. The guard extracts the project ref from API, direct-DB and pooler URLs. It refuses a value that contains the production ref or resolves to any project other than the test ref.

| Entry point | Guard |
|---|---|
| `npm run dev` (any mode except `qa`/`test`) | `productionDevGuard` in `vite.config.ts` (T153): refuses to start when `.env.local` contains the production ref, unless `ALLOW_PRODUCTION_DEV=1` is set for that shell. |
| `npm run dev:qa` / `vite build --mode qa` | Vite plugin in `vite.config.ts`: fails start-up unless `VITE_SUPABASE_URL`, `VITE_SUPABASE_PROJECT_ID` and `SUPABASE_URL` all resolve to the test ref. It also overrides the server-side `process.env.SUPABASE_*` (otherwise SSR server functions keep the production values from `.env`) and drops a production service-role key. |
| `npx playwright test` | `playwright.config.ts` runs the same check before starting the qa dev server. |
| `npm run db:test:*` | `scripts/supabase-test.mjs` passes `--remote=<test ref>` explicitly on every call. It never relies on the link and never accepts a URL argument. |
| `supabase/seed.sql` | Aborts if the database contains any user outside `@demo.artissant.test` or companies without demo users. |
| Production MCP | Server-side `read_only=true` (read-only Postgres role) and `project_ref` scoping (no account tools). |

Not guarded: running the raw Supabase CLI by hand. Pushes need `--yes` (`node scripts/supabase-test.mjs push --yes`), because the CLI refuses unconfirmed hosted changes in a non-interactive shell. The CLI is linked to the test ref, so a bare `--remote` now targets test. Do not relink to production.

## 3. Commands

Password injection: the `cortex secret run` form below. Inline `VAR="<key>"` prefixes are not resolved in this shell.

```powershell
$S = 'cortex secret run --map artissant_test_db_password=SUPABASE_TEST_DB_PASSWORD --'
cmd /c "$S node scripts/supabase-test.mjs status"            # migration history (read-only)
cmd /c "$S node scripts/supabase-test.mjs inspect supabase/inspect/test-project-snapshot.sql"   # read-only SQL
cmd /c "$S node scripts/supabase-test.mjs push --dry-run"    # preview new migrations
cmd /c "$S node scripts/supabase-test.mjs push"              # apply new migrations to TEST
cmd /c "$S node scripts/supabase-test.mjs seed"              # migrations + seed.sql (skipped while its hash is unchanged)
node scripts/supabase-test.mjs types                          # regenerate types from TEST via the API (no Docker)
npm run dev:qa                                                # app against TEST
npm run e2e                                                   # Playwright: setup + baseline + tenant isolation
```

Every database change is a migration file in `supabase/migrations/`. Apply it to test with `push`, never through the dashboard or MCP `apply_migration` without the file.

## 4. Demo data (`supabase/seed.sql`)

Applied once by the other session; the recorded seed hash `491b42e5…` equals the committed file. All demo users share the password `Artissant-Demo-2026!` (synthetic accounts, test project only).

| Company | Owner | Admin | Sales |
|---|---|---|---|
| Menuiserie Atlas Alu (Sfax) | `owner.atlas@demo.artissant.test` | `admin.atlas@…` | `sales.atlas@…` |
| Alu Carthage Fermetures (La Marsa) | `owner.carthage@demo.artissant.test` | `admin.carthage@…` | `sales.carthage@…` |

Verified contents (2026-11-30): 6 users, 2 companies, 6 roles (one per user, each profile attached to its company), 10 customers, 10 products, 14 quotes, 4 invoices, 6 payments, 3 follow-ups, 2 delivery notes.

- Atlas quotes cover draft, sent, follow_up, rejected and accepted. Accepted work covers in_production with a deposit, installation_scheduled, and completed.
- Atlas invoices: one partial and overdue (cheque deposit + transfer), one paid and delivered, one overdue and unpaid with an escalated follow-up.
- Carthage has a smaller set: draft, sent, rejected, accepted with a deposit, and one invoiced, paid (traite) and delivered. It has no follow-ups.

Every business row was created through the app's RPCs, impersonating the relevant user, so the triggers and guards applied. The admin and sales memberships are attached directly in the seed, because no RPC exists for that yet.

## 5. Browser testing (Playwright, T127)

- Projects: `desktop-1440` (1440×900), `mobile-390` (390×844, touch) and `mobile-360` (360×780, touch). Locale `fr-FR`, timezone `Africa/Tunis`. Dev server `vite dev --mode qa` on port 5174, 4 workers.
- `e2e/auth.setup.ts`:
  - Signs in through the real login form and stores sessions in `e2e/.auth/` (git-ignored).
  - The Atlas owner always uses the form. Other users reuse a stored session while it has more than 10 minutes left, which keeps repeated runs under the Supabase Auth sign-in rate limit.
  - After signing in, the Atlas owner visits every route to warm the dev server.
- `e2e/baseline.spec.ts` (T002a route baseline): 14 pages × 3 viewports. Each writes a full-page PNG and a findings JSON (axe WCAG 2 A/AA plus horizontal overflow) to `ux-audit/screenshots/baseline/<viewport>/`. Findings are recorded as evidence, not failures. Gating starts with the phase experience gates (T140 onward).
- `e2e/tenant-isolation.spec.ts` (SC-009):
  - UI: every user sees its own company's customer and never the other company's.
  - API: with each user's session and the publishable key, every tenant table returns only own-company rows.
  - A cross-tenant insert is rejected with `42501`.
- Fixtures: `tap-counter.ts` (UXR-017), `no-overflow.ts` (UXR-012), `page-ready.ts` (waits for the SSR "Chargement." shell to hydrate) and `demo-users.ts`.
- Result: two consecutive full runs green, 73 passed and 14 skipped. The skipped ones are the API checks on mobile viewports, which are viewport-independent.

### Earlier failures and their causes

| Symptom | Cause | Resolution |
|---|---|---|
| 6 baseline tests failed on axe findings | The baseline asserted zero violations, but its purpose is to record the "before" state | Findings are written to JSON instead of failing |
| `/delivery-notes`: "Execution context was destroyed" | The client router re-commits the URL about 0.6 s after the SSR shell renders | Wait for hydration (`page-ready.ts`) |
| Detail pages: "no seeded row with a detail link" | List rows navigate via `onClick`, not `<a href>`; the first `/quotes/` link was "Nouveau devis" | Open a known seeded record by its text |
| Random pages stuck on "Chargement…" > 30 s | Cold, on-demand route compilation in the dev server under 6 parallel browsers (not reproducible once warm: 18 parallel loads settled in 5–13 s) | Warm-up in setup and 4 workers |
| All logins stayed on `/login` | Repeated full runs hit the Auth sign-in rate limit, and a submit could land before hydration | Session reuse, and a hydration-safe submit with retry |

## 6. Baseline findings for the UX phases (2026-11-30)

- **Horizontal overflow (UXR-012):**
  - `/delivery-notes` is 418 px wide at 360 and 417 px at 390.
  - `/delivery-notes/:id` is 463 px wide at 360.
- **axe, by number of page × viewport captures:**
  - `button-name` (critical): 31, mostly icon-only buttons at mobile widths.
  - `color-contrast` (serious): 28.
  - `nested-interactive` (serious): 15, on clickable rows that contain controls.
  - `aria-progressbar-name` (serious): 7.
  - `label` (critical): 6, on `/quotes/new` and `/settings`.
  - `link-name` (serious): 4.
  - `scrollable-region-focusable` (serious): 2, on the quote detail at mobile widths.
- **List rows** on customers, quotes and invoices are `onClick` rows, not links. They cannot be opened in a new tab or reached as links, which is relevant to UXR-013.
- **Robustness:** the `_app` shell shows "Chargement…" until both `getSession()` and the `profiles` fetch resolve, with no timeout or error state (`src/hooks/use-auth.tsx`). A stalled request leaves the user on an endless spinner (UXR-015).
- **Branding:** the login page still reads "PVALUX Business OS" (D08 rebrand pending).

## 7. Open items (not done in T003)

- **pgTAP** (R-01): *done 2026-11-30.* `scripts/pgtap.mjs` (`npm run db:test:pgtap`, password via `cortex secret run`) connects through the session pooler in `supabase/.temp/pooler-url`, ref-guarded. Each `supabase/tests/*.test.sql` runs in `begin … rollback` with `create extension pgtap` and the fixtures inside the transaction, so the extension, fixtures and test writes never persist, and `scripts/test-db-reset.mjs` is not needed. Verified: smoke 12/12; a deliberately failing test is reported as failed; afterwards no `tests` schema, `pgtap` extension or fixture user remains.
- **T002a journeys:** the route baseline is complete. The J1–J10 journey captures with measured taps and routes still have to be recorded against audit §3.
- **T006:** *done 2026-11-30.* `types.ts` regenerated from the test project; the app typechecks and the Playwright suite still passes (73 passed, 14 skipped).
- **Auth settings on the test project:** if sign-up journeys are tested, configure email confirmation and SMTP so that `@demo.artissant.test` mail does not bounce on the default mailer.
