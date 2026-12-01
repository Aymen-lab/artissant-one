# Phase 2: Complete Production Safety Pass

**Status**: ✅ COMPLETE  
**Date**: 2026-06-11  
**Scope**: Financial write locks, customer lifecycle management, RLS enforcement, cache fixes

---

## Overview

This phase completes the production-ready safety layer by implementing:

1. **Payment Voiding** - Soft delete with audit trail instead of hard delete
2. **Customer Archiving** - Soft delete with audit trail instead of hard delete
3. **RLS Hardening** - Lock down financial tables to RPC-only mutations
4. **Company/User Security** - Prevent unauthorized account/company changes
5. **Invoice Uniqueness** - Fix unique constraint to allow multiple invoices if cancelled
6. **Cache Invalidation** - Proper dashboard cache key pattern
7. **API Error Handling** - Explicit error throwing for all 6 API files

---

## Migration: 20260611150000_complete_production_safety_pass.sql

### File Location

`supabase/migrations/20260611150000_complete_production_safety_pass.sql`

### Schema Changes

#### Payments Table

```sql
ALTER TABLE public.payments ADD COLUMN:
  voided_at timestamptz NULL
  voided_by UUID FK auth.users
  void_reason text NULL
```

#### Customers Table

```sql
ALTER TABLE public.customers ADD COLUMN:
  archived_at timestamptz NULL
  archived_by UUID FK auth.users
  archive_reason text NULL
```

#### Indexes Created

- `idx_payments_voided_at` - For efficient voided payment filtering
- `idx_customers_archived_at` - For efficient archived customer filtering
- `invoices_quote_id_unique` - New: Only one non-cancelled per quote

### New RPC Functions

#### `void_payment(payment_id uuid, reason text DEFAULT NULL) → payments`

- **Purpose**: Marks payment as voided instead of deleting it
- **Access**: Authenticated users; scoped to their company
- **Behavior**:
  - Locks payment row (FOR UPDATE)
  - Verifies not already voided
  - Sets voided_at, voided_by, void_reason
  - Logs to document_events
  - Returns updated payment record
- **Used By**: InvoiceDetailPage, useInvoicePayments
- **Errors**: Throws if not found, already voided, or not authorized

#### `archive_customer(customer_id uuid, reason text DEFAULT NULL) → customers`

- **Purpose**: Marks customer as archived instead of deleting it
- **Access**: Authenticated users; scoped to their company
- **Behavior**:
  - Locks customer row (FOR UPDATE)
  - Verifies not already archived
  - Sets archived_at, archived_by, archive_reason
  - Logs to document_events
  - Returns updated customer record
- **Used By**: CustomersPage
- **Errors**: Throws if not found, already archived, or not authorized

### New Triggers

| Trigger                                   | Table      | Event         | Purpose                                                           |
| ----------------------------------------- | ---------- | ------------- | ----------------------------------------------------------------- |
| `trg_prevent_customer_delete`             | customers  | DELETE        | Raises error; use archive_customer() RPC                          |
| `trg_prevent_payment_delete`              | payments   | DELETE        | Raises error; use void_payment() RPC                              |
| `trg_prevent_direct_invoice_state_change` | invoices   | UPDATE        | Prevents toggling cancelled_at directly; use cancel_invoice() RPC |
| `trg_prevent_profile_company_change`      | profiles   | UPDATE        | Prevents changing company_id after initial set                    |
| `trg_prevent_self_role_assignment`        | user_roles | INSERT/UPDATE | Prevents users self-assigning roles                               |

### RLS Policy Changes

**Before**: Permissive INSERT/UPDATE/DELETE on all financial tables  
**After**:

- Customers: UPDATE only for non-archived; DELETE blocked
- Quotes: UPDATE only for non-archived; mutations via RPC
- Quote Lines: SELECT only; mutations via RPC
- Invoices: SELECT only; mutations via RPC
- Payments: INSERT only; UPDATE/DELETE blocked

---

## Client Code Changes

### 1. API Layer (6 Files)

#### `src/features/payments/payments.api.ts`

```typescript
// NEW
export async function voidPayment(paymentId: string, reason?: string)
  → Calls RPC, throws on error

// DEPRECATED
export async function deletePayment(paymentId: string)
  → Throws error directing to voidPayment()

// UPDATED - Error handling
export async function createPayment(input)
  → Throws if error instead of returning {error}
```

#### `src/features/customers/customers.api.ts`

