# Contract: Authoritative RPCs

Every RPC is `SECURITY DEFINER`, `set search_path = public`, granted to `authenticated` only and revoked from `public`. Each one follows the same contract:

1. `perform assert_company_role(<roles>)`, taking the roles from [authorization-matrix.md](authorization-matrix.md).
2. Resolve the target with `... where company_id = current_company_id() for update`. If no row comes back, raise `P0002 not_found`. Another company's data is reported as not found, so it cannot be distinguished from a missing row.
3. Validate business preconditions. On failure, raise `P0001` with a stable machine code in `DETAIL` (listed below) and a French human-readable message in `MESSAGE`.
4. Perform the mutation and insert exactly one `document_events` row.
5. Return the affected row's id, or a JSON summary.

A failure at any step rolls back everything (FR-082). Concurrent callers serialize on the row lock taken in step 2. The second caller then re-reads the state and fails its precondition, which prevents a duplicate allocation.

UI helpers in `*.api.ts` map `DETAIL` codes to messages and must not duplicate business logic beyond the pure precondition mirror.

## Error codes (stable)

`forbidden_role`, `not_found`, `invalid_state`, `quote_not_offered`, `quote_expired_requires_reconfirmation`, `terms_changed_requires_revision`, `amendment_unresolved`, `amendment_already_offered`, `invoice_exists`, `not_root_quote`, `fiscal_not_ready` (with a `missing[]` list), `unsupported_mixed_vat`, `amount_exceeds_remaining`, `payment_not_pending`, `payment_not_collected`, `advance_already_allocated`, `refund_exceeds_refundable`, `issued_document_immutable`, `invalid_dimensions`, `invalid_vat_rate`.

## Phase 1 — Integrity foundation

| RPC | Args | Preconditions / effect |
|---|---|---|
| `assert_company_role(variadic app_role[])` | — | Raises `forbidden_role` when the caller's role in `current_company_id()` is not in the list, or the caller has no company |
| `current_member_role()` | — | Returns `app_role` or null |
| `invite_member(email, role default 'sales')` | Owner | Creates a pending invitation. An accepted invitation sets `profiles.company_id` through the fixed `set_profile_company_id` path |
| `set_member_role(user_id, role)` | Owner | The owner role itself cannot be demoted this way |
| `remove_member(user_id)` | Owner | Cannot remove the owner |
| `calc_line_total(unit, width_mm, height_mm, length_mm, qty, unit_price, contract_version)` | IMMUTABLE | See [calculation-contract.md](calculation-contract.md) |
| `calc_quote_totals(lines jsonb, discount, transport, installation, tax_rate, contract_version)` | IMMUTABLE | Returns subtotal, tax_base, tax_amount and total |
| `round_tnd(value, contract_version)` | IMMUTABLE | |
| `set_quote_status(uuid, text)` | **DROP** | Removes the ambiguous overload. Only the 3-argument version remains, and it is later superseded by Phase 3 RPCs |
| All existing mutation RPCs | — | Gain the step 1 role assertion according to the matrix |

## Phase 2 — Customer and quote core

| RPC | Role | Notes |
|---|---|---|
| `create_customer(payload jsonb, allow_duplicate bool default false)` | O/A/S | Returns `{id}`, or `{duplicates:[...]}` without inserting when likely duplicates exist and `allow_duplicate` is false |
| `update_customer(id, payload, allow_duplicate)` | O/A/S | Rejects archived customers |
| `restore_customer(id)` / `delete_unused_customer(id)` | O/A/S | Delete fails with `invalid_state` when the customer is referenced |
| `create_quote_with_lines` / `update_quote_with_lines` | O/A/S | Extended with chantier fields, notes split, mm dimensions, `valid_until`, advance request, and a `tax_rate` defaulting from the company. Rejects null rate, `invalid_dimensions` and non-draft content |

## Phase 3 — Offer, acceptance, advances

