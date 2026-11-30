# Current implementation versus target specification

**Consolidated register**: see §8 (2026-11-30, working tree on branch production-safety-pass, commit 72cbf6e + uncommitted tree).

**Baseline**: repository commit `5a4b83d`

**Target**: [Commercial readiness specification](spec.md)

This comparison is based on source and migrations, not a claim about deployed configuration or production data.

## 1. Required functional changes

| Priority | Area | Current implementation | Required target change |
|---|---|---|---|
| P0 | Historical documents | Quote/invoice documents read mutable customer, company and quote data | Preserve offered, accepted and issued snapshots and reproduce them exactly |
| P0 | Advances | Payments require an invoice | Record multiple advances against accepted work before final invoice and allocate collected advances once |
| P0 | Payment state | All payment methods effectively affect paid totals immediately | Add pending/collected/rejected and distinct administrative correction/refund states |
| P0 | Quote integrity | Sent/rejected quotes can be edited; update operation only blocks invoiced quotes | Permit in-place editing only for drafts; create immutable offered revisions |
| P0 | Acceptance | Manual quote status with no evidence record | Add owner-recorded acceptance for an exact offered revision and expired-offer reconfirmation |
| P0 | Invoice gate | Conversion operation does not consistently require accepted state | Enforce acceptance, fiscal readiness and unresolved-amendment gates transactionally |
| P0 | Amendments | Parent amendment starts an effectively independent quote with undefined impact | Edit current agreed scope, derive delta, preserve lifecycle and update contract only when accepted |
| P0 | Corrections/refunds | Invoice payments can be edited/deleted; invoice cancellation supports only narrow unpaid case | Add immutable reversals, fiscal corrections, cancellation summary and job-specific refunds |
| P0 | Tax/fiscal | Quote defaults 19%; company onboarding/settings are incomplete; historical tax settings are mutable | Use simple verified fiscal profile, supported rates, issuance gates and snapshots |
| P0 | Notes privacy | Field labeled internal is printed on quote | Separate internal/customer notes and prohibit internal output |
| P0 | Authorization | Company roles/policies exist but sensitive-action business matrix and effective enforcement are unverified | Approve role matrix; enforce company and role authorization at authoritative operations |
| P1 | Customer model | No Particulier/Entreprise distinction, duplicate warning or archive-first behavior | Add lightweight conditional model, duplicate warning and safe archive/delete rules |
| P1 | Chantier | Project name plus customer address only | Add quote-owned optional label, install address, site contact and private site notes |
| P1 | Dimensions | Metre entry with client-side calculation | Use millimetres, separated physical/billing fields and migration reconciliation |
| P1 | Validity | “30 days” exists as prose only | Add structured validity date and expiry-derived behavior |
| P1 | Fulfilment | No completion event; transport/install are charges | Add one independent job-level completion and separate transport evidence |
| P1 | Home/actions | Dashboard and Relances IA compute overlapping actions and ambiguous totals | Replace with four reconciled KPI definitions and one deduplicated action source |
| P1 | Reminders | Quote/invoice targets use simplistic age/status logic; opening handoff can imply sent/contacted | Derive actions from obligations, pending coverage and explicit contact events |
| P1 | Mobile safety | Drawer/sidebar and responsive cards exist, but long forms lack abandonment protection/context preservation | Add approved mobile navigation, sticky actions, compact summaries and preserved input/list context |

## 2. Required screen and navigation changes

| Current screen | Required change |
|---|---|
| App shell (`src/routes/_app.tsx`) | Rename dashboard to Home; use approved desktop/mobile navigation; move Settings/secondary functions under More on mobile |
| Dashboard | Reduce six mixed tiles to four defined KPIs; make each drill down to exact contributing records; add Urgent/Upcoming/Routine actions and empty states |
| Relances IA | Reframe as full Actions view using the same source as Home; retain AI drafting and explicit contact history; remove competing KPI/balance logic |
| Customers list | Use compact shared customer form, conditional type fields, duplicate warnings and archive-first actions |
| Customer detail | Add edit/archive actions, preselected New quote, chronological history and state-qualified amounts |
| Quote editor | Add inline customer create, chantier section, millimetres, structured validity, optional advance request, separate internal/customer notes and mobile abandonment protection |
| Quote detail/document | Add revision identity, communication/acceptance record, accepted-work summary, amendments, advances, independent states and immutable snapshot preview |
| Quotes list | Replace ambiguous total with state-qualified filters/metrics and actionable validity/follow-up information |
| Invoice detail/document | Distinguish draft/issued, source accepted scope, advance allocation, pending coverage, correction/refund history and snapshot content |
| Payment dialog/history | Support accepted-work advances, pending instruments, collection/rejection, administrative correction and refunds with contextual actions |
| Settings/onboarding | Add fiscal-readiness profile and supported defaults without generic tax configuration |

## 3. Existing functionality that should remain

- Existing authentication entry points and company onboarding concept, subject to recovery/security verification.
- Company-scoped customer, quote, invoice, payment and follow-up foundations.
- Customer name/phone search and phone/WhatsApp shortcuts.
- Quote line support for m², linear metre and piece pricing, with the approved unit changes.
- Fixed discount plus accessory transport and installation charges.
- Printable/PDF-oriented customer documents, after snapshot/privacy corrections.
- Quote duplication as a convenience that creates an independent draft.
- TND three-decimal display pending verification of the exact calculation/rounding contract.
- AI-assisted WhatsApp message drafting, language/tone selection and owner editing.
- Customer commercial history and dashboard/action-query foundations where their definitions can be corrected.
- Transactional quote creation/update and document numbering foundations, strengthened with target validations and guards.

## 4. Redundant or misleading functionality to remove

- Manual lead/active/inactive and low/medium/high risk entry during customer registration until they drive an approved action.
- Irreversible customer Delete action/copy for customers with history.
- Hardcoded 19% VAT default and default “50% advance” quote wording.
- Printing “internal” notes on customer documents.
- Direct editing of offered, rejected or accepted quote content.
- Treating WhatsApp handoff as verified delivery/contact without explicit confirmation.
- Standalone Relances IA balances/KPIs that compete with Home or duplicate obligations.
- Destructive edit/delete of collected payment history.
- Any single quote lifecycle indicator that implies Paid means Completed or Invoiced means Fulfilled.
- Customer-facing Project/Job/production navigation or unsupported service workflows.

## 5. Remaining unresolved launch blockers

