# Artissant-One commercial readiness discovery

Baseline main at 5a4b83d. Findings come from source and migrations. Deployment behavior, historical data, mobile usability and fiscal applicability remain to be verified. Priorities and the target workflow below are proposals.

## Current and proposed workshop workflow

| Stage and actor | Current behavior | Proposed launch outcome |
|---|---|---|
| Owner starts a workspace | Email and Google auth, company onboarding, owner creation RPC and company settings. Company-scoped policies and owner/admin/sales role types exist. | Owner can recover a failed setup, configure valid document details and give staff only approved access. Verify effective isolation. |
| Owner registers a customer | Create, edit and delete customer, with linked activity on the customer workspace. Quote and invoice references restrict deletion. | Reuse contacts on repeat jobs, distinguish billing identity and installation address where needed, preserve issued history and safely retire duplicates or inactive contacts. |
| Owner takes measurements and prices work | Quote lines carry category, product, description, dimensions, quantity, unit and price. No dedicated measurement visit workflow was identified. | Capture enough detail on a phone to quote and hand off the work. Establish dimension and pricing units, valid zero values, minimum billable size if needed, and TND precision. |
| Owner drafts and sends a quote | Draft editing, printable document, WhatsApp handoff, manual status changes and duplication. A WhatsApp handoff can mark a draft sent. | Keep the version offered to the customer identifiable. Define what sending means and how to replace a sent offer. |
| Customer accepts or requests changes | Accepted/rejected are statuses. A linked amendment starts a new quote. Conversion UI and the database disagree on acceptance gating. | Record what was accepted and by whom. Specify the effect of each accepted change on scope, balances and existing documents. |
| Customer pays an advance | All payments require an invoice. No pre-final-invoice advance flow was identified. | Record the actual receipt on the agreed work, issue the applicable document, and account for the amount exactly once. |
| Workshop delivers or installs | Installation is a quote charge. No dedicated completion or delivery event was identified. | Capture the smallest milestone or document justified by invoicing, collection or transport obligations. Define partial delivery only if needed by launch workshops. |
| Owner issues an invoice | Quote conversion copies total and establishes balance. Reprinting reads related quote lines and current customer/company data. A uniqueness migration conditionally installs one-invoice-per-quote protection. | Issue reproducible fiscal documents using the appropriate series and issue event. Define applicable fiscal regime and how advances, amendments and replacement documents interact. |
| Owner receives further payments | Add, edit and delete invoice payments. A trigger sums payment amounts and derives balance/status. Positive amounts and invoice bounds are guarded in the migrated schema. | Separate incorrect entry from actual refund and define a traceable correction path. Reconcile receipts and outstanding balance after every change. |
| Owner follows up | Follow-up queue, AI text drafting, WhatsApp handoff and history. Quote candidates are sent only. Dashboard also treats follow_up as pending. | A single actionable definition of due/overdue and follow-up eligibility. Drafting, handing off and recording contact have clear meanings. |
| Owner corrects or archives | Quote archiving excludes invoiced quotes. Invoice cancellation requires unpaid status with no payments. Events record archive and cancel. Payments have an edit/delete path. | Preserve originals, corrections and reasons. Support paid and unpaid correction scenarios as applicable and keep historical records discoverable. |
| Owner retrieves history and reviews activity | Customer workspace, documents and dashboard. Dashboard computes month receipts and outstanding/overdue balances from current data. | Distinguish money received, invoiced sales and outstanding balances. Every amount reconciles to retrievable source records. |

## Financial and document rules observed

