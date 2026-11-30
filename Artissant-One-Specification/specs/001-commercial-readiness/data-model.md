# Data Model: Artissant-One Commercial Readiness

**Plan**: [plan.md](plan.md) | **Research**: [research.md](research.md)

This model extends the existing Supabase schema; it does not replace it. **[existing]** marks something already present, **[extend]** marks new columns or constraints on an existing table, and **[new]** marks a new table. Every table keeps `company_id uuid not null` with a company-scoped RLS SELECT policy. Writes to financial and fiscal tables go only through SECURITY DEFINER RPCs that apply the role matrix (see [contracts/authorization-matrix.md](contracts/authorization-matrix.md)). Monetary columns are `numeric(14,3)`.

**Gate tags**: ⛔G-xxx marks a field or behavior whose final content depends on an external gate (see research Part C). Such a field is created now and populated using a versioned provisional rule.

---

## 1. Company and membership

### companies [existing → extend]
| Column | Type | Notes |
|---|---|---|
| name, address, phone, email, logo_url, currency | existing | |
| tax_id | existing | Fiscal identifier (matricule fiscal) |
| default_tax | existing → **drop default 19** | Nullable until configured. FR-020 |
| legal_name | text **[new]** | D01.3.2 |
| vat_status | text check (`subject`) **[new]** | Only VAT-subject régime réel is supported. ⛔G-FIS-01 |
| default_quote_validity_days | int **[new]** | Default for `quotes.valid_until` |
| einvoicing_enrollment | jsonb **[new]** | ⛔G-FIS-07, placeholder |
| fiscal_profile_version | int **[new]** | Incremented on each fiscal change. Snapshots record it |

### user_roles [existing] — membership
- One role per (user_id, company_id), enforced by a unique index that is created conditionally today and must be created **unconditionally** after deduplication.
- `app_role`: owner | admin | sales.
- **Change**: the direct "Owner manage roles" ALL policy is removed. Writes go through `invite_member`, `set_member_role` and `remove_member` (Owner only).
- New members default to `sales`, the least privilege (D06.7).

### fiscal_rule_sets [new]
`id, version text, status (provisional|verified), effective_from, rules jsonb, source_reference text`. Seeded with `provisional-1`, which contains only the D01.3.1 and D01.3.2 named fields. Read by `check_fiscal_readiness`. ⛔G-FIS-01/02.

---

## 2. Customer [existing → extend]

| Column | Type | Rule |
|---|---|---|
| customer_type | text check (`particulier`,`entreprise`) nullable **[new]** | New records default to `particulier`. Historical records stay **null** until confirmed (D01.3.1) |
| legal_name, tax_id, billing_address, contact_person, email | text **[new]** | Shown only for the entreprise type. Required only by the fiscal-readiness check |
| phone_normalized, tax_id_normalized | text, generated **[new]** | Indexed per company and used for duplicate warnings (FR-005) |
| status, risk_level | existing | **Removed from the registration UI.** Columns kept for history |
| archived_at / by / reason | existing | Fix the RLS update check: archived rows cannot be edited, and un-archiving goes through `restore_customer` |

Deletion is allowed only when no quote, invoice, payment or follow-up references the customer (`delete_unused_customer`). Otherwise the customer is archived (FR-006).

---

## 3. Quote (central workspace) [existing → extend]