| RPC | Role | Notes |
|---|---|---|
| `offer_quote_revision(quote_id, method, communicated_on)` | O/A/S | Requires a draft with lines and a total > 0. Freezes the snapshot into `quote_revisions`, supersedes the prior offered revision and sets the live status to `sent` |
| `start_quote_revision(quote_id)` | O/A/S | Allowed from sent or rejected. Reopens the live row as draft n+1 and leaves the offered revision untouched |
| `record_quote_acceptance(revision_id, acceptance_date, method, accepting_person, notes, evidence_path, reconfirmed_on, reconfirmation_method)` | O/A/S | Revision must be `offered` and current. When the revision is past `valid_until`, the reconfirmation fields are required. Sets `accepted_revision_id` and `current_contract_amount` |
| `record_quote_rejection(revision_id, reason)` | O/A/S | |
| `record_quote_deposit(root_quote_id, amount, paid_at, method, reference, bank_name, expected_collection_date, notes)` | O/A | Extended. The quote must be accepted with no issued final invoice. Status follows the method |
| `confirm_payment_collection(payment_id, collected_at)` | O/A | Payment must be `pending` |
| `reject_payment(payment_id, rejected_at, reason)` | O/A | Payment must be `pending` |
| `void_payment(payment_id, reason)` | O/A | Now limited to `pending` |
| `reverse_payment(payment_id, reason, replacement jsonb null)` | O/A | Payment must be `collected`. Creates `payment_corrections` and an optional replacement |

## Phase 4 — Amendments, fulfilment, final invoice

| RPC | Role | Notes |
|---|---|---|
| `create_amendment(root_quote_id)` | O/A/S | Root must be accepted with no issued final invoice. Copies the current agreed scope into a new amendment draft with `source_line_id` |
| `withdraw_amendment(revision_id, reason)` | O/A/S | Revision must be offered |
| `accept_amendment(revision_id, ...acceptance fields)` | O/A/S | Same acceptance rules as the base quote. Stores `delta_ttc`, updates the root's `current_contract_amount` and flags any overpayment |
| `record_fulfilment(root_quote_id, type, business_date, notes, evidence_path)` | O/A | Root must be accepted. One active record per root |
| `create_invoice_from_quote(root_quote_id, due_date)` | O/A | **Creates a draft.** Rejects `not_root_quote`, `amendment_unresolved` and an existing invoice |
| `issue_invoice(invoice_id, early_invoicing_confirmed bool)` | O/A | Draft only. Passes `check_fiscal_readiness`. Rejects any offered amendment. When there is no fulfilment, early invoicing must be confirmed. Assigns the FAC number, freezes snapshots and allocates collected advances (unique by payment) |
| `cancel_invoice(invoice_id, reason)` | O/A | **Drafts only.** Issued invoices return `issued_document_immutable` |

## Phase 5 — Corrections, cancellation, refunds (fiscal parts ⛔G-FIS-08)

| RPC | Role | Notes |
|---|---|---|
| `propose_cancellation(root_quote_id)` | O/A | Returns the settlement summary without mutating anything |
| `confirm_cancellation(root_quote_id, business_date, reason, retained_amount, retained_justification)` | O/A | Requires no pending instrument and no offered amendment, unless they are resolved first |
| `create_refund(root_quote_id, source_payment_id, amount, method, business_date, reference, notes)` | O/A | Amount ≤ refundable amount |
| `complete_refund(refund_id, completed_at)` / `fail_refund` / `void_refund` | O/A | |
| `issue_correction_document(invoice_id, kind, lines/amount, reason)` | O/A | **Blocked until G-FIS-08.** Created as a stub that raises `fiscal_not_ready` |

## Phase 6 — Home, Actions

| RPC | Role | Notes |
|---|---|---|
| `get_home_kpis(period_start, period_end)` | O/A/S (S read-only) | Returns the four KPIs with breakdowns |
| `get_kpi_records(kpi, period_start, period_end)` | O/A/S | Returns the contributing rows. Their sum equals the KPI |
| `get_actions(group, filters)` | O/A/S | Reads `v_obligations`. The ranking inputs are returned and ranked client-side by `action-priority.ts` |
| `record_contact(obligation_key, method, contacted_on, note, next_action_date)` | O/A/S | Writes the follow-up contact event. Never resolves a financial obligation |

## Phase 7 — Migration (⛔G-MIG-01)

| RPC / script | Role | Notes |
|---|---|---|
| `migrate_dimensions_dry_run()` | service_role | Writes a `dimension_migration_runs` report with zero mutation |
| `migrate_dimensions_commit(run_id)` | service_role | Requires a passing dry run with zero drift |
| `migrate_dimensions_rollback(run_id)` | service_role | |