- Company → customers → quotes → quote lines. Quotes may reference a parent quote. Invoices link back to quote and customer. Payments require an invoice. Follow-ups link to the company/customer and optionally a quote or invoice. Document events and number counters are company-scoped.
- Line total is quantity × unit price × area for m², length for linear metres, or 1 for pieces. Quote base is line subtotal minus discount plus transport and installation. One tax rate applies to the base. Client preview and transactional RPCs both compute totals. TND display uses three decimals. No explicit common rounding contract was established in the reviewed calculation paths.
- Stored quote states are draft, sent, follow_up, accepted and rejected. Archive is separate. Invoiced and paid shown by the quote lifecycle depend on related records. Invoice states include unpaid, partial, paid and overdue, with cancellation separately recorded. The trigger computes overdue during payment writes, while dashboard queries also derive it from dates.
- The latest conversion RPC checks company and archive state and locks the quote. It does not check accepted status. Unique quote/invoice linking, where installed, includes cancelled invoices. This makes replacement using the same quote a distinct design issue.
- Company membership and role are separate concepts. Policies include company-scoped reads and writes, including direct writes for business tables, and owner-oriented settings. Verify guarded operations and tenant isolation at the database boundary before launch. Source inspection alone does not establish the deployed effective permission set.

## Decision roadmap

| Priority | Decision | Depends on or affects |
|---|---|---|
| P0 | D01. Pre-final-invoice advances (approved in principle, detailed rules open) | Job commitment, invoice timing, receipts, final amount due, reminders and cash reporting |
| P0 | D02. Launch fiscal perimeter and issued document contract | Customer and issuer fields, supply vs installation, taxes and rounding, numbering, e-invoicing, transport documents, retention |
| P0 | D03. Accepted offer, amendments and authoritative state transitions | What can change, advances already received, workshop handoff, invoice source and replacement |
| P0 | D04. Financial corrections, cancellations, replacement and refund | Historical document data, payment audit, fiscal correction instruments, reporting |
| P0 | D05. Tenant isolation, roles, concurrent financial writes and integrity | Signup, owner/staff permissions, cross-company relationships and every money/document action |
| P1 | D06. Customer details and mobile measurement-to-quote usability | Required data, duplicate handling, dimensions, pricing and reuse |
| P1 | D07. Completion, delivery and installation milestones | Transport documents where applicable, invoice timing and collection |
| P1 | D08. Due dates, reminder ownership and contact history | Open balances, promises, removed items and WhatsApp action semantics |
| P1 | D09. Reconciliation, archive retrieval and pilot launch gates | KPI definitions, reporting dates, historical retrieval, realistic mobile and deployment checks |
| P2 | Optional enhancements after pilot evidence | Quote templates, deeper automation or staged delivery where evidence shows an ongoing need beyond launch |
| P3 | Inventory and advanced production management | Future expansion |

## Evidence and launch verification

- Repository evidence lives in the feature directories under src/features, src/routes/_app.tsx, the Supabase migrations and docs/SMOKE_TEST.md. The current smoke test covers customer creation through quote conversion, payment and reminders. Add scenario coverage for advances, amendments, cancellations, refunds, document reproduction, boundary dates, authorization and concurrent writes after requirements are approved.
- Official Tunisian guidance lists invoice obligations for its stated tax regime, including uninterrupted numbering. It also distinguishes VAT trigger events for local sales and services, including earlier receipts for services. The specific document and e-invoicing treatment for mixed supply and installation, advance receipts, corrections and each launch segment remains open. See [invoice obligations](https://www.finances.gov.tn/fr/node/952), [VAT event guidance](https://www.finances.gov.tn/fr/apercu-general-sur-la-fiscalite) and the [2026 Finance Law](https://www.finances.gov.tn/fr/node/2809).
- Competitor evidence is based on published workflows. [Finco](https://finco.tn/facturation/menuiserie-aluminium) describes quote-to-order, partial delivery and collection tracking. [Odoo](https://www.odoo.com/documentation/18.0/applications/sales/sales/invoicing/down_payment.html) documents fixed or percentage down-payment invoices and deduction at final invoicing. [Emmegi](https://www.emmegi.com/fr/produit-pdf/fp-pro-standard) documents technical joinery calculation and quotation export. Operational prevalence in target workshops and end-device usability still need pilot confirmation.

Launch acceptance should demonstrate the normal and exception paths end to end with the target workshop profiles, including a reproducible invoice, reconciliation to cash and outstanding balances, approved fiscal handling, and effective tenant/role restrictions. Candidate exclusions remain inventory, production planning and technical manufacturing optimization.
