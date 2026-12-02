# Contract: Launch Authorization Matrix

**Source**: D06.7 and FR-081 (approved). This file is the single encoding of the matrix. Two implementations derive from it:

- SQL `assert_company_role(...)` calls in each RPC, verified by `supabase/tests/authorization.test.sql`.
- TS `src/shared/lib/permissions.ts` `can(action, role)`, verified by `permissions.test.ts`, which iterates this exact table.

Legend: ✅ allowed · 👁 read-only · ❌ denied. All rows also require the target object to belong to `current_company_id()`.

| Action key | RPC(s) | Owner | Admin | Sales |
|---|---|---|---|---|
| `customer.create` / `customer.edit` | `create_customer`, `update_customer` | ✅ | ✅ | ✅ |
| `customer.archive` / `customer.restore` | `archive_customer`, `restore_customer` | ✅ | ✅ | ✅ (customer master data only; history is unaffected) |
| `customer.delete_unused` | `delete_unused_customer` | ✅ | ✅ | ✅ |
| `quote.draft` (create/edit/duplicate) | `create_quote_with_lines`, `update_quote_with_lines`, `duplicate_quote` | ✅ | ✅ | ✅ |
| `quote.offer` (record communication) | `offer_quote_revision` | ✅ | ✅ | ✅ |
| `quote.revise` | `start_quote_revision` | ✅ | ✅ | ✅ |
| `quote.accept` / `quote.reject` | `record_quote_acceptance`, `record_quote_rejection` | ✅ | ✅ | ✅ |
| `quote.archive` | `archive_quote` (draft/rejected/superseded only) | ✅ | ✅ | ✅ |
| `amendment.propose` (draft/offer) | `create_amendment`, `offer_quote_revision` | ✅ | ✅ | ✅ |
| `amendment.accept` / `reject` / `withdraw` | `accept_amendment`, `record_quote_rejection`, `withdraw_amendment` | ✅ | ✅ | ✅ (records the customer's response) |
| `payment.record` (advance or invoice payment) | `record_quote_deposit`, `create_payment` | ✅ | ✅ | ❌ |
| `payment.confirm_collection` / `payment.reject` | `confirm_payment_collection`, `reject_payment` | ✅ | ✅ | ❌ |
| `payment.void_pending` / `payment.reverse` | `void_payment`, `reverse_payment` | ✅ | ✅ | ❌ |
| `fulfilment.record` / `transport.record` | `record_fulfilment`, delivery-note RPCs | ✅ | ✅ | ❌ |
| `invoice.draft` | `create_invoice_from_quote` (draft) | ✅ | ✅ | ❌ |
| `invoice.issue` / `invoice.correct` | `issue_invoice`, correction RPCs (⛔G-FIS-08) | ✅ | ✅ | ❌ |
| `invoice.abandon_draft` | `cancel_invoice` (draft only) | ✅ | ✅ | ❌ |
| `job.cancel` | `propose_cancellation`, `confirm_cancellation` | ✅ | ✅ | ❌ |
| `refund.create` / `refund.complete` | `create_refund`, `complete_refund` | ✅ | ✅ | ❌ |
| `settings.company_basic` | `update_company_profile` | ✅ | ✅ | ❌ |
| `settings.fiscal` | `update_company_fiscal_profile` | ✅ | ✅ | ❌ |
| `members.manage` (invite/role/remove) | `invite_member`, `set_member_role`, `remove_member` | ✅ | ❌ | ❌ |
| `company.transfer_ownership` | `transfer_ownership` (post-launch only if needed) | ✅ | ❌ | ❌ |
| `products.manage` | existing RLS (owner/admin) | ✅ | ✅ | ❌ |
| `followup.manage` / `contact.record` | follow-up RPCs | ✅ | ✅ | ✅ |
| `subscription.manage` (declare a payment, withdraw it, promotion code; D15) | `request_subscription_payment`, `cancel_subscription_payment_request`, `redeem_subscription_promotion` | ✅ | ✅ | ❌ |
| Financial context (balances, payments, invoices) | SELECT | ✅ | ✅ | 👁 |

## Interpretation notes (no new decisions)

- **Archive protected history**: D06.7 forbids Sales to "archive protected history". Quotes holding accepted or financially referenced work are not archivable by any role (the existing `archive_quote` already enforces this). Customer archive only hides master data, never history, so it remains a Sales action under "manage customers". **This interpretation is flagged for owner confirmation as A-01 in plan.md.**
- **Amendment response**: Sales may "record owner-received customer acceptance" and "prepare amendment proposals". Recording the customer's response to an amendment is acceptance recording, so it is allowed.
- **Basic company settings**: D06.7 grants Admin full fiscal authority and reserves only ownership and membership to Owner. Sales cannot "change fiscal settings". Basic company profile edits are therefore also denied to Sales, which is the least-privilege reading.