| Column | Type | Rule |
|---|---|---|
| quote_type, parent_quote_id | existing | `initial` / `amendment` / `duplicate`. For an amendment, `parent_quote_id` points to the **root** accepted quote |
| root_quote_id | uuid **[new]** | Equals `id` for the initial quote and the root for an amendment. Speeds up workspace queries |
| status | existing enum | Stays the live-row status. `follow_up` is mapped to `sent` and no longer set (F-05) |
| project_label, installation_address, site_contact_name, site_contact_phone | text **[new]** | Chantier fields (D06.1). `project_name` is renamed or aliased to `project_label` |
| internal_notes, internal_site_notes | text **[new]** | **Never rendered** in any customer output (FR-012) |
| customer_notes | text **[new]** | Customer-visible scope notes. Migration: existing `notes` moves to `internal_notes` (safe default, privacy first) |
| conditions | existing | Customer-visible terms. The default text no longer mentions the 50% advance |
| valid_until | date **[new]** | FR-024. Default is today + `companies.default_quote_validity_days` |
| advance_request_mode | text check (`none`,`fixed`,`percent`) default `none` **[new]** | D01.1 |
| advance_request_value | numeric(14,3) **[new]** | TND or percentage |
| advance_request_amount | numeric(14,3) **[new]** | Calculated |
| tax_rate | existing → **no default; not null at offer** | Defaults from the company in the UI and RPC |
| subtotal, discount, transport, installation, tax_amount, total | existing → numeric(14,3) | Computed by `calc_quote_totals` |
| tax_base | numeric(14,3) **[new]** | |
| rounding_contract_version | text **[new]** | |
| current_revision_id | uuid → quote_revisions **[new]** | The latest offered revision |
| accepted_revision_id | uuid **[new]** | Set by acceptance |
| current_contract_amount | numeric(14,3) **[new]** | Root only: the accepted base plus accepted deltas |
| work_status, planned_installation_date | existing | **Retired from the UI/RPC surface** (F-02). Kept read-only |
| archived_* | existing | |

**Invariants**
- Only `status='draft'` rows may change content. This is enforced by extending `prevent_locked_quote_content_change` to `sent`/`follow_up`/`rejected`.
- At most one offered amendment per root. This is a partial unique index on `quote_revisions(root_quote_id)` where `status='offered'` and `kind='amendment'`.
- An amendment quote never receives an invoice. `create_invoice_from_quote` rejects any quote whose `quote_type` is `amendment`.

### quote_lines [existing → extend]
| Column | Type | Rule |
|---|---|---|
| width_mm, height_mm, length_mm | numeric(12,3) **[new]** | New entry is integer mm. Legacy migrated values may be non-integral |
| dimension_source | text check (`mm_entry`,`migrated_from_m`,`legacy_m`) **[new]** | FR-087 |
| width, height | existing | Legacy metres. Read-only after migration |
| unit | existing `pricing_unit` | m2 / ml / piece. `forfait` is deprecated for new lines (F-04) |
| location_label | text **[new]** | Optional customer-facing section that replaces the room `category` in the UI |
| source_line_id | uuid **[new]** | In an amendment working copy, the origin line in the current agreed scope |
| total | existing → numeric(14,3) | Computed |

**Validation (UI = RPC)**
- m2 requires width_mm and height_mm > 0.
- ml requires length_mm > 0.
- piece requires no dimensions.
- quantity > 0 and unit_price ≥ 0.
- No minimum area, no dimension rounding (FR-013–FR-016).

### quote_revisions [new]
| Column | Type | Notes |
|---|---|---|
| id, company_id, quote_id, root_quote_id | uuid | |
| kind | text check (`base`,`amendment`) | |
| revision_no | int | Unique (quote_id, revision_no) |
| status | text check (`offered`,`accepted`,`rejected`,`superseded`,`withdrawn`) | `withdrawn` applies to amendments only |
| snapshot | jsonb not null | Company, customer, chantier, lines, totals, VAT, advance request, validity and customer-visible terms. **No internal notes** |
| totals_ttc | numeric(14,3) | Copied from the snapshot for querying |
| delta_ttc | numeric(14,3) | Amendment only. Versus the current contract at offer time |
| diff | jsonb | Amendment only. Added, removed and changed lines |
| communicated_method | text check (`whatsapp`,`email`,`in_person`,`printed`,`phone`,`other`) | FR-027 |
| communicated_on | date | |
| fiscal_profile_version, rounding_contract_version | | |
| created_by, recorded_at | uuid, timestamptz default now() | Immutable |

Immutable after insert. Only `status` may change, and only through RPCs. An UPDATE trigger rejects every other column change.

