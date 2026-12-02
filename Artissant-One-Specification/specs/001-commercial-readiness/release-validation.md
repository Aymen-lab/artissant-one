# Release validation — 2026-12-02

Branch `production-safety-pass`, base `0fcb30e`. QA project `wpdqbbpecwxbhrswdyxw` only.

**Verdict:** CONDITIONAL PASS. The product is ready for internal QA and for a controlled beta with synthetic data. It is not ready for real workshop data or a commercial launch until the blockers below are closed.

## Gates

| Gate | Result |
| --- | --- |
| Clean `npm ci` (isolated worktree) | 406 packages; typecheck, build and Vitest pass |
| TypeScript / ESLint | 0 errors |
| Vitest | 27 files, 506/506 |
| pgTAP | 17 files, 730/730 assertions |
| Concurrency | 13/13 scenarios |
| Playwright (desktop 1440, mobile 390, mobile 360) | 99 passed, 0 failed, 0 flaky, 45 skipped by viewport |
| Production build | Passes |
| Migrations vs QA | 51 = 51; regenerated types identical |
| Supabase advisors | No new findings. Leaked-password protection is off (see B-04) |
| Secrets | None in 706 tracked or new files; only `.env*.example` tracked |

All 45 skips are viewport-scoped by design: bottom bar on mobile only, rail on desktop only, data and API flows on one viewport. Every skipped test runs on at least one project.

## Defects found and fixed

1. **Signed-out deep links (application defect).** A direct load of an app route such as `/dashboard` with no session showed a blank page. A direct load of `/platform` after signing out showed "Accès réservé" instead of the login page. Cause: the route guards do not run on the server render, and the layouts then rendered nothing. Fix: once auth has resolved without a user, `AppLayout` and `PlatformLayout` redirect to `/login`; the platform keeps its target in `?redirect=`. The same fix covers a session ending in another tab or by expiry.
2. **QA data protection (fixture issue).** The subscription fixture reset removed the MFA factors of `platform.admin@demo.artissant.test`, which is now a personal operator. Automation now uses `platform.automation@demo.artissant.test`. The runner rolls back if the protected factor would change.
3. **Stale fixtures surfaced as a 30 s timeout (test issue).** The stateful spec now fails at once with the reset command. The reset is available as `npm run qa:subscription-fixtures`.

## Coverage added

`e2e/release-validation.spec.ts` (all three viewports) and `e2e/subscription.spec.ts`:

- **Follow-ups:** one composer from the invoice page, customer page, Home and Actions. Each check covers the document number, the amount, three distinct templates, WhatsApp opening with nothing recorded, and "Pas encore" recording nothing. WhatsApp is stubbed.
- **Roles:**
  - Sales has no Encaisser, Équipe or subscription actions, but keeps Nouveau devis.
  - Admin has Encaisser but no Équipe.
  - Owner has Équipe.
- **Platform separation:**
  - Workshop Admin, Sales and Owner of another company are refused both in the UI and by the API (`forbidden_role`).
  - The operator sees 0 workshop business rows, and needs `aal2`.
- **Operator workflow:**
  - Complimentary access on and off, individual price, and suspension with an immediate effect in the workshop, then restoration.
  - Cancellation and its reversal.
  - A promotion created by the operator and redeemed by the workshop on its agreed price.
  - Settings save with a reason, the audit entries, and logout.

## Blockers

> Superseded on 2026-12-02 by the updated list in [beta-deployment-report.md](beta-deployment-report.md) section 7
> (C-02 and C-03 closed, password policy enforced on the provider, B-06…B-08 and C-06 added).

### Beta with real workshop data

- B-01 Fiscal validation by a Tunisian accountant or tax adviser. This covers invoice mentions, numbering, VAT, stamp duty and rounding (spec assumption; G-FIS gates). Invoice cancellation and correction stay as built; credit notes are not implemented and need a decision.
- B-02 Real e-mail: SMTP is not configured. Sign-up confirmation, password recovery and invitations therefore cannot be relied on (D15.12).
- B-03 Hosting and data protection: hosting target, region and processor agreements, plus the `NITRO_PRESET` choice (D16.2).
- B-04 Enable leaked-password protection in Supabase Auth (dashboard setting).
- B-05 Backups: point-in-time recovery or a backup plan, with one restore actually tested.

### Commercial launch (in addition to the above)

- C-01 Subscription tax treatment (D15.13) and compliant subscription invoices or receipts (D15.14).
- C-02 Fresh production database reproduced from the 51 migrations and diffed. This needs a second project, since Docker is unavailable (see `MIGRATIONS_README.md`).
- C-03 Production bootstrap: first platform administrator and MFA, `environments.json` updated, prod-dev guard re-pointed.
- C-04 Remaining D14 business decisions and gated tasks (G-SEC-01 deployed security assessment, G-PIL-01 pilot, G-FIS-*).
- C-05 Owner launch authorisation recorded in the decision log (T124).

### Acceptable after launch

- Online subscription payment (D15.15; manual confirmation works).
- E-mail subscription reminders (in-app notices work).
- INFO-level advisor items: foreign keys on audit/actor columns without indexes, and indexes not yet used at QA volume.

## Reproduce

```
npm ci
npx tsc --noEmit && npx eslint . && npx vitest run && npx vite build
cortex secret run --map artissant_test_db_password=SUPABASE_TEST_DB_PASSWORD -- node scripts/supabase-test.mjs status
cortex secret run --map artissant_test_db_password=SUPABASE_TEST_DB_PASSWORD -- node scripts/pgtap.mjs
cortex secret run --map artissant_test_db_password=SUPABASE_TEST_DB_PASSWORD -- node scripts/concurrency-check.mjs
cortex secret run --map artissant_test_db_password=SUPABASE_TEST_DB_PASSWORD -- node scripts/qa-subscription-fixtures.mjs
npx playwright test
```

Reset the fixtures before every Playwright run that includes `subscription.spec.ts`, because the flow consumes them.