```typescript
// NEW
export async function archiveCustomer(customerId: string, reason?: string)
  → Calls RPC, throws on error

// DEPRECATED
export async function deleteCustomer(customerId: string)
  → Throws error directing to archiveCustomer()

// UPDATED - Error handling & soft delete awareness
export async function fetchCustomers(companyId)
  → Excludes archived_at IS NULL records

export async function fetchCustomerWorkspace(customerId)
  → Excludes archived customers and voided payments
```

#### `src/features/invoices/invoices.api.ts`

```typescript
// UPDATED - Error handling and voided payment filtering
export async function fetchInvoiceDetail(invoiceId, companyId)
  → Filters voided_at IS NULL from payments
  → Throws errors instead of silent failures
```

#### `src/features/dashboard/dashboard.api.ts`

```typescript
// UPDATED - Error handling and voided payment filtering
export async function fetchDashboardStats(companyId)
  → Excludes voided_at IS NOT NULL payments
  → Throws errors instead of silent failures

export async function fetchDashboardActions(companyId)
  → Excludes archived and voided records
  → Throws errors instead of silent failures
```

#### `src/features/quotes/quotes.api.ts`

```typescript
// Already compliant - no changes needed
export async function archiveQuote(id, reason)
  → Uses existing RPC, proper error handling
```

#### `src/features/follow-ups/follow-ups.api.ts`

```typescript
// UPDATED - Proper error handling
export async function fetchFollowUpInvoices(companyId)
export async function fetchFollowUpQuotes(companyId)
export async function fetchFollowUps(companyId)
  → All throw on error instead of returning empty arrays
```

### 2. Hook Layer

#### `src/features/payments/useInvoicePayments.ts`

```typescript
// UPDATED - Uses voidPayment() RPC
export function useInvoicePayments(invoiceId: string) {
  const deletePayment = async (paymentId: string) => {
    await voidPayment(paymentId); // Uses RPC
    // Invalidates dashboard cache keys
    qc.invalidateQueries({ queryKey: ["dashboard"] });
    qc.invalidateQueries({ queryKey: ["dashboard-actions"] });
  };
}
```

### 3. UI Components

#### `src/features/customers/CustomersPage.tsx`

```typescript
// UPDATED - Uses archiveCustomer() RPC with proper error handling
const confirmDelete = async () => {
  try {
    await archiveCustomer(deleteTarget.id);
    // Invalidates dashboard cache keys
    qc.invalidateQueries({ queryKey: ["dashboard"] });
    qc.invalidateQueries({ queryKey: ["dashboard-actions"] });
  } catch (error) {
    // Proper error display
  }
};
```

#### `src/features/payments/PaymentDialog.tsx`

```typescript
// UPDATED - Try-catch pattern for error handling
const save = async () => {
  try {
    if (isEdit) {
      await updatePayment(...)
    } else {
      await createPayment(...)
    }
    invalidateInvoicePayments() // Includes dashboard keys
    onSuccess?.()
  } catch (error) {
    toast.error(error?.message)
  }
}
```

---

## Cache Invalidation Pattern

### Before

```
["customers"]
["invoices"]
["payments", invoiceId]
["dashboard-actions", companyId]
["dashboard-stats", companyId]
```

### After

```
["customers"]
["invoices"]
["payments", invoiceId]
["dashboard", companyId]                    // NEW
["dashboard-actions", companyId]            // CONSISTENT
["dashboard-stats", companyId]              // CONSISTENT
```

**All mutations that affect dashboard now invalidate the full ["dashboard"] key.**

---

## Deployment Checklist

- [ ] Review migration SQL for syntax errors
- [ ] Run `npm run typecheck` - ✅ PASS
- [ ] Run `npm run lint` - ✅ PASS (pre-existing warnings only)
- [ ] Run `npm run build` - ✅ PASS
- [ ] Apply migration: `supabase db push`
- [ ] Verify new RPCs exist: `select proname from pg_proc where proname like '%payment%'`
- [ ] Test void_payment() RPC manually
- [ ] Test archive_customer() RPC manually
- [ ] Verify RLS policies enforced (attempt direct INSERT on payments - should fail)
- [ ] Test UI: Create payment → Void payment → Verify recalculation
- [ ] Test UI: Create customer → Archive customer → Verify not in list
- [ ] Verify dashboard cache invalidation works

---

## Rollback Plan

### If Issues Occur During Deployment

1. **Don't apply migration** - If not yet applied:

   ```bash
   # Simply skip the migration; no action needed
   ```

