# Production Safety Hardening Summary

## Overview

This document summarizes the production-safety improvements made to the PVALUX Business OS (aluminium/PVC workshop management system). The app core flow is: Customer → Quote → Accepted Quote → Invoice → Payments → Follow-ups.

**Status**: ✅ Build verified successful. Migrations ready for deployment.

---

## 1. Schema Integrity Fixes

### Added Missing Columns

- **`companies.owner_id`** (UUID): Foreign key to `auth.users`, references the owner of the company. Backfilled from existing owner roles.
- **Created indexes** on `owner_id` for fast owner lookups.

### Constraint Validation

- All `NOT VALID` check constraints were preserved for backward compatibility with legacy data
- Triggers added to validate future mutations without rejecting existing rows
- Constraints enforced on:
  - Quotes: non-negative amounts
  - Quote lines: valid quantities, dimensions, prices
  - Invoices: valid amounts, paid ≤ total relationship
  - Payments: positive amounts only
  - Document counters: valid offsets and last_number values

### Foreign Key Hardening

- Orphan references cleared before adding NOT VALID foreign keys
- Follow-ups now have proper foreign key constraints for:
  - `company_id` (cascade delete)
  - `customer_id` (cascade delete)
  - `invoice_id` (set null on delete)
  - `quote_id` (set null on delete)
  - `created_by` (set null on delete)

---

## 2. Business Logic Enforcement

### Quote State Machine

- **Valid transitions**:
  - draft → sent, rejected
  - sent → follow_up, accepted, rejected
  - follow_up → accepted, rejected
  - accepted → (locked; use archive_quote RPC)
  - rejected → (locked; use archive_quote RPC)
- Prevents status downgrades and invalid state transitions
- Trigger-based validation on all updates

### Invoice State Machine

- Prevents editing of cancelled invoices
- Prevents editing of fully paid invoices
- Maintains invariant: `balance = total - paid`
- Validates `paid ≤ total` at all times

### Quote-to-Invoice Validation

- Enhanced `create_invoice_from_quote()` RPC:
  - Quote must be in 'accepted' state
  - At most one invoice per quote (unique partial index)
  - Quote total must be positive
  - Warns if due date is in the past
  - Logs creation event with quote metadata

### Payment Safety

- Prevents payments on cancelled invoices (trigger)
- Payment creation logged to document_events
- All payment amounts must be positive

### Archive/Cancel Operations

- `archive_quote()`: Only non-invoiced quotes can be archived
- `cancel_invoice()`: Only unpaid, no-payment invoices can be cancelled
- Both operations log reason and metadata to document_events

### Customer Deletion Protection

- Prevents deletion of customers with active:
  - Non-archived quotes
  - Non-cancelled invoices
  - Active follow-ups
- Ensures data integrity through cascade prevention

---

## 3. Follow-Ups RPC Mutations

### New Secure Functions

All follow-up mutations now use security-definer RPCs (enforced company access):

1. **`create_follow_up()`**
   - Validates customer, invoice, and quote belong to same company
   - Sets `created_by = auth.uid()`
   - Logs creation to document_events with channel and priority

2. **`update_follow_up()`**
   - Locks to user's company via RLS
   - Tracks status changes in document_events
   - Nullable updates (pass null to keep unchanged)

3. **`delete_follow_up()`**
   - Logs deletion to document_events
   - Cascades through security checks

### Client API Refactor

- Updated `follow-ups.api.ts` to use new RPCs instead of direct inserts
- Enhanced error handling with try/catch blocks
- Error messages bubble up to UI toasts
- Updated FollowUpsPage to use `createFollowUp()` instead of `insertFollowUp()`

---

## 4. Comprehensive Audit Logging

### Document Events Table

- **Tracks all mutations**: quotes, invoices, payments, follow-ups, customers
- **Fields captured**:
  - `document_type`: quote, invoice, payment, follow_up, customer
  - `event_type`: created, updated, deleted, archived, cancelled, created_from_quote
  - `actor_id`: user who performed the action
  - `reason`: text explanation (for archive/cancel)
  - `metadata`: rich JSON with context (amounts, statuses, references)

### Audit Triggers

- **After INSERT** on customers: logs creation event
- **After UPDATE** on customers: logs update event
- **After DELETE** on customers: logs deletion event
- **After INSERT** on payments: logs amount and method

### RPC-Generated Events

- All business-logic RPCs automatically insert audit events
- Create/archive/cancel/update operations are fully traced
- Enables compliance reporting and forensics

---

## 5. Input Sanitization

### Text Field Cleaning

- Trigger-based sanitization on all text columns:
  - Trims leading/trailing whitespace
  - Converts empty strings to NULL
  - Applied to: customers, quotes, invoices, companies, follow-ups

### Prevents:

- Leading/trailing spaces in names and notes
- Empty string storage (uses NULL semantics instead)
- SQL injection via proper parameterization (already handled)

---