### quote_acceptances [new]
| Column | Type | Notes |
|---|---|---|
| revision_id | uuid unique | Exactly one offered revision |
| quote_id, root_quote_id, company_id | uuid | |
| acceptance_date | date | Business date, defaults to today, may be in the past |
| method | text check (`signed_paper`,`in_person`,`whatsapp`,`email`,`phone`) | D06.3 |
| accepting_person | text not null | |
| notes, evidence_path | text | Optional. Evidence goes in the storage bucket `acceptance-evidence` |
| was_expired | bool | |
| reconfirmed_on, reconfirmation_method | date, text | Required when `was_expired` |
| recorded_by, recorded_at | | Immutable |

---

## 4. Payments, instruments, refunds

### payments [existing → extend]
| Column | Type | Rule |
|---|---|---|
| payment_type | existing (`deposit`,`invoice_payment`) | A deposit is an advance against the root accepted quote |
| method | text → check (`cash`,`cheque`,`transfer`,`traite`,`card`,`other`) | `method_legacy` keeps the original text. ⛔G-FIS (evidence for "other") |
| status | text check (`pending`,`collected`,`rejected`,`voided`,`reversed`) **[new]** | cash, transfer and card start `collected`; cheque and traite start `pending` |
| reference, bank_name | text **[new]** | |
| expected_collection_date | date **[new]** | Required for pending |
| paid_at | existing | Business date the payment was received |
| collected_at | date **[new]** | Equals `paid_at` for immediate methods |
| rejected_at, rejection_reason | **[new]** | |
| voided_* | existing | Allowed for **pending** only (FR-058) |
| reversal_of_payment_id | uuid **[new]** | Set on the reversal row of a collected entry (FR-057). A reversal has negative effect and is a row with `status='reversed'` on the original plus a linked correction record |
| replacement_of_payment_id | uuid **[new]** | |
| recorded_by, recorded_at | **[new]** | |

**Derived meanings (single source: view `v_payment_effects`)**
- collected_effective = status `collected` and not reversed.
- pending = status `pending`.
- Rejected, voided and reversed amounts have no effect.
- `sync_invoice_totals` and every balance read only collected_effective.

### payment_corrections [new]
`id, company_id, payment_id, kind (reversal|replacement), reason, replacement_payment_id, recorded_by, recorded_at`. This is administrative only and **never** appears as a refund.

### refunds [new]
`id, company_id, root_quote_id, source_payment_id, correction_document_id nullable (⛔G-FIS-08), amount, method, business_date, reference, notes, evidence_path, status (planned|completed|failed|voided), completed_at, recorded_by, recorded_at`.

Only `completed` refunds affect cash and balance (FR-062). The refund amount is at most the refundable collected amount for the job, checked under lock.

---

## 5. Fulfilment and transport

### quote_fulfilments [new]
`id, company_id, root_quote_id (unique where not voided), fulfilment_type (collected_by_customer|delivered|installation_completed), business_date, notes, evidence_path, recorded_by, recorded_at, voided_at, void_reason`. FR-049–FR-050.

### delivery_notes / delivery_note_lines [existing]
- Reused as transport evidence. They are independent of `quote_fulfilments` (FR-051).
- Partial quantities are disabled at launch (F-03): a note covers the full accepted scope.
- A delivered note cannot be cancelled except through a correction path.
- Mandatory content and numbering: ⛔G-FIS-09.

---

## 6. Invoices and fiscal documents [existing → extend]

| Column | Type | Rule |
|---|---|---|
| document_type | existing (`invoice`,`credit_note`,`supplementary_invoice`) | Plus `advance_document`, added later (⛔G-FIS-04) |
| issue_state | text check (`draft`,`issued`) **[new]** | Drafts can be edited or abandoned freely (FR-059) |
| invoice_number | existing → **nullable while draft** | Assigned by `issue_invoice` |
| issued_at, issued_by | **[new]** | |
| quote_id | existing | Always the **root** quote |
| contract_revision_ids | uuid[] **[new]** | The accepted base and amendments included |
| subtotal, discount, transport, installation, tax_rate, tax_base, tax_amount, total | **[new snapshot cols]** | Frozen at issuance |
| issuer_snapshot, customer_snapshot, chantier_snapshot | jsonb **[new]** | FR-083 |
| fiscal_rule_set_version, rounding_contract_version | text **[new]** | |
| stamp_amount, withholding_* | **[new, nullable]** | ⛔G-FIS-05/06. Not computed until verified |
| einvoice_status | text **[new, nullable]** | ⛔G-FIS-07 |
| original_invoice_id | existing | Correction or credit link (⛔G-FIS-08) |
| paid, balance, status | existing | Derived from collected_effective payments and applied advances |
| cancelled_* | existing | Allowed for **drafts only** after this change. Issued documents are corrected, never cancelled |

