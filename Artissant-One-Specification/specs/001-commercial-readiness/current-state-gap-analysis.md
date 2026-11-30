# Current implementation versus target specification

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