| Blocker | Type | Resolution required |
|---|---|---|
| Sensitive-action authority matrix | Product decision | Approve owner/admin versus sales authority in FR-081 |
| Tunisian fiscal documents and issue events | Verified compliance | Complete advance, final-invoice, correction/refund and early-invoice rules |
| TND precision and rounding sequence | Verified compliance | Define authoritative line/base/tax/stamp/document rounding and reconciliation |
| Fiscal stamp and B2B withholding | Verified compliance | Establish applicability, data, calculations, evidence and settlement effect |
| Electronic invoicing | Verified compliance/integration | Establish scope, enrollment, identifiers, transmission status and failure handling |
| Transport documentation | Verified compliance | Define mandatory events, content, numbering and retention |
| Tenant/role enforcement | Security verification | Test deployed policies and every authoritative sensitive transition |
| Historical migration | Data readiness | Inventory deployed historical values and prove zero financial drift/rollback |
| Mobile field validation | Pilot validation | Test representative owners and common quote sizes on smartphones |

## 6. Cross-module inconsistencies in the current implementation

- Customer deletion UI promises references remain, while database references restrict deletion.
- Quote follow-up query targets sent quotes while the quote model also contains a `follow_up` state and Dashboard treats states differently.
- UI quote-to-invoice gating and database conversion gating disagree about required acceptance.
- Customer detail, quote list and Dashboard totals include different state populations, making “quoted” and “pending” amounts non-comparable.
- Payment methods have labels for cheque/traite but no pending collection behavior, so invoices, customers and Dashboard treat commitments as cash.
- Quote/invoice documents use current company/customer data while product history implies issued-document preservation.
- Quote conditions contain an advance request but no advance entity, and current payments require an invoice.
- Lifecycle UI derives invoiced/paid milestones while stored quote status also includes follow-up/rejected; the concepts are not one coherent state machine.
- Invoice cancellation, unique quote/invoice linking and correction behavior do not define a reproducible replacement path.
- Opening WhatsApp may mark a quote sent, while follow-up history separately records communication; neither proves the external action occurred.
- Dashboard “Encaissé ce mois” has no approved treatment for pending instruments, administrative reversals or refunds.
- Customer “Total devisé” and quote list totals may include draft/rejected values that target KPIs explicitly exclude.

## 7. End-to-end acceptance coverage