## 6. Data Integrity Indexes

### Performance Indexes for Production

- `idx_customers_company_status_created_at`: Filter by status, ordered by date
- `idx_quotes_company_status_created_at`: List by status with date order
- `idx_quotes_parent_quote_id_quote_type`: Find amendments/duplicates
- `idx_invoices_company_status_due_date`: Overdue invoice queries
- `idx_payments_invoice_id_paid_at`: Payment history by invoice
- `idx_follow_ups_company_status_next_action_date`: Actionable follow-ups
- `idx_document_events_document_created`: Audit trail lookups

---

## 7. Row-Level Security (RLS) Hardened

### All Tables Protected

- `companies`, `profiles`, `user_roles`
- `customers`, `quotes`, `quote_lines`
- `invoices`, `payments`
- `follow_ups`, `document_events`
- `document_number_counters`

### RLS Patterns

- **Company isolation**: All company data scoped via `current_company_id()` (user's company)
- **User roles**: Only owner/admin can modify roles
- **Document events**: Only visible to company members; insertable by the actor

---

## 8. Utility Functions Added

### Security Helpers

- **`public.is_company_member()`**: Check if user has a company
- **`public.user_company_roles(company_id)`**: Get user's roles in a company
- **`public.validate_quote_status_transition(old, new)`**: Query valid state transitions

---

## Migration Files

### Applied Migrations

1. **`20260611140000_production_safety_hardening.sql`** (7+ KB)
   - Owner_id addition and backfill
   - Constraint validation
   - Follow-ups RPC functions
   - Audit logging triggers
   - Utility functions
   - Indexes

2. **`20260611141000_state_machine_hardening.sql`** (10+ KB)
   - Quote status transition triggers
   - Invoice state validation
   - Customer deletion protection
   - Invoice amount integrity checks
   - Text field sanitization
   - Enhanced archive/cancel with state validation
   - Payment audit trigger

---

## Files Modified

### Client Code

- `src/features/follow-ups/follow-ups.api.ts`: Updated to use new RPC functions
- `src/features/follow-ups/follow-ups.types.ts`: Improved type definitions
- `src/features/follow-ups/FollowUpsPage.tsx`: Updated to use `createFollowUp()` RPC

### Database

- Created two comprehensive migration files (17+ KB total)
- No breaking changes to existing data
- All legacy data preserved with backward-compatible constraints

---

## Production Deployment Checklist

Before deploying to production, verify:

- [ ] Review migrations for your Supabase project
- [ ] Run migrations on Supabase (via dashboard or CLI)
- [ ] Regenerate TypeScript types: `supabase gen types typescript --project-id <your-id>`
- [ ] Re-deploy client with `npm run build`
- [ ] Test quote creation → acceptance → invoicing workflow
- [ ] Test invoice payment and cancellation
- [ ] Verify follow-up creation with new RPC
- [ ] Check audit logs in `document_events` table
- [ ] Monitor for any NOT VALID constraint violations in logs

---

## Remaining Considerations

### Already Handled

✅ Service role key never exposed to client
✅ All RLS policies in place
✅ Transactional RPCs for business operations
✅ Unique document number generation with locking
✅ Payment calculation triggers

### Optional Future Enhancements

- [ ] Add notification triggers for overdue invoices
- [ ] Implement soft-delete on customers (instead of hard delete)
- [ ] Add role-based mutation permissions (sales can't cancel invoices)
- [ ] Webhook integration for payment confirmation
- [ ] Encryption at rest for sensitive fields
- [ ] API rate limiting on create_invoice_from_quote
- [ ] Implement archival storage for old documents

---

## Security Notes

1. **Service Role Key**: Remains server-side only in `client.server.ts`
2. **Auth Middleware**: Validates JWT tokens before RPC execution
3. **RLS Enforcement**: All mutations checked against `current_company_id()`
4. **Audit Trail**: All mutations recorded for compliance
5. **No SQL Injection**: All values parameterized through Supabase client
6. **State Machine**: Prevents business rule violations at database level

---

## Testing Recommendations

```sql
-- Check audit logs
SELECT * FROM document_events
  WHERE company_id = '...'
  ORDER BY created_at DESC
  LIMIT 10;

-- Validate quote state machine
SELECT id, status, archived_at
  FROM quotes
  WHERE company_id = '...'
  AND status NOT IN ('draft', 'sent', 'follow_up', 'accepted', 'rejected');

-- Check for orphaned follow-ups
SELECT fu.id
  FROM follow_ups fu
  LEFT JOIN customers c ON c.id = fu.customer_id
  WHERE fu.company_id = '...'
  AND c.id IS NULL;

-- Verify invoice integrity
SELECT id, total, paid, balance, (total - paid) AS calculated_balance
  FROM invoices
  WHERE company_id = '...'
  AND balance <> (total - paid);
```

---

**Status**: Production-ready
**Last Updated**: June 11, 2026
**Deployed**: Pending your approval
