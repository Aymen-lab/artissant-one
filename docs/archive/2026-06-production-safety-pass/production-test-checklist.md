# Production Safety Regression Checklist

Run this after pushing the new Supabase migrations to a disposable/staging project.

## Local checks

- `npm run typecheck`
- `npm run lint`
- `npm run test`
- `npm run build`
- `npx supabase db reset` when Docker is available

## Tenant isolation

- Sign in as user A, create a company, customer, quote, invoice, and payment.
- Sign in as user B in another company and confirm user A data is not visible.
- As user B, attempt to read or mutate user A company UUIDs through normal app/API paths; each attempt must fail.
- Confirm unaffiliated users cannot attach themselves to an existing company by updating `profiles.company_id`.

## Quote lifecycle

- Create a draft quote and confirm it appears in the quote list and dashboard counts.
- Move draft -> sent -> follow_up -> accepted.
- Move rejected -> draft or rejected -> sent, then edit and resend.
- Confirm accepted, invoiced, and archived quotes cannot have financial/customer/project fields changed except through approved RPC flows.
- Archive a quote with a reason and confirm it is hidden from normal lists but still viewable by direct detail link inside the same tenant.

## Invoice lifecycle

- Convert an accepted quote into an invoice.
- Cancel the invoice and confirm dashboard totals exclude it.
- Convert the same quote again after cancellation and confirm only active non-cancelled invoices block recreation.
- Confirm direct client-side invoice cancellation is unavailable outside `cancel_invoice`.

## Payments

- Create invoice total 100.
- Add payment 100 and confirm invoice becomes paid with balance 0.
- Void the payment and confirm invoice becomes unpaid/partial with balance 100.
- Try adding payment 101 and confirm the database rejects overpayment.
- Try editing an active payment so active non-voided payments exceed invoice total and confirm the database rejects it.
- Confirm voided payments remain in history and do not count toward paid/revenue/outstanding calculations.

## Dashboard and cache

- After quote, invoice, payment, customer, and follow-up mutations, confirm dashboard KPIs and dashboard actions refresh without a manual reload.
- Active customers count only `customers.archived_at is null`.
- Active quotes count only `quotes.archived_at is null`.
- Invoice counts and balances exclude `invoices.cancelled_at is not null`.
- Payment revenue/collected totals exclude `payments.voided_at is not null`.

## Archive hygiene

- Confirm `.env`, `.env.local`, `supabase/.temp`, `dist`, `node_modules`, and generated archives are not committed.
- Keep `.env.example` only, with placeholders and no secrets.