The normative scenarios are [AS-001 through AS-015](spec.md#end-to-end-acceptance-scenarios). Launch approval requires every P0 scenario plus authorization, compliance and migration gates to pass against a production-like dataset.

Additional regression coverage must preserve existing normal behavior for customer search, quote duplication, printing, WhatsApp drafting, invoice retrieval and company-scoped history while applying the corrected business meanings.

## 8. Consolidated gap register (2026-11-30)

**Sources**: §1–§7 above; `spec.md`, `tasks.md`, `plan.md`, `research.md`, `contracts/`; `ux-audit/ux-workflow-audit.md` and `raw/A1`–`A3`; baseline axe/overflow JSON (`ux-audit/screenshots/baseline/<viewport>/<route>.json`) and `test-environment.md` §6; detector output; the database review of all 26 migrations and the app-code review done this session. **Method**: every claim was re-checked against the working tree on branch `production-safety-pass` (commit `72cbf6e` plus uncommitted changes) by reading code and migrations, by read-only SQL against the test project `wpdqbbpecwxbhrswdyxw` (catalog queries and one ambiguity probe), and by running `tsc`, Vitest and ESLint. Duplicates across reviews are merged into one row per root defect.

**Status**: VERIFIED = confirmed in code, a migration, the test-project catalog or the measured baseline. ASSUMED = depends on runtime behaviour not yet tested; the named task verifies it. **Priority**: P0 = wrong money or data, security, legal or privacy, or blocks a core journey. P1 = major workflow, consistency or accessibility failure. P2 = friction or inconsistency. P3 = polish.

**Paths**: migrations are cited as `<timestamp>:<line>` for `supabase/migrations/<timestamp>_*.sql`; source files are under `src/` (feature folders omitted when the file name is unique). Task IDs are from `tasks.md`; ⛔ marks a gated task.

### 8.1 P0 — wrong money/data, security, legal/privacy, blocked journey

| ID | Area | Gap (root cause) | Evidence | Status | FR / SC / UXR | Task(s) |
|---|---|---|---|---|---|---|
| GR-001 | Authorization | No mutation RPC asserts the caller role; roles are enforced only by RLS on `products`, `companies` UPDATE and `user_roles`, so `sales` has owner authority over payments, invoices, deposits, cancellation and delivery notes. | all RPCs resolve only `current_company_id()`, e.g. `20260626193000:125-136`, `20260612090000:422-433`, `20260611141000:452-463`; `contracts/authorization-matrix.md` | VERIFIED | FR-080, FR-081, FR-082, SC-009, AS-015 | T010, T016, T017, T018, T023, T025 |
| GR-002 | Membership | `set_profile_company_id` only lets the company owner attach themselves and no invitation path exists, so an admin/sales member never gets `profiles.company_id`; `current_company_id()` is null for them and the shell sends them to create-company onboarding (the seed works around this as superuser). | `20260611180000:18-28`; `routes/_app.tsx:171-238`; no invite RPC in any migration | VERIFIED | FR-081, D06.7 | T020, T028 |
| GR-003 | Authorization | Direct table writes bypass the RPC boundary: companies INSERT policy, owner `FOR ALL` on `user_roles`, client-side customers INSERT/UPDATE and companies UPDATE, and `next_document_number` executable by `authenticated` (numbers can be burnt, leaving gaps). | `20260531113423:10-14`; `20260530195450:231`; `20260611150000:205-216`; `20260612090000:137`; `customers.api.ts:27-28`; `settings.api.ts:26`; test project `pg_policies` and `has_function_privilege(...)=true` | VERIFIED | FR-080, FR-086, SC-009 | T012, T019, T026 |
| GR-004 | Environment safety | `npm run dev` (plain `vite dev`) loads `.env.local`, which points at production `srvsmcmgcbbigvfnsdjd`; production guards cover only `dev:qa`, Playwright and the CLI wrapper, so routine local development reads and writes production. | `package.json` script `dev`; `.env.local` contains the production ref (pattern check only, values not read); test-environment.md | VERIFIED | D12, global safety rules | — (new task needed) |
| GR-005 | Tenant isolation | Cross-company isolation of every table and RPC is known only from code reading; no database or deployed test proves it. | test-environment.md §5 (e2e only); no pgTAP | ASSUMED (T011, T121) | FR-080, SC-009, AS-015 | T011, T121 |
| GR-006 | Calculation | `create_quote_with_lines` and `update_quote_with_lines` coalesce a null `p_tax_rate` to 0, silently producing a 0 % VAT quote. | `20260629153000:115`, `:218` | VERIFIED | FR-018, FR-020 | T021, T032 |
| GR-007 | Calculation | `quote_line_total_from_jsonb` defaults a missing quantity to 0 while the insert defaults it to 1, so a line is stored with quantity 1 and total 0. | `20260605152000:23` vs `20260629153000:184`, `:309` | VERIFIED | FR-017, FR-018 | T013, T015, T021 |
| GR-008 | Calculation | No rounding contract exists: quote amounts are unbounded `numeric`, `invoice_lines` recompute `line_total` from quote lines into `numeric(13,3)`, and the invoice header copies the unrounded `quotes.total`, so header and line sums can diverge. | `20260629153000:152-158`; `20260629170000:22-26`, `:140-145`; `20260612090000:758`; research Part A | VERIFIED (code); drift ASSUMED (T015) | FR-018, SC-005 | T013, T014, T015, T021, T022, ⛔T089 |
| GR-009 | VAT defaults | VAT 19 % is hard-coded in the form, the edit fallback, Settings and the column defaults of `companies.default_tax` and `quotes.tax_rate`; the quote form never reads `companies.default_tax`. | `QuoteForm.tsx:55`; `quotes.api.ts:269`; `SettingsPage.tsx:100`; `20260530195450:21`, `:83`; test project column defaults = 19 | VERIFIED | FR-020 | T040, T041, T088, ⛔T048 |
| GR-010 | Advance request | Conditions are prefilled with "Devis valable 30 jours. Acompte 50% à la commande." and no structured advance request exists, so a 50 % advance is promised by default and requested-versus-received cannot be shown. | `QuoteForm.tsx:50`; no advance-request columns | VERIFIED | FR-021, FR-022, FR-023, FR-035, AS-004 | T041, T062, T063 |
| GR-011 | Privacy | Customer documents render the raw quote record with no output whitelist: `quotes.notes` (labelled "Notes internes") prints under "Notes :", the internal status badge prints, and duplicate/amendment copy internal notes forward. | `QuoteTotalsCard.tsx:76`; `QuoteDocument.tsx:31`, `:122-126`; `quotes.api.ts:390`, `:447` | VERIFIED | FR-012 | T034, T040, T046 |
| GR-012 | Dimensions | Dimensions are entered and stored in metres ("(m)", step 0.01) and piece lines hide them; a joiner typing 1200 for 1200 mm gets a total 10^6 too large with no guard. | `QuoteLineEditor.tsx:310`, `:322`; `quote-calculations.ts:12-18`; `QuoteDocument.tsx:71-75` | VERIFIED | FR-013, FR-014, FR-015, FR-017, UXR-006 | T040, T042, T114, ⛔T117 |
| GR-013 | Offer integrity | Sent and rejected quotes stay editable in place in the UI and the database, and no revision entity exists, so offered terms are not reproducible. | `quote-capabilities.ts:27`; `EditQuotePage.tsx:68`, `:88`; `20260611180000:261-270`, `:298-310`; `20260629153000:238` | VERIFIED | FR-026, FR-028, SC-003 | T040, T050, T055, T060 |
| GR-014 | Snapshots | Documents read mutable data: the quote document joins live customer/company, invoice header amounts (discount, transport, installation, tax) and customer/company are never snapshotted, and the invoice page and print fall back to live `quote_lines` although `invoice_lines` exist. | `quotes.api.ts:157-159`; `20260612090000:741-767`; `InvoiceDetailPage.tsx:112`, `:758`; `InvoiceDocument.tsx:86` | VERIFIED | FR-011, FR-083, SC-003 | T055, T083, T086 |
| GR-015 | Acceptance | Acceptance is a bare status change with no date, method, accepting person or evidence, and the dialog shows nothing about what is accepted. | `QuoteDetailPage.tsx:1263-1279`; `20260629143000:28-134` | VERIFIED | FR-029, FR-030, FR-031, FR-032, UXR-009 | T051, T056, T059 |
| GR-016 | Contact evidence | Contact and sending are recorded before they happen: both composers write `sent_at` and status `waiting` before `window.open(wa.me)`, `sendWhatsApp(markAsSent)` marks the quote sent on opening, and "Marquer comme envoyé" records no method or business date (A1 J3, A3 Flow A, audit §4). | `WhatsAppRelanceComposer.tsx:118-123`; `FollowUpsPage.tsx:362-368`; `QuoteDetailPage.tsx:301-318` | VERIFIED | FR-027, FR-075, UXR-008 | T058, T109, T145 |
| GR-017 | Payments | No instrument state exists: cheques and traites count as collected at once in `sync_invoice_totals`, the deposit cap, Home cash and customer totals, and the deposit dialog takes the method as free text. | `20260612090000:148-190`, `:245-263`; `QuoteDetailPage.tsx:1326-1331`; `dashboard.api.ts:38-43` | VERIFIED | FR-036, FR-037, FR-038, FR-039, FR-040, FR-042, AS-002, AS-003 | T052, T054, T064, T065, T066, T068 |
| GR-018 | Payments | Collected payments can be edited in place (`update_payment` accepts any payment; pencil in history) and voided in one tap with a hard-coded reason, so receipt history is mutable and void is not distinct from rejection or correction. | `20260612090000:475-626`; `PaymentHistory.tsx:104-109`; `PaymentDialog.tsx:103`; `QuoteDetailPage.tsx:432`, `:1177` | VERIFIED | FR-056, FR-057, FR-058, FR-066, SC-007, AS-010 | T052, T064, T066, T148 |
| GR-019 | Amendments | Amendments are independent quotes created on one tap with a blank 0Ã—0 line: the parent need not be accepted, parent totals are never combined, the invoice uses only the parent `total`, invoicing is never blocked, and `invoices.source_amendment_id` is never set. | `quotes.api.ts:372-422`; `QuoteDetailPage.tsx:351-369`, `:653`; `20260612090000:758`; test project: 0 invoices with `source_amendment_id` | VERIFIED | FR-044, FR-045, FR-046, FR-047, FR-052, AS-005, AS-006, SC-002 | T072, T073, T076, T078 |
| GR-020 | Invoicing | `create_invoice_from_quote` issues a numbered invoice at once with no draft, preview, advance-allocation display, amendment gate, fiscal-readiness gate or irreversibility statement. | `20260612090000:681-795`; `ConvertToInvoiceDialog.tsx` | VERIFIED | FR-052, FR-053, FR-059, FR-066, FR-085, SC-004, SC-011 | T075, T083, T084, T086, T087 |
| GR-021 | Fiscal data | No fiscal model exists: no company fiscal profile or readiness state, no customer type or tax id, no fiscal stamp, no B2B withholding and no e-invoicing fields. | no such columns in the 26 migrations; `SettingsPage.tsx:82-110` (free-text tax id) | VERIFIED | FR-001, FR-004, FR-008, FR-085, FR-086 | T084, T085, T088, ⛔T090, ⛔T091, ⛔T092 |
| GR-022 | Cancellation | Accepted work is cancelled by choosing "Annulé" in the work-status select, with no settlement summary of collected or pending money, no reason and no date. | `20260629120000:16-107`; `QuoteDetailPage.tsx:1367-1377`; `quote-workflow.ts:8` | VERIFIED | FR-060, FR-066, AS-009 | T095, T096, T098 |
| GR-023 | Refunds | No refund or overpayment concept exists (no table, RPC or derived overpayment), so a decrease below collected advances or a cancellation cannot be settled. | no refund objects in migrations; A2 J7 | VERIFIED | FR-061, FR-062, FR-064, FR-065, AS-006, AS-009, SC-007 | T095, T096, T097 |
| GR-024 | Home KPIs | Home shows six non-approved tiles: cash counts every non-voided payment including pending instruments, "Devis acceptés" is an all-time count including invoiced quotes, and no tile opens filtered records. | `DashboardPage.tsx:35-80`; `dashboard.api.ts:38-43`, `:57`; `KpiTile.tsx:10` | VERIFIED | FR-069, FR-070, FR-071, FR-072, SC-005 | T103, T105, T107 |
| GR-025 | Data migration | The production data shape (metre dimensions, free-text methods, notes content, invoices without header snapshot) is unknown, so the mm, method and snapshot migrations cannot yet be proven drift-free. | research Part C G-MIG-01 | ASSUMED (T115, T117) | FR-087, AS-013 | T009, T114, T115, T116, ⛔T117 |
| GR-026 | Test harness | The `pgtap` extension is absent on the test project and no Node pgTAP runner exists, so none of the database tests gating Phase 1 (T004–T015) can run. | test project: no `pgtap` in `pg_extension`; test-environment.md §7 | VERIFIED | Constitution VII, SC-008 | T004, T005 |

### 8.2 P1 — major workflow, consistency or accessibility failure

| ID | Area | Gap (root cause) | Evidence | Status | FR / SC / UXR | Task(s) |
|---|---|---|---|---|---|---|
| GR-027 | Authorization | The companies UPDATE policy is owner-only, so Admin cannot edit company or fiscal settings although the matrix grants it. | `20260531113423:33-38`; test project `pg_policies` | VERIFIED | FR-081, D06.7 | T019, T088 |
| GR-028 | Authorization (UI) | The UI never loads the member role (`use-auth` exposes none), so no button, menu or Settings section is gated and Sales sees and attempts every financial and fiscal action. | `hooks/use-auth.tsx:5-19`; `SettingsPage.tsx:82-110` | VERIFIED | FR-082, D06.7, UXR-002 | T024, T025, T028, T088 |
| GR-029 | Customers | The customer UPDATE RLS `WITH CHECK archived_at is null` is inverted: a direct UPDATE can un-archive by clearing `archived_at` without audit, and every edit on an archived row is blocked. | `20260611150000:209-216`; test project `pg_policies` | VERIFIED | FR-006 | T019, T030 |
| GR-030 | Customers | Deleting any customer is impossible (`trg_prevent_customer_delete` always raises, on top of `trg_prevent_delete_active_customer`), so a never-used mistaken record cannot be deleted, while the UI shows a Trash icon that archives. | `20260611150000:362-375`; `20260611141000:105-137`; test project triggers; `CustomersPage.tsx:196`, `:217` | VERIFIED | FR-006 | T030, T035, T038, T119 |
| GR-031 | Customers | The customer model has no Particulier/Entreprise type, conditional fields or duplicate warning, and registration still asks for Statut and Niveau de risque. | `CustomersPage.tsx:300-371`; no type columns | VERIFIED | FR-002, FR-003, FR-004, FR-005, UXR-007 | T030, T031, T035, T036, T037 |
| GR-032 | Customer workspace | "Nouveau devis" does not pass the customer, totals mix every state and ignore quote advances, and the workspace has no edit or archive action. | `CustomerDetailPage.tsx:67-70`, `:101`, `:230` | VERIFIED | FR-007, FR-039, UXR-007 | T038, T041, T111 |
| GR-033 | Quote core | Quotes have no chantier fields (label, installation address, site contact, private site notes) defaulted once from the customer. | no such columns; `QuoteForm.tsx:141-148` | VERIFIED | FR-009, FR-010, FR-011 | T032, T040, T041 |
| GR-034 | Quote core | Validity exists only as prose ("30 jours"): no `valid_until`, no expiry and no reconfirmation path. | `QuoteForm.tsx:50`; no `valid_until` column | VERIFIED | FR-024, FR-033, AS-007, AS-008 | T040, T041, T051 |
| GR-035 | Editor safety | No editor protects unsaved work (0 `useBlocker`/`beforeunload`), "Annuler" discards silently and validation is toast-only with no line pointer. | `QuoteForm.tsx:74-87`, `:191`; grep of `src/` | VERIFIED | FR-025, UXR-015 | T041, T045, T143 |
| GR-036 | Calculation (TS) | Money is derived in at least five TS places with different formulas (quote page, `quote-workflow`, `quote-lifecycle`, `invoice-domain` `max()` rule, `payment-calculations`), so "Reste devis", "Solde facture" and the invoice balance disagree. | `QuoteDetailPage.tsx:219-221`, `:889`, `:1143`; `invoice-domain.ts:102-108` | VERIFIED | FR-018, FR-039, SC-005, UXR-005 | T022, T067, T068, T146 |
| GR-037 | Money display | "Paiement: Non facturé" is derived from invoice existence while advances are collected, and the Overview keeps the pre-payment "Reste devis" after invoice payments. | `QuoteDetailPage.tsx:889`, `:1729-1734` | VERIFIED | FR-039, FR-048, UXR-005 | T067, T079 |
| GR-038 | Next action | The primary button and the "Prochaine étape" text come from two functions that contradict each other in three states, and the text is hidden below 640 px. | `QuoteDetailPage.tsx:502`, `:1599-1670`; `detail/QuoteCaseHeader.tsx:115` | VERIFIED | UXR-002 | T126, T135, T142, T144 |
| GR-039 | Send flow | The quote workspace has no send action: `sendWhatsApp` is never called and `QuoteStatusActions` (with WhatsApp send) is imported nowhere, forcing a PDF or Relances detour. | `QuoteDetailPage.tsx:301`; `QuoteStatusActions.tsx:37` (no importer) | VERIFIED | FR-026, FR-027, UXR-008 | T058 |
| GR-040 | Payments | Advances cannot be recorded on the quote once an invoice exists (UI and RPC), so final payments force a route change to the invoice and back. | `quote-capabilities.ts:36`; `20260626193000:153-160`; `InvoiceDetailPage.tsx:179-186` | VERIFIED | FR-079, UXR-010 | T065, T087, T146 |
| GR-041 | Invoicing | `create_invoice_from_quote` lost the `total > 0` check present in `20260611180000:385`, so zero-total invoices can be created and consume FAC numbers. | `20260612090000:681-795` | VERIFIED | FR-085, FR-086 | T075, T083 |
| GR-042 | Invoice cancel | `cancel_invoice` rejects any invoice with any payment row (voided included) or status other than `unpaid`, so overdue-at-creation and deposit-partial invoices can never be cancelled, and the UI disables the button without a reason. | `20260611141000:474-485`; `InvoiceDetailPage.tsx:109-111`, `:200` | VERIFIED | FR-059, FR-060, FR-066 | T083, T146 |
| GR-043 | Invoice status | `overdue` is stored and recomputed only when payments change (no scheduler; `pg_cron` absent), while the UI recomputes it from `due_date`, so database status, `cancel_invoice` and SQL consumers disagree with the screen. | `20260612090000:187`; `invoice-domain.ts:111-116`; test project: no `pg_cron` | VERIFIED | FR-039, FR-067, SC-005 | T105 |
| GR-044 | Correction documents | `credit_note` and `supplementary_invoice` exist only as a column value; the non-negative CHECKs, the one-active-invoice-per-quote unique index and FAC-only numbering would block them once an RPC exists. | `20260629170000:3-11`; `20260604223000:189-194`; `20260611150000:328-330` | VERIFIED | FR-054, FR-086 | ⛔T100 |
| GR-045 | Fulfilment | `work_status` has seven production states with no transition rules, omitting the planned date clears it, delivered quantities mark "Production" complete, and completion has no mode or business date. | `20260629120000:16-107`; `quote-workflow.ts:124-130`; `QuoteDetailPage.tsx:1402-1435` | VERIFIED | FR-048, FR-049, FR-050, FR-055 | T074, T080, T081 |
| GR-046 | Transport | Delivery notes allow partial line quantities, `cancel_delivery_note` cancels delivered notes, and `delivery_note_lines.source_invoice_line_id` is unused and has no FK. | `20260612090000:827`, `:1198-1209`; `CreateDeliveryNoteDialog.tsx:153` | VERIFIED | FR-051, FR-055 | T082 |
| GR-047 | Audit trail | Quote create/update write no `document_events`, and `create_quote_with_lines` stores a client-supplied `p_created_by`. | `20260629153000:160-191`, `:280-316` | VERIFIED | FR-031, FR-084 | T010, T018, T020 |
| GR-048 | Concurrency | Protected transitions rely on `FOR UPDATE` row locks, but nothing proves that a double deposit or double confirmation cannot both succeed. | `20260626193000:131-136`; no test | ASSUMED (T053) | FR-082, edge cases | T053 |
| GR-049 | Actions | Home, Relances and customer detail compute actions with three rule sets: no ranking or deduplication, a silent 5-row cap per group, "pending quote" = `sent` in Relances but `sent`+`follow_up` on Home, quote age from `created_at`, and "Montant à risque" adds quote totals to receivables. | `dashboard.api.ts:102-133`, `:116`; `follow-ups.api.ts:25`; `FollowUpsPage.tsx:97`, `:133` | VERIFIED | FR-067, FR-068, FR-073, SC-006 | T103, T104, T105, T106, T107, T108 |
| GR-050 | Actions | A financial obligation can be dismissed by setting its follow-up to "Clôturé", which removes an overdue invoice from Today. | `FollowUpsPage.tsx:126` | VERIFIED | FR-074 | T103, T108 |
| GR-051 | Composer | A second, divergent WhatsApp composer in `FollowUpsPage` has no missing-phone guard (opens `wa.me/` with no number) and shows English error toasts. | `FollowUpsPage.tsx:278-534`, `:332`, `:355`, `:368` | VERIFIED | FR-075, UXR-003 | T109 |
| GR-052 | Loading/empty | Home shows confident zeros while loading or on error, a new workshop reads "Tout est à jour 👌", Relances says "Tout est sous contrôle ✨" while loading or failing, and errors are raw toasts with no retry. | `DashboardPage.tsx:21-67`; `ActionCockpit.tsx:39`; `FollowUpsPage.tsx:221` | VERIFIED | FR-076, SC-012, UXR-014 | T107, T136, T151 |
| GR-053 | Auth shell | The `_app` shell shows "Chargement." until `getSession()` and the `profiles` fetch resolve, with no timeout or error state, and a failed profile load is treated as "no company". | `hooks/use-auth.tsx:28-56`; `routes/_app.tsx:70`; test-environment.md §6 | VERIFIED | UXR-014 | — (T024 should absorb) |
| GR-054 | Navigation | The shell has 9 sidebar entries including the excluded Produits, Travaux, Bons de livraison and "Relances IA", no mobile bottom bar, an unlabelled top-left hamburger, a drawer that stays focusable when closed, and a duplicated h1 on every page. | `routes/_app.tsx:46-54`, `:84-98`, `:156-159` | VERIFIED | FR-077, FR-078, FR-079, UXR-001 | T110, T134, T140 |
| GR-055 | Mobile layout | Primary content relies on horizontal scrolling: page overflow on `/delivery-notes` (418 px at 360, 417 at 390) and `/delivery-notes/:id` (463 at 360), plus fixed-width inner scrollers (lifecycle strip 760, invoice stepper and lines 620, delivery grid 760, payment table). | baseline `mobile-360/delivery-notes*.json`, `mobile-390/delivery-notes.json`; `QuoteLifecycleStrip.tsx:15`; `InvoiceDetailPage.tsx:500`, `:602`; `CreateDeliveryNoteDialog.tsx:153`; `PaymentHistory.tsx:70` | VERIFIED | SC-010, AS-014, UXR-012 | T066, T082, T127, T140, T142, T146, T152 |
| GR-056 | Accessibility | Token colours fail AA (warning 2.05:1, success 2.50:1, accent 2.64:1, destructive 4.07:1) and the focus ring is 1 px at about 2.6:1; axe `color-contrast` fails on 28 pageÃ—viewport captures. | `styles.css:68-80`; baseline json; detector `detect-login-1440x900.json` | VERIFIED | WCAG 1.4.3, 1.4.11, UXR-013 | T125, T128, T132, T140 |
| GR-057 | Accessibility | Controls lack accessible names: axe `button-name` (critical) on 31 captures, `label` on 6 (`/quotes/new`, `/settings`) and `link-name` on 4; only 5 `aria-label`s exist and labels are not bound to inputs. | baseline json; grep `aria-label` = 5 | VERIFIED | WCAG 4.1.2, 1.3.1, UXR-013 | T132, T138, T140 |
| GR-058 | Accessibility | List rows are clickable `div`s (customers `role="button"` without `tabIndex`) containing controls, giving `nested-interactive` on 15 captures and rows that are not links. | `CustomersPage.tsx:141`; `WorkPage.tsx:194-284`; baseline json; test-environment.md §6 | VERIFIED | WCAG 2.1.1, 4.1.2, UXR-013 | T138, T140 |
| GR-059 | Touch targets | Buttons default to 36 px, `size="sm"` (32 px) is used 53 times, and text is 10–11 px in 22 places, below the 44 px and readable-outdoors targets. | `components/ui/button.tsx:21-24`; grep counts | VERIFIED | UXR-013 | T132, T140 |
| GR-060 | Sheets | Create and record tasks use centred dialogs (`Drawer`/`Sheet` have 0 usages), which the mobile keyboard can cover (e.g. "Ajouter" in the customer dialog). | grep: 0 imports of `ui/drawer` or `ui/sheet` in features | ASSUMED (T143, T145) | UXR-003, FR-025 | T036, T059, T065, T133 |
| GR-061 | Types | `src/integrations/supabase/types.ts` is stale (no `invoice_lines`, `source_amendment_id` or follow-up RPCs) and about 40 `(supabase as any)` casts in 9 API files hide schema drift. | grep `types.ts`; casts in the `customers`, `dashboard`, `delivery-notes`, `follow-ups`, `invoices`, `payments`, `products`, `quotes` API files | VERIFIED | maintainability | T006, T029 |
| GR-062 | AI | The AI follow-up server function has no rate limiting (open TODO) and returns the raw gateway body in its error. | `lib/ai.functions.ts:51-53`, `:100` | VERIFIED | FR-075, security | T120 |

### 8.3 P2 — friction or inconsistency

| ID | Area | Gap (root cause) | Evidence | Status | FR / SC / UXR | Task(s) |
|---|---|---|---|---|---|---|
| GR-063 | Error mapping | The deposit cap is enforced only in a trigger that raises 42501 "Deposit quote does not belong to the payment company/customer" for an over-cap amount, no RPC returns a stable `DETAIL` code, and the UI disables Save silently. | `20260612090000:254-262`; `QuoteDetailPage.tsx:1349-1353` | VERIFIED | FR-082, UXR-014 | T027, T064 |
| GR-064 | RPC hygiene | Two `set_quote_status` overloads exist; any 2-argument call fails as "not unique", so the never-dropped `(uuid,text)` version is dead and breaks every 2-argument client. | test project: 2 overloads and `42725 function public.set_quote_status(uuid, text) is not unique`; `20260611180000:161`; app passes `p_reason` (`quotes.api.ts:300-304`) | VERIFIED (SQL); PGRST203 ASSUMED (T010) | FR-082 | T018 |
| GR-065 | Catalogue | `products.product_type` is free text ("Pergola aluminium") while `quote_lines.product_type` is an enum, so the selector forces `autre`/"Cuisine" (losing the type) and any pass-through would fail the cast. | `20260629153000:9`, `:180`; `products.helpers.ts:33-34`; `20260530195450:8` | VERIFIED (code); cast failure ASSUMED (T032) | FR-014, FR-017 | T044 |
| GR-066 | Archive | `archive_quote` raises on every accepted quote, so cancelled accepted work can never be archived. | `20260611141000:387-395` | VERIFIED | matrix `quote.archive`, FR-060 | T096 |
| GR-067 | Line editor | Each line starts with three selects and resets to Cuisine/Fenêtres/m², removal has no confirmation, cards are index-keyed and the collapsed summary omits dimensions and quantity. | `quote-calculations.ts:12-18`; `QuoteLineEditor.tsx:114`, `:194-228`, `:401` | VERIFIED | FR-017, UXR-006 | T042, T143 |
| GR-068 | Units | `forfait` is offered as a fourth unit outside the approved m², ml and piece set. | `shared/lib/format.ts:36`; `20260629153000:3` | VERIFIED | FR-014, F-04 | T043 |
| GR-069 | Inputs | Numeric and phone fields have 0 `inputMode` and money fields start at "0". | grep `inputMode` = 0; `QuoteTotalsCard.tsx:43-72`; `QuoteDetailPage.tsx:1309-1317` | VERIFIED | UXR-013 | T036, T042, T065, T132 |
| GR-070 | Payment dialog | Two payment dialogs diverge; the "50 %" quick button means 50 % of the remaining balance and "Personnalisé" sets the amount to 0. | `PaymentDialog.tsx:145-164`; `QuoteDetailPage.tsx:1309-1331` | VERIFIED | UXR-010 | T065 |
| GR-071 | Workspace layout | The draft and offered workspace shows 4 tabs, 11 Overview cards, the total up to 5 times and duplicated "⋯" menus listing disabled items. | `QuoteDetailPage.tsx:855-913`; `detail/QuoteCaseHeader.tsx:149-186`; `detail/QuoteCommercialTab.tsx:62-88` | VERIFIED | UXR-002, UXR-004 | T079, T142 |
| GR-072 | Copy (workflow) | After acceptance the primary becomes "Démarrer le travail" and the dialog points to "la section Travaux", an excluded module. | `QuoteDetailPage.tsx:1268`, `:1650` | VERIFIED | FR-055, FR-079 | T059, T079, T081 |
| GR-073 | Invoice page | The invoice page is a second workspace: a hard-coded "Envoyee" badge on every non-draft state, an unreachable `issued` status, 4 tabs, a back link to the list and `<a href>` full reloads to the quote. | `InvoiceDetailPage.tsx:53`, `:179-186`, `:222`; `invoice-domain.ts:132-139` | VERIFIED | FR-079, UXR-011 | T086, T146 |
| GR-074 | Delivery UX | Creating a delivery note routes away and its back link lands on the list; the list prints "Facture –" for quote-sourced notes and "Marquer comme livré" has no date. | `CreateDeliveryNoteDialog.tsx:126`; `DeliveryNoteDetailPage.tsx:88-94`, `:129-149`; `DeliveryNotesPage.tsx:62-63` | VERIFIED | FR-051, FR-079, UXR-003 | T082 |
| GR-075 | Work page | The Work page shows "Accepte le {updated_at}" instead of the acceptance date and re-derives the quote workflow per card. | `WorkPage.tsx:226` | VERIFIED | FR-055, FR-079 | T081, T110 |
| GR-076 | Home | The Home cockpit has a "partially delivered" action group although partial fulfilment is excluded at launch. | `ActionCockpit.tsx:142-147`; `dashboard.api.ts:162` | VERIFIED | FR-055 | T107 |
| GR-077 | Quotes list | The quotes list has 6 filter chips, "Commercial" filler text, redundant "⋯" items, titles alternating between project and number, and no validity or waiting-since signal. | `QuotesPage.tsx:38-45`, `:245`, `:277`, `:327-351` | VERIFIED | spec §Quotes list, UXR-016 | T111, T149 |
| GR-078 | Login | Login is not a `<form>` (Enter does not submit), has no `autocomplete`, no password recovery, raw English errors in toasts and a full page reload. | `auth/LoginPage.tsx:23`, `:35`, `:41`, `:98-125` | VERIFIED | UXR-013, UXR-014, gap §3 | — (new task needed) |
| GR-079 | Errors | Raw or English backend messages reach users (dashboard toasts, onboarding "Creation entreprise: {error}", AI errors, Supabase auth). | `DashboardPage.tsx:21`, `:27`; `routes/_app.tsx:194`; `lib/ai.functions.ts:100` | VERIFIED | UXR-014 | T027, T137, T152 |
| GR-080 | Accessibility | axe reports `aria-progressbar-name` on 7 captures (`/work`, `/invoices`) and `scrollable-region-focusable` on the quote detail at mobile widths. | baseline `*/work.json`, `*/invoices*.json`, `mobile-*/quotes-detail.json` | VERIFIED | WCAG 4.1.2, 2.1.1 | — (T138 should absorb) |
| GR-081 | Schema hygiene | `follow_ups` invoice, quote and created_by FKs are still NOT VALID, and the `user_roles (user_id, company_id)` unique constraint is added only when no duplicates exist (present on test, unproven on production). | test project: NOT VALID `follow_ups_created_by_fkey`, `follow_ups_invoice_id_fkey`, `follow_ups_quote_id_fkey`; `20260604223000:96-113`, `:253-283` | VERIFIED | FR-080, FR-081 | T017, T119 |
| GR-082 | Invoice lines | The `20260629170000` backfill built `invoice_lines` for historical invoices from current quote lines without marking them as backfilled. | `20260629170000:52-94`; test project: 7 rows | VERIFIED | FR-083, FR-087 | T116 |
| GR-083 | Cache | Paying on the invoice page does not invalidate the quote queries, so the quote workspace can show stale money on return. | `payments/useInvoicePayments.ts:11-16` | VERIFIED (code); visible effect ASSUMED (T145) | UXR-005 | — (T068 should absorb) |
| GR-084 | RTL | The app has 279 physical-direction classes, 0 logical ones and no `dir` on `<html>`. | detector `code-metrics.json`; `routes/__root.tsx:95` | VERIFIED | D08, R-16 | T130, T152 |
| GR-085 | Visual system | A generic navy and orange shadcn system in two dialects: Inter and Plus Jakarta from the Google CDN, 36 unloaded `font-black` uses, 16 radii, 54 hard-coded colours and 8 local status maps plus 3 `STATUS_META` copies. | detector `detect-src.json` (`__root.tsx:83`, `styles.css:117`); `code-metrics.json` | VERIFIED | D08, D09 | T128, T129, T131 |
| GR-086 | Brand | "PVALUX" still appears 22 times in 18 files (login, shell, titles, onboarding placeholder). | `LoginPage.tsx:70`, `:80`, `:87`; `routes/_app.tsx:94`; `routes/login.tsx:6` | VERIFIED | D08 | T137 |
| GR-087 | Field conditions | Readability in sunlight and one-handed use on site are unvalidated. | audit A3 persona notes | ASSUMED (T123) | SC-001, SC-010 | T123 |

### 8.4 P3 — polish

| ID | Area | Gap (root cause) | Evidence | Status | FR / SC / UXR | Task(s) |
|---|---|---|---|---|---|---|
| GR-088 | RPC hygiene | `create_quote_with_lines` declares `p_quote_type` and `p_created_by` without defaults and inserts them verbatim, so an explicit null violates `NOT NULL` instead of falling back to `initial`. | `20260629153000:99-100`, `:168`; `20260604195838:14-16` | VERIFIED | FR-082 | — (T040 should absorb) |
| GR-089 | Dead code | `QuoteLifecycleStepper` and `QuoteDetailTabs` are imported but unused, the local `QuoteCaseHeader` and `QuoteDocumentTab` are never rendered, `QuoteStatusActions` and `sendWhatsApp` are orphaned, and `lib/api/example.functions.ts` remains. | `QuoteDetailPage.tsx:73`, `:105`, `:301`, `:719`, `:938`; `QuoteStatusActions.tsx:37` | VERIFIED | maintainability | T061, T119 |
| GR-090 | Schema hygiene | `audit_payment_creation` is redefined identically in two consecutive migrations, and two triggers block customer deletion. | `20260612090000:628`; `20260612091000:5`; `20260611141000:135`; `20260611150000:373` | VERIFIED | maintainability | T119 |
| GR-091 | Copy | User-facing French is unaccented in many strings ("Envoyee", "Emise", "Accepte le", "Cloture", "A demarrer") and the UI contains emoji. | `InvoiceDetailPage.tsx:53`, `:222`; `WorkPage.tsx:226`; `WhatsAppRelanceComposer.tsx:27`; `ActionCockpit.tsx:39` | VERIFIED | R-20 | T137, T152 |
| GR-092 | Document print | The quote document prints dimensions without a unit, and "Transport + Pose" is merged in the editor summary but split on the document. | `QuoteDocument.tsx:71-75`, `:99-110`; `QuoteTotalsCard.tsx:97-100` | VERIFIED | FR-017 | T046 |
| GR-093 | Lint | `npm run lint` fails with 74 prettier (CRLF) errors in two design-preview scripts under `Artissant-One-Specification/docs/design/previews/`, plus 7 `react-refresh` warnings; `tsc` passes and Vitest passes 52 tests in 12 files. | run 2026-11-30: `npx eslint .`, `npx tsc --noEmit` (exit 0), `npx vitest run` | VERIFIED | quickstart standard gate | — (T139 should absorb) |

### 8.5 Findings without a covering task

Rows whose fix is not stated in any existing task text, including rows where a listed task touches the area but does not cover this defect. `tasks.md` is not edited here; each proposal names the task that should absorb the fix or asks for a new task.

| ID | Priority | Proposal |
|---|---|---|
| GR-004 | P0 | New task needed (Phase 0): make plain `npm run dev` target the test project or require an explicit production opt-in, and extend the production guard to `vite dev`. |
| GR-026 | P0 | T005 (or a new Phase 0 task): install `pgtap` on the test project and build `scripts/pgtap.mjs` and `scripts/test-db-reset.mjs` (R-01); T005 assumes a runner exists. |
| GR-030 | P1 | T035: drop `trg_prevent_customer_delete` when adding `delete_unused_customer`; T119 (Phase 7) is too late for T030 (Phase 2). |
| GR-041 | P1 | T083: restore the `total > 0` guard in the draft and issue RPCs; T075 asserts it. |
| GR-043 | P1 | T105: derive overdue in `v_invoice_balances` from `due_date` instead of storing it, or schedule a refresh. |
| GR-044 | P1 | ⛔T100: include relaxing the non-negative CHECKs and the active-invoice unique index, and a separate numbering series. |
| GR-053 | P1 | T024: add a timeout and an error and retry state to `use-auth` while it adds the role. |
| GR-061 | P1 | T006: its cast list names 3 files; the casts are in 9 API files. |
| GR-063 | P2 | T064: raise `amount_exceeds_remaining` (P0001 with `DETAIL`) from the cap check; T027 then maps it. |
| GR-065 | P2 | T044: decide the type mapping (catalogue text to the `product_type` enum, or `quote_lines.product_type` to text). |
| GR-066 | P2 | T096: allow archiving accepted work after a confirmed cancellation. |
| GR-077 | P2 | T111: add validity and waiting-since signals and reduce the filters; T111 covers state metrics only. |
| GR-078 | P2 | New task needed (Phase 1B): login as a real form with `autocomplete`, inline French errors and a password-recovery path. |
| GR-080 | P2 | T138: name progress bars and make scrollable regions focusable. |
| GR-081 | P2 | T119: validate the three `follow_ups` FKs after orphan cleanup. |
| GR-082 | P2 | T116: also flag the already-backfilled `invoice_lines` rows (it covers header snapshots only). |
| GR-083 | P2 | T068: invalidate quote queries from the invoice payment hooks, or use one shared money query key. |
| GR-088 | P3 | T040: give `p_quote_type` a default (`initial`) when extending the create RPC. |
| GR-089 | P3 | T119 or T061: add `QuoteDetailTabs`, the local `QuoteCaseHeader` and `QuoteDocumentTab`, `QuoteStatusActions` and `sendWhatsApp` to the dead-code list. |
| GR-093 | P3 | T139: exclude or format `Artissant-One-Specification/docs/design/previews/*.mjs` so the lint gate is meaningful. |

### 8.6 Corrections to earlier review claims

| Claim | Finding in the current tree |
|---|---|
| DB review item 21 and T119 ("duplicate `audit_payment_creation` trigger") | False. The test project has exactly one trigger (`trg_audit_payment_creation`); the function body was redefined identically in `20260612090000:628` and `20260612091000:5`. There is no double audit row; only the redundant migration remains (GR-090). |
| DB review item 3 ("2-arg `set_quote_status` calls likely ambiguous; the 2-arg version skips draft→sent validation") | Ambiguity confirmed at SQL level: a 2-argument call raises `42725 ... is not unique` on the test project. The 2-argument body is therefore unreachable, so the validation bypass cannot happen; the app always passes `p_reason` and resolves to the 3-argument version. Downgraded to P2 hygiene (GR-064). Only the PostgREST `PGRST203` response remains untested. |
| Audit §2.4 ("horizontal scrolling appears in 5 places") | Partly outdated. Page-level overflow was measured only on `/delivery-notes` and `/delivery-notes/:id`. The lifecycle strip, invoice stepper and lines, and payment table are contained inner scrollers (no page overflow at 360/390 px), which still violate SC-010 because primary financial content needs horizontal scrolling. |
| Baseline captures at `mobile-390` for detail routes | Unreliable. `customers-detail.png`, `delivery-notes-detail.png` and `invoices-detail.png` at 390 px are byte-identical in size to the matching list captures, and `/delivery-notes/:id` overflows at 360 px but not at 390 px; `desktop-1440/customers-detail.json` equals the list JSON. These were probably captured before navigation finished. This register uses the 360 px values; T002a should re-capture. |
| §1 "Advances — Payments require an invoice" | Outdated. `record_quote_deposit` records advances on accepted quotes without an invoice (`20260626193000:108-212`). The gap is now instrument state, allocation and post-invoice recording (GR-017, GR-018, GR-040). |
| §1 "Invoice gate — conversion does not consistently require accepted state" and §6 "UI and database gating disagree about required acceptance" | Outdated. `create_invoice_from_quote` requires `accepted` (`20260612090000:719-723`) and the UI `canCreateInvoice` requires `accepted` (`quote-capabilities.ts`). The remaining gate gaps are draft/issue, amendments and fiscal readiness. |
| §1 "Quote integrity — update operation only blocks invoiced quotes" | Partly outdated. The content-lock triggers also block accepted and archived quotes (`20260611180000:261-310`); sent and rejected quotes remain editable. |
| §6 "Customer deletion UI promises references remain, while database references restrict deletion" | Outdated. The UI now archives (dialog "Archiver le client", `CustomersPage.tsx:217-234`) and the database blocks every delete through a trigger, including never-used records. |
| T006 scope ("replace the `(supabase as any)` casts in follow-ups, invoices and products") | Incomplete. About 40 casts exist across 9 API files (customers, dashboard, delivery-notes, follow-ups, invoices, payments, products, quotes). |
| Audit A3 line references (`FollowUpsPage.tsx:135` "Montant à risque") | Line drift only: the sum is at `:133` in the current tree. The finding itself holds. |

### 8.7 Counts

Rows per priority and status ("VERIFIED (part ASSUMED)" = the defect is confirmed in code but its runtime effect needs the named test):

| Priority | VERIFIED | VERIFIED (part ASSUMED) | ASSUMED | Total |
|---|---|---|---|---|
| P0 | 23 | 1 | 2 | 26 |
| P1 | 34 | 0 | 2 | 36 |
| P2 | 21 | 3 | 1 | 25 |
| P3 | 6 | 0 | 0 | 6 |
| **Total** | 84 | 4 | 5 | 93 |

Rows per phase of the earliest covering task ("No task" = no existing task text covers the fix; §8.5 names the task that should absorb it):

| Priority | Phase 0 | Phase 1 | Phase 1B | Phase 2 | Phase 3 | Phase 4 | Phase 5 | Phase 6 | Phase 7 | No task |
|---|---|---|---|---|---|---|---|---|---|---|
| P0 | 2 | 7 | 0 | 5 | 5 | 3 | 2 | 1 | 0 | 1 |
| P1 | 1 | 5 | 9 | 6 | 4 | 4 | 1 | 4 | 1 | 1 |
| P2 | 0 | 4 | 5 | 4 | 2 | 2 | 1 | 2 | 2 | 3 |
| P3 | 0 | 0 | 1 | 1 | 1 | 0 | 0 | 0 | 1 | 2 |
| **Total** | 3 | 16 | 15 | 16 | 12 | 9 | 4 | 7 | 4 | 7 |

### 8.8 Resolved after the register was written (2026-11-30, same session)

| ID | Resolution | Evidence |
|---|---|---|
| GR-026 | Closed. `scripts/pgtap.mjs` runs each `supabase/tests/*.test.sql` in `begin … rollback` on the test project (pgTAP created inside the transaction, so nothing persists). Fixtures `supabase/tests/fixtures/00_fixtures.sql` (T004) and `00_smoke.test.sql` (T005) added. `npm run db:test:pgtap`. | Smoke 12/12 PASS; a deliberately failing test is reported FAIL; afterwards the test project has no `tests` schema, no `pgtap` extension and no fixture users |
| GR-061 | Partly closed (T006 scope). `types.ts` regenerated from the test project (now includes `invoice_lines` and the follow-up RPCs; `set_quote_status` appears as two overloads). Casts removed in `follow-ups.api.ts`, `invoices.api.ts`, `products.api.ts`. Calls whose SQL arguments default to NULL now omit the key; required nullable arguments use `sqlNull()` (`src/integrations/supabase/rpc-args.ts`), so the database receives the same values as before. Casts remain in 6 API files and are removed by the tasks that rewrite them (T026, T064, T082, T105, T107). | `tsc` 0 errors; Vitest 52/52; Playwright 73 passed / 14 skipped against the test project |
| GR-093 | Closed. The two preview scripts are Prettier-formatted. | `npm run lint`: 0 errors, 7 warnings |

Design-preview findings closed by the final refinement round are recorded in `docs/design/preview-review.md` §6a.