### invoice_lines [existing]
- Snapshot of the current contract's lines at issuance, created by the issuance RPC instead of the insert trigger.
- Adds `width_mm`, `height_mm`, `length_mm` and `dimension_source`.

### invoice_advance_allocations [new]
`id, company_id, invoice_id, payment_id unique, amount, allocated_at, allocated_by`. A unique constraint on `payment_id` guarantees that each advance is applied **exactly once** (FR-041, SC-004).

---

## 7. Cancellation and overpayment

### quote_cancellations [new]
`id, company_id, root_quote_id unique, business_date, reason, settlement_summary jsonb (contract, collected, pending, refundable, retained, unresolved), retained_amount, retained_justification, status (proposed|confirmed), recorded_by, recorded_at`. Retained amounts are ⛔G-FIS-08.

Overpayment is **derived**, never stored: collected_effective advances minus completed refunds, minus the current contract amount, when the result is positive. It appears as an obligation in `v_obligations`.

---

## 8. Actions, contact and audit

### follow_ups [existing → reframe]
- Kept as the **contact-event and scheduling** record: channel, message, note, promised_date, next_action_date.
- Adds `contact_recorded_at` and `contact_method`, set only by an explicit "record contact" (FR-075).
- `sent_at` is no longer set when WhatsApp is opened.
- A follow-up row never carries a balance.

### v_obligations [new view]
One row per underlying obligation:
`obligation_key (e.g. 'invoice:uuid:uncovered', 'payment:uuid:collection', 'quote:uuid:response', 'amendment:uuid:resolution', 'refund:uuid', 'overpayment:root', 'fulfilment:root', 'invoicing:root', 'fiscal:company')`, plus kind, source ids, customer, amount, due_or_expected_date, is_blocker and the latest follow-up schedule.

Uniqueness of `obligation_key` implements deduplication (FR-068). Ranking happens in `action-priority.ts` (FR-067).

### KPI views [new]
- `v_cash_movements`: collected_effective incoming payments on `collected_at`, completed refunds on `completed_at`, and reversals netting their source.
- `v_invoice_balances`.
- `v_accepted_not_invoiced`.
- `v_pending_instruments`.

FR-069–FR-072.

### document_events [existing]
- Extended `document_type` covers quote_revision, acceptance, amendment, fulfilment, refund, cancellation and invoice issue.
- Inserted only by RPCs. Every protected RPC writes exactly one event inside its transaction (FR-084).

### dimension_migration_runs [new]
`id, run_type (dry_run|commit|rollback), started_at, finished_at, rows_examined, rows_converted, non_integral_rows, total_drift numeric, report jsonb, status`. FR-087, ⛔G-MIG-01.

---

## 9. State machines (authoritative in SQL, mirrored in TS)

```text
Quote live row:   draft ──offer──▶ sent ──accept──▶ accepted
                    ▲               │  └─reject──▶ rejected
                    └─start_revision┘ (from sent or rejected; prior revision → superseded when the next is offered)
Revision:         offered → accepted | rejected | superseded | withdrawn(amendment)
Payment:          pending → collected | rejected | voided ;  collected → reversed (linked correction)
Refund:           planned → completed | failed | voided
Fulfilment:       none → collected_by_customer | delivered | installation_completed  (one per root)
Invoice:          draft → issued ;  draft → cancelled(abandoned) ;  issued → corrected via linked document (⛔G-FIS-08)
Cancellation:     proposed → confirmed (requires no unresolved pending instrument / offered amendment unless retained as blocker)
```
