# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary: the workshop owner** of a small Tunisian aluminium, PVC or similar joinery workshop (1–10 people). The owner is commercially and fiscally responsible. They quote on site and in the workshop, usually on a smartphone, between measuring, phone calls and production. They must know at any moment what was agreed, what was received and what remains payable.
- **Admin**: a trusted staff member with full operational, financial and fiscal authority, except ownership and membership.
- **Sales**: a staff member who manages customers, quotes, revisions, recorded acceptances, amendment proposals and follow-ups, with read-only financial context.
- **Customers of the workshop** (Particulier or private Entreprise) never log in. They receive quotes, invoices and messages (printed, PDF or WhatsApp) produced by the product.

## Product Purpose

Artissant-One lets a workshop run the whole customer-to-payment journey without parallel spreadsheets or destructive history changes:

register a customer → prepare and communicate a quote → preserve acceptance → collect advances → manage accepted changes → record completion → issue one final invoice → collect the balance → resolve cancellations and refunds.

Success means that every amount shown reconciles to its records. It also means the owner always sees what needs attention today, and that offered, accepted and issued documents remain reproducible.

## Positioning

A mobile-first operating tool built around one central object: **the quote is the job's workspace from first draft to final settlement**. There are no separate Project, Job, Order or Production modules. Physical dimensions are captured in millimetres, separate from commercial pricing. Collected, pending (cheque or traite) and uncovered money are distinguished everywhere. The product is for Tunisian régime réel, VAT-registered workshops, and it refuses to guess fiscal rules it cannot verify.

## Operating Context

- Smartphone at the worksite or in the workshop, often one-handed, with intermittent connectivity. Desktop for reviewing, printing and invoicing.
- Communication with customers happens over WhatsApp, phone, in person, by email and on printed paper. Acceptance is recorded by the workshop, never e-signed.
- Payment instruments: cash, bank transfer, card, cheque and traite. Cheques and traites stay pending until collected.
- Currency is TND with three decimals (millimes). Documents are in French.

## Capabilities and Constraints

- Approved scope and rules: `Artissant-One-Specification/specs/001-commercial-readiness/spec.md` (FR-001–FR-087) and `docs/product/decision-log.md` (D01–D08). Those documents are the source of truth.
- Navigation: desktop shows Home, Customers, Quotes, Invoices, Actions and Settings; mobile shows Home, Customers, Quotes, Invoices and More. Advances, payments, amendments, fulfilment, corrections and refunds are contextual actions, not modules.
- Launch roles are exactly Owner, Admin and Sales.
- Launch exclusions: public procurement, other fiscal regimes, mixed VAT, stand-alone services, inventory, configurator, production planning, partial fulfilment, progress billing, credit wallet, customer portal, e-signature and automatic messaging.
- Stack: TanStack Start, React 19, Supabase, Tailwind v4, shadcn/radix. Evolve the existing app; never rebuild it (D07).
- Interface language is French at launch, with **RTL-ready** layout for a later Arabic interface (D08).
- Open: the Tunisian fiscal rules (stamp, withholding, e-invoicing, advance and correction documents, rounding, retention) are external gates. The UI must show blocked issuance honestly rather than invent values.

## Brand Commitments

- The product name is **Artissant-One** (D08). "PVALUX Business OS" is retired.
- No logo, mark or brand palette exists yet. A **new visual world** is to be established (D08). The incumbent navy and orange look is evidence and anti-reference only.

## Evidence on Hand

- No real customers, testimonials, screenshots of production use, metrics or press exist. Do not fabricate any.
- Demo data used for audits is synthetic and must be labelled as such.

## Product Principles

1. **One job, one workspace.** Everything about a customer's job is reached from its quote. Never send the owner hunting across modules.
2. **Money tells the truth.** Collected, pending, rejected and uncovered are visibly different. No screen counts a promise as cash, and no KPI can fail to reconcile.
3. **History is never rewritten.** Offered, accepted and issued facts are frozen. Corrections are visible, linked events.
4. **The next step is obvious.** Each screen leads with the one valid next action for the current state and hides actions that are not valid.
5. **Phone first, calm under pressure.** Fast entry with big targets, sensible defaults and no lost work. Consequences are stated plainly before an irreversible step.

## Accessibility & Inclusion

- WCAG 2.2 AA contrast and target size (44 px minimum touch targets), visible focus, and full keyboard operation on desktop.
- Readable outdoors on a phone: high contrast and no information carried by colour alone (states always have text).
- Bidirectional-ready layout for a future Arabic interface (D08).