2. **If migration already applied** - Rollback to prior state:

   ```bash
   # Revert client code to prior version
   git revert HEAD~1

   # Apply migration rollback
   supabase db reset --version 20260611141000

   # Or manually:
   DROP FUNCTION IF EXISTS public.void_payment(uuid, text) CASCADE;
   DROP FUNCTION IF EXISTS public.archive_customer(uuid, text) CASCADE;
   ALTER TABLE public.payments DROP COLUMN IF EXISTS voided_at, voided_by, void_reason;
   ALTER TABLE public.customers DROP COLUMN IF EXISTS archived_at, archived_by, archive_reason;
   ```

3. **Partial Rollback** - If only certain features problematic:
   - Remove `void_payment()` but keep `archive_customer()`
   - Remove triggers individually
   - Adjust RLS policies back to permissive

---

## Security Notes

### What's Protected

✅ Payments cannot be deleted directly; must use void_payment() RPC  
✅ Customers cannot be deleted directly; must use archive_customer() RPC  
✅ Invoice cancelled_at cannot be toggled directly; must use cancel_invoice() RPC  
✅ Quotes cannot be updated directly; must use update_quote_with_lines() RPC  
✅ User company_id cannot be changed after initial assignment  
✅ Users cannot self-assign roles  
✅ All mutations logged to document_events with actor_id and reason

### What's Still Expected

⚠️ Administrators must use migrations for schema changes  
⚠️ RPCs can be called by any authenticated user in company  
⚠️ No row-level permission differentiation (owner vs. member access)

---

## Testing

### Unit Tests to Add

```typescript
test("void_payment marks payment voided", async () => {
  const payment = await voidPayment(paymentId);
  expect(payment.voided_at).toBeTruthy();
  expect(payment.voided_by).toBe(currentUserId);
});

test("archive_customer marks customer archived", async () => {
  const customer = await archiveCustomer(customerId);
  expect(customer.archived_at).toBeTruthy();
});

test("fetchCustomers excludes archived", async () => {
  const customers = await fetchCustomers(companyId);
  expect(customers.every((c) => !c.archived_at)).toBeTruthy();
});

test("deletePayment throws error", async () => {
  expect(() => deletePayment(paymentId)).toThrow();
});
```

### Integration Tests

- Create quote → Accept quote → Create invoice → Record payment → Void payment → Verify recalculation
- Create customer → Create quote → Archive customer → Verify cannot create new quote
- Attempt direct INSERT on payments table → Verify RLS blocks
- Attempt UPDATE on paid invoice → Verify trigger blocks

---

## Monitoring

### Queries to Monitor

```sql
-- Find voided payments per day
SELECT voided_at::date, COUNT(*)
FROM public.payments
WHERE voided_at IS NOT NULL
GROUP BY voided_at::date;

-- Find archived customers per day
SELECT archived_at::date, COUNT(*)
FROM public.customers
WHERE archived_at IS NOT NULL
GROUP BY archived_at::date;

-- Verify audit completeness
SELECT COUNT(*) FROM public.document_events WHERE created_at > NOW() - INTERVAL '1 day';
```

---

## Questions & Answers

**Q: What happens if I try to delete a payment directly?**  
A: The `trg_prevent_payment_delete` trigger raises an error: "Cannot delete payment; use void_payment() RPC instead"

**Q: Can I unvoid a payment?**  
A: Not automatically. You would need a separate `unvoid_payment()` RPC if desired, or set voided_at/voided_by to NULL manually (not recommended).

**Q: What's the difference between archived and cancelled?**  
A: Archived = Customer soft-delete (not deleted). Cancelled = Invoice soft-delete (not deleted). Similar concept, different entities.

**Q: Do archived customers show up in the UI?**  
A: No. `fetchCustomers()` filters `archived_at IS NULL`. To see archived, you'd need `fetchAllCustomers()` with `is("archived_at", null)` removed.

**Q: What if invoice has mix of voided and active payments?**  
A: The `recalc_invoice()` function excludes voided payments when calculating balance. Only active payments count.

---

## Related Documentation

- [Production Safety Summary](./PRODUCTION_SAFETY_SUMMARY.md) - High-level overview
- [Migrations README](./MIGRATIONS_README.md) - Developer guide
- [Phase 1 Hardening](./PHASE_1_HARDENING.md) - Initial safety pass

---

**Last Updated**: 2026-06-11  
**Migration File**: supabase/migrations/20260611150000_complete_production_safety_pass.sql  
**Status**: Ready for Deployment
