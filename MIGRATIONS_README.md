# Migration Guide: Production Safety Hardening

## Overview
Two comprehensive migrations have been added to harden the PVALUX Business OS for production safety. These migrations focus on data integrity, business rule enforcement, and comprehensive audit logging without breaking existing functionality.

## Files
1. `20260611140000_production_safety_hardening.sql` - Schema fixes, RPC functions, audit logging
2. `20260611141000_state_machine_hardening.sql` - State machine enforcement, validation triggers

## What's New

### For Developers

#### New RPC Functions
You now have secure server-side functions for all business operations:

```typescript
// Follow-ups (NEW)
await supabase.rpc('create_follow_up', {
  p_company_id, p_customer_id, p_status, p_priority,
  p_channel, p_message, p_note, p_promised_date,
  p_next_action_date, p_invoice_id, p_quote_id,
  p_language, p_tone
});

// Existing functions now enhanced with state validation
await supabase.rpc('create_invoice_from_quote', { p_quote_id, p_due_date });
await supabase.rpc('archive_quote', { p_quote_id, p_reason });
await supabase.rpc('cancel_invoice', { p_invoice_id, p_reason });
```

#### State Machines
Quotes and invoices now follow strict state machines:

**Quote Statuses:**
- draft → sent, rejected
- sent → follow_up, accepted, rejected  
- follow_up → accepted, rejected
- accepted → (locked)
- rejected → (locked)

**Invoice Statuses:**
- unpaid → partial, paid, overdue
- Locked: paid & cancelled invoices cannot be edited

#### Audit Logging
Every mutation is now logged:

```sql
SELECT * FROM document_events WHERE company_id = '...';
-- Returns: who did what, when, why, and with what context
```

### For Operations

#### Database Changes
- Added `companies.owner_id` (optional FK to auth.users)
- All NOT VALID constraints remain; new mutations must satisfy them
- Orphan foreign keys were cleaned before constraints added
- RLS policies reviewed and re-enabled on all tables

#### Performance
- 9 new indexes for common queries
- No table rewrites; backward compatible
- Legacy data untouched

### For Compliance/Auditing

Every business operation is now tracked:
- ✅ Customer CRUD operations
- ✅ Quote creation, updates, archiving
- ✅ Invoice creation, cancellation  
- ✅ Payments received
- ✅ Follow-ups logged
- ✅ Who did it, when, and why

## Deployment Steps

### 1. Apply Migrations
```bash
# If using Supabase CLI
supabase migrations deploy

# Or via Supabase Dashboard: SQL Editor → paste migration files
```

### 2. Regenerate TypeScript Types
```bash
supabase gen types typescript --project-id <your-project-id> > src/integrations/supabase/types.ts
```

### 3. Deploy Updated Client Code
```bash
npm run build
npm start  # or deploy to your platform
```

### 4. Test

**Happy Path - Quote to Invoice:**
```typescript
// Create quote (still works)
await createQuoteWithLines({ ... });

// Accept quote (status = 'accepted')
// Create invoice (enforces accepted status)
await createInvoiceFromQuote(quoteId, dueDate);

// Record payment
await supabase.from('payments').insert({ invoice_id, amount });
```

**Error Cases - Now Caught:**
```typescript
// ❌ This now fails - accepted quote without invoice
await archiveQuote(quoteId); // Error: "Cannot archive accepted quote that has been invoiced"

// ❌ This now fails - creating 2nd invoice for same quote
await createInvoiceFromQuote(quoteId); // Error: "An invoice already exists for this quote"

// ❌ This now fails - creating follow-up for non-existent customer
await createFollowUp({ company_id, customer_id: badId }); // Error: "Customer not found"
```

## Migration Safety

### What Was Preserved
- ✅ All existing data
- ✅ Document numbering scheme
- ✅ Quote/invoice relationships
- ✅ Payment records
- ✅ User roles and access

### What Changed (Data Model Only)
- ➕ Added `owner_id` to companies (nullable, set where possible)
- ➕ Added follow-ups RPC functions (client-facing)
- ➕ Added audit triggers (invisible to users, logs to document_events)
- ➕ Added validation triggers (invisible, enforces business rules)
- ➕ Added indexes (invisible, improves performance)

### What Might Need Attention
⚠️ **Constraint Violations**: If legacy data violates new checks:
- Review: `NOT VALID` constraints in migrations
- Run validation queries (see PRODUCTION_SAFETY_SUMMARY.md)
- Delete or fix orphaned/invalid records before putting app in production
- Then: `ALTER TABLE ... VALIDATE CONSTRAINT ...;`

## Rollback Plan

If critical issues arise:

```sql
-- Drop the new triggers/functions (doesn't affect data)
DROP FUNCTION IF EXISTS public.create_follow_up(...);
DROP FUNCTION IF EXISTS public.update_follow_up(...);
DROP FUNCTION IF EXISTS public.delete_follow_up(...);

-- Drop the new triggers  
DROP TRIGGER IF EXISTS trg_enforce_quote_transitions ON quotes;
DROP TRIGGER IF EXISTS trg_prevent_edit_locked_invoice ON invoices;
-- ... etc

-- App will revert to old behavior with direct table inserts
-- Data remains intact
```

## FAQ

**Q: Do I need to update my code?**
A: Only if you use follow-ups. Change `insertFollowUp()` to `createFollowUp()`. Quotes and invoices unchanged.

**Q: Will existing quotes/invoices still work?**
A: Yes. Legacy data is preserved. Only NEW quotes/invoices enforce state machine.

**Q: What about the new constraints?**
A: They're marked `NOT VALID` for safety. Existing bad data won't break. New mutations must be valid.

**Q: When should I validate the constraints?**
A: Before going to production. Run the SQL validation queries provided.

**Q: Can I skip these migrations?**
A: Not recommended. They provide critical data safety. But technically you can; the app works without them.

**Q: Do I need to tell users anything?**
A: No. The changes are transparent. Follow-ups users might see "Create Follow-up" working differently (now server-validated).

---

For detailed production checklist, see: `PRODUCTION_SAFETY_SUMMARY.md`
