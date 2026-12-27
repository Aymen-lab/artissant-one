# Artissant-One product decision log

Discovery baseline 5a4b83d. D01 is approved in principle. Its detailed business rules remain open. See [commercial readiness](commercial-readiness.md) for the dependent decision roadmap.

## D01 — Record advances before the final invoice

- Status: Approved in principle. Priority P0. Recording money received against accepted work before the final invoice is required at launch.
- Scenario: A customer accepts a 3,000 TND quote and pays 900 TND before installation. The workshop must know what was agreed, what it received and what remains payable.
- Current behavior: The payment record requires an invoice. Taking the advance in Artissant-One currently forces invoice creation first.
- Alternatives considered: (A) invoice the full amount first and record a partial payment, (B) record against accepted work before the final invoice and issue the appropriate supporting document, (C) defer pre-final-invoice advances and target an invoice-first launch segment.
- Decision: Option B. Option A and C were declined as the sole launch workflow. The approval leaves the applicable documents and all detailed behavior open.
- Cross-module implications: Acceptance, quote amendments, invoice timing, receipt evidence, cash reporting, balances, reminders, cancellation and refunds.
- Open discussion order: The remaining fiscal questions move to the dedicated compliance workstream. Product discovery now proceeds through the complete customer-to-payment experience, with D01.4 and D01.5 resolved in their natural workflow context.
- Next discussion: Customer and worksite context at quote creation. Detailed compliance questions are deliberately not the next product decision.

### D01.1 — Optional advance request on the quote

- Status: Approved on 2026-11-29.
- Decision: A quote may contain an optional advance request under its payment conditions. ~~It is disabled and blank by default.~~ Superseded by D17.1: a new initial quote requests 50 % by default.
- Entry modes: The owner may specify either a fixed TND amount or a percentage of the quote total TTC. Only one mode applies to a quote at a time.
- Draft behavior: A percentage request recalculates whenever the draft total TTC changes. A fixed request remains unchanged and must pass validation against the current quote total.
- Accepted terms: The requested mode, entered value, calculated TND amount and accepted total TTC are preserved when the commercial terms are accepted. Later quote changes must not silently rewrite the accepted advance term.
- Customer document: When enabled, the requested advance appears in the customer-facing quote as a payment condition.
- Financial effect: A request is not a receipt. It does not affect cash received, customer balances, outstanding amounts, dashboard cash KPIs or invoice balances until an actual payment is recorded.
- Receipt flexibility: The workshop may record one or more advances when no advance was requested and may record amounts that differ from the request.
- UX constraint: Keep the control inside the existing quote form under payment conditions. Do not add a separate configuration page or module.
- Cross-module implications: Quote version preservation, customer-facing document rendering, payment capture, requested-versus-received display, amendments, reminders and final-invoice allocation.

### D01.2 — Payment collection states and financial effect

- Status: Approved on 2026-11-29.
- Decision: Cheques and traites remain pending until the workshop confirms collection. A rejected instrument remains permanently visible in payment history with its rejection state.
- Immediate collection: Cash, confirmed bank transfers and successfully completed card payments are collected immediately when recorded.
- Multiple receipts: A quote may have multiple advance receipts, including mixed payment methods and receipts that differ from the requested advance.
- Canonical states: Pending, collected and rejected. Rejection changes the instrument's state rather than deleting its history. Correction of a data-entry error and an actual rejection remain distinct operations.
- Amount presentation: Show collected amounts, pending instruments and the amount not covered by either. The total still outstanding equals the agreed total minus collected amounts. Pending instruments are a separately identified part of that outstanding total until collected, preventing double counting.
- Customer balance: Only collected amounts reduce the financially paid balance. Pending instruments remain visible as payment commitments. Rejected instruments cease to cover any amount.
- Dashboard: Cash-received KPIs include collected amounts on the collection date. Pending and rejected instruments never count as cash. Pending collections appear as actionable exposure rather than revenue or cash.
- Reminders: Do not issue an ordinary payment reminder for an amount covered by a pending instrument before its expected collection date. Track that instrument as a collection action. When rejected, the amount returns to the uncovered reminder flow.
- Final invoicing: Only collected advances are eligible for automatic application. Pending instruments remain pending against the job and rejected instruments are never allocated.
- UX constraint: Immediate methods require no status choice. Selecting cheque or traite creates a pending entry and exposes only the reference and expected collection information needed to follow it. Collection confirmation and rejection are explicit actions from payment history.
- Open fiscal point: The commercial collection state does not determine the tax point or required document by itself. D01.3 must establish the applicable Tunisian treatment.

### D01.3 — Fiscal scope and supporting documents

#### D01.3.1 — Launch customer segments and fiscal readiness

- Status: Approved on 2026-11-29.
- Launch scope: Support individual and private-business customers. Public-sector customers, public procurement and their specialized workflows are explicitly outside the initial commercial scope.
- Customer types: Each customer is classified as Particulier or Entreprise. New customer entry defaults to Particulier and conditionally reveals only fields relevant to the selected type.
- Lightweight registration: Customer type and display name are sufficient to create a customer record. Contact details remain available without turning lead capture into fiscal onboarding.
- Fiscal readiness: Creating a customer, preparing a quote and issuing a fiscal document have separate validation levels. Before fiscal issuance, the system requires the customer and issuer information applicable to that transaction and prevents issuance while mandatory data is missing.
- Particulier data: Keep name, phone, WhatsApp and address. Exact identity and billing-address requirements at fiscal issuance remain subject to the Tunisian validation in D01.3.2.
- Entreprise data: Add legal name, tax identifier and billing address, with contact person and communication details optional for registration. Exact fiscal requirements remain subject to D01.3.2.
- Existing records: Do not silently classify historical customers as Particulier. Require confirmation of customer type before their first fiscal document under the new rules.
- Document consistency: Issued quotes, advance documents and invoices preserve the customer identity used at issuance. Later customer-record changes must not rewrite historical documents.
- Reporting: Customer type may be used as a filter or reporting dimension. It does not alter collected, pending or outstanding calculations.
- Cross-module implications: Customer registration, quote readiness, fiscal document validation, document snapshots, advance receipts, invoices, search, history and reporting.
- Open fiscal questions: Applicable VAT regime, withholding treatment, fiscal stamp, advance documentation and electronic invoicing depend on the workshop's own tax regime and the sale-versus-service nature of the transaction.

#### D01.3.2 — Workshop fiscal regime at launch

- Status: Approved on 2026-11-29.
- Launch scope: Target workshops operating under the régime réel and subject to VAT. Other fiscal regimes are outside the initial commercial scope.
- Configuration boundary: Store the workshop's actual fiscal profile and applicable defaults. Do not hardcode a 19% VAT rate and do not build a generic tax engine for arbitrary regimes.
- Company setup: Capture the legal name, fiscal identifier, registered address, VAT status, default VAT treatment and electronic-invoicing enrollment information required for compliant issuance. Exact mandatory fields will follow verified Tunisian requirements.
- Issuance gate: Prevent quote-to-fiscal-document issuance when mandatory workshop, customer, tax or transaction information is incomplete. Keep non-fiscal drafting available while showing what must be completed.
- Historical preservation: Every issued fiscal document preserves the issuer identity, customer identity, tax settings, tax bases, rates, amounts, fiscal stamp treatment and calculation results used at issuance. Later company-setting changes do not rewrite historical documents.
- Rate handling: The company default is a convenience, not an immutable rule. D01.3.3 determines whether a launch document needs one rate or line-level rates for the target transactions.
- Open requirements: Verify fiscal stamps, B2B withholding treatment, advance-document treatment and electronic-invoicing scope before finalizing document workflows.

#### D01.3.3 — VAT rate scope and preservation

- Status: Approved on 2026-11-29.
- Launch rule: Use one VAT rate for the entire quote or invoice. Genuinely mixed-rate transactions are outside the initial commercial scope.
- Tax base: Apply the document rate to products and associated transport and installation when they legally form part of the same taxable transaction. Fiscal stamp treatment remains separate from the VAT base unless verified law requires otherwise.
- Default and override: Default from the workshop's configured VAT rate. Permit a change before quote acceptance or fiscal issuance only to a legally applicable supported rate.
- Commercial preservation: When a quote is accepted, preserve its VAT rate, taxable base, tax amount and total TTC as part of the accepted terms. Later default changes do not recalculate the accepted agreement.
- Fiscal preservation: Issued advance documents, invoices, corrections and refunds retain their own applicable rate, bases, calculations and links to the originating commercial terms.
- Cross-document consistency: Advances, amendments, final invoices and refunds must allocate and reverse tax using the preserved source calculations, without recomputing from current company defaults.
- Unsupported transactions: If the job requires more than one legally applicable VAT rate, prevent fiscal issuance and explain that the transaction is outside launch scope. Do not silently apply the document rate to an unsupported item.
- Explicit exclusions: No line-level tax selection and no generic tax engine at launch.

#### D01.3.4 — Launch transaction scope

- Status: Approved on 2026-11-29.
- Launch scope: Artissant-One supports the sale of products, including products fabricated by the workshop, with transport and installation available as optional accessories to that sale.
- Accessory rule: Transport or installation belongs to the product-sale workflow and is not modeled as a separate job type at launch.
- Explicit exclusions: Stand-alone installation, repair and maintenance services are outside the initial commercial scope.
- Product implication: The customer-to-payment journey is designed around a fabricated or supplied product progressing from quote to accepted work, optional advance, fulfilment, invoice and final settlement. No service-order or maintenance-contract module is justified for launch.
- Compliance implication: The fiscal classification of the main sale and its accessory charges, including advance documentation, remains subject to the dedicated compliance workstream. The application must not silently process an excluded stand-alone service as though it were a supported product sale.

## Discovery sequencing agreement

- Status: Approved working approach on 2026-11-29.
- Preserve all approved decisions while reviewing Artissant-One as one owner journey rather than continuing field-by-field fiscal design.
- Consolidate stamp duty, withholding, advance documents, electronic invoicing and related regulatory validation into a dedicated compliance workstream.
- Review screens, actions and transitions in customer-to-payment order. Group related recommendations and ask for owner input only where a choice materially changes the workflow, customer experience, scope or financial meaning.
- No application or database implementation is authorized. Discovery documentation may be updated.

## D06.1 — Quote-owned chantier context

- Status: Approved on 2026-11-29.
- Central object: The quote remains the central business object for the customer job. Artissant-One will not introduce a separate Chantier or Project module at commercial launch.
- Optional fields: A quote may contain a project label, installation address, site contact and internal site notes. These fields remain optional unless the supported transaction or an applicable fulfilment/transport requirement makes a specific field mandatory.
- Defaults: When creating a quote, default relevant address and contact information from the selected customer. The owner may change the quote values independently without modifying the customer master record.
- Historical preservation: The chantier values belonging to an offered quote revision are preserved with that revision. The values accepted by the customer are immutable accepted-work data and are carried forward to relevant fulfilment and transport records.
- Visibility: Project label, installation address and site contact may appear on customer-facing documents where relevant. Internal site notes are private operational information and must never appear on a quote, invoice, receipt or other customer-facing document.
- Cross-module effect: Customer history, quote revisions, acceptance, fulfilment, transport evidence, invoicing and archive retrieval link to the quote rather than to a new project entity.

## D06.2 — Physical measurements and commercial pricing

- Status: Approved on 2026-11-29.
- Measurement unit: New physical width, height and length values are entered and displayed in millimetres. The interface converts them exactly to square metres or linear metres when the selected billing unit requires it.
- Supported billing units: Price per square metre, price per linear metre and price per piece are supported at launch.
- Separation of concepts: Physical dimensions describe the fabricated/supplied item; billing unit and unit price describe its commercial pricing. Changing the billing unit must not erase dimensions.
- Piece pricing: Dimensions may be recorded and preserved when pricing per piece. They are optional for the piece calculation unless another workflow or transaction requirement needs them.
- Required dimensions: Square-metre pricing requires the dimensions needed to calculate area; linear-metre pricing requires the applicable length; piece pricing requires no dimension for its price calculation.
- No hidden pricing rules: Do not apply an automatic minimum billable area, commercial dimension rounding or concealed price uplift. Any commercial adjustment must be visible through the selected billing unit, unit price or an explicit quote amount.
- Presentation: Quote entry, review and customer output clearly distinguish physical dimensions, quantity, billing unit, unit price and calculated line total.
- Precision: Use one documented calculation sequence and precision contract across the interface, transactional operations, documents, invoices and corrections. TND rounding must follow verified Tunisian monetary/fiscal rules; this verification remains in the compliance workstream.
- Historical migration: Converting stored historical dimensions from metres to millimetres is a unit migration, not a commercial recalculation. Preserve historical line totals, subtotals, taxes and document totals exactly. Retain the original source value or migration trace and do not force a lossy dimension rounding when a historical value does not convert to a whole millimetre.
- Mobile UX: Use an integer-oriented numeric keypad for new millimetre entry, clear unit suffixes, compact dimension summaries and immediate formula/total feedback.
- Explicit exclusions: No product configurator, material catalogue, minimum-price matrix or advanced pricing engine at launch.

## D06.3 — Owner-recorded quote acceptance

- Status: Approved on 2026-11-29.
- Launch mechanism: An authenticated workshop user records acceptance of one exact offered quote revision. This is an operational acceptance record and must not be labeled or presented as a verified customer signature.
- Required record: Acceptance date, acceptance method and accepting person/contact. Default the acceptance date to today and prefill the accepting person from the customer or relevant quote contact, while allowing correction and historical acceptance dates.
- Automatic audit data: Record the authenticated user and immutable system recording timestamp automatically. The business acceptance date and system recording timestamp remain distinct.
- Supported methods: Signed paper, in person, WhatsApp, email and phone. Optional notes and documentary evidence may be attached without making an upload mandatory.
- Accepted terms: Acceptance identifies and preserves the exact offered revision, customer and chantier snapshot, lines, prices, taxes, advance request, validity and customer-facing commercial terms.
- Expired offers: An expired offer is never silently accepted. The user must explicitly confirm that the unchanged terms were reconfirmed with the customer and record the reconfirmation date and method.
- Revision requirement: Any change to customer-facing scope, quantities, physical dimensions, prices, discounts, accessory charges, VAT treatment, requested advance, chantier information or other commercial terms requires a new offered revision before acceptance. Internal notes may change without a new customer offer because they are never part of the accepted customer terms.
- Launch exclusions: No mandatory customer portal, electronic-signature integration or verified message/read-receipt mechanism.
- Cross-module effect: Advances, amendments, fulfilment and final invoicing may only use the preserved accepted revision and subsequently accepted amendments.

## D06.4 — Accepted-work amendments, fulfilment and final invoicing

- Status: Approved on 2026-11-30.
- Central workspace: The accepted quote remains the central workspace throughout the commercial lifecycle. Do not introduce a Project, Job or Sales Order entity at launch.
- Consolidated view: Show the original accepted agreement, all accepted amendments, current contract total, collected advances, pending payments, remaining amount, fulfilment status and invoicing status together, while preserving their independent meanings.
- Amendment entry: The owner creates an amendment by editing a working copy of the current agreed scope. The system calculates the difference from that scope and presents the proposed additions, removals, changed values, net TTC delta and resulting contract total before the amendment is offered.
- Amendment authority: The accepted base quote and every historical amendment remain immutable. Only accepted amendments change the authoritative current contract. Draft, offered, rejected and withdrawn amendments do not affect contract totals, advances, balances or invoicing.
- Invoice gate: Final invoicing is blocked while any offered amendment remains unresolved. Each such amendment must first be accepted, rejected or explicitly withdrawn with an audit event.
- Contract total: Current contract total equals the accepted base quote plus the deltas of all accepted amendments in sequence. A later amendment is based on the complete current agreed scope, not directly on the original quote alone.
- Advance effect: Advances remain attached to the accepted work and are not rewritten when the contract changes. Collected advances reduce the amount remaining; pending instruments remain separately visible. A contract decrease below collected advances creates an explicit overpayment requiring resolution, never an automatic refund or deletion.
- Independent state dimensions: Commercial agreement, fulfilment, invoicing and payment/collection states are stored and displayed independently. Payment in full does not imply completion; completion does not imply invoicing; invoicing does not imply collection.
- Fulfilment: Support one job-level completion event appropriate to the transaction: collected by customer, delivered, or installation completed. Default its business date to today, allow historical recording, and capture the authenticated user and system timestamp automatically. Notes, photos or customer acknowledgement are optional.
- Transport documents: Required transport documentation is generated and tracked as its own document/event and is not made dependent on final installation completion. Exact requirements remain in the compliance workstream.
- Final invoice: Support one final commercial invoice derived from the accepted base plus all accepted amendments, in addition to any legally required advance or correction documents. Apply collected advances exactly once; pending instruments do not count as paid.
- Earlier invoicing: Allow final commercial invoicing before the completion event only when the user deliberately chooses it and all applicable fiscal eligibility rules are satisfied. Fulfilment remains open and visible after earlier invoicing.
- Post-invoice change boundary: Once the final invoice is issued, commercial value changes follow the approved correction/additional-document workflow rather than creating a pre-invoice amendment that silently changes the issued basis.
- Explicit exclusions: No partial fulfilment, progress invoicing, production tracking, milestone billing or separate Project/Job module at launch.

## D06.5 — Immutable corrections, cancellations and job-specific refunds

- Status: Approved on 2026-11-30.
- Audit principle: Accepted agreements, issued fiscal documents, collected payments, completed refunds and their historical events are immutable. Corrections create linked events/documents rather than editing or deleting history.
- Administrative correction versus refund: Correcting an erroneous payment entry is an administrative reversal/correction and is never presented as money paid back to the customer. An actual refund is a distinct outbound financial transaction.
- Pending-payment correction: An incorrectly entered pending instrument may be voided with a reason and replaced. Voiding and customer/instrument rejection remain different states and history events.
- Collected-payment correction: An erroneous collected entry is corrected through a linked reversal and, when applicable, a replacement entry. The original remains visible and the correction reconciles balances and cash reporting without pretending a customer refund occurred.
- Invoice drafts: An unissued invoice draft may be edited, abandoned or regenerated freely. Fiscal-document immutability and correction rules begin only at the verified issuance boundary.
- Issued documents: After issuance, reductions, cancellations or increases use the legally applicable linked correction, credit or additional document. The original document remains reproducible.
- Cancellation workflow: Show a summary of current contract total, collected payments, pending instruments, refundable amount, proposed retained amount and every unresolved obligation before confirmation. Require date, reason, authenticated user and recording timestamp.
- Refunds: Support full and partial job-specific refunds linked to the originating receipt and applicable correction document, with method, business date, reference, optional notes/evidence and an explicit completion state.
- Pending refunds: A planned or initiated refund remains a visible liability and does not change cash until completed. A completed refund changes cash and customer balance on its completion date.
- Retained amounts: Any amount retained after cancellation must be explicit, customer-visible, justified and supported by the mandatory fiscal treatment. It is never inferred automatically.
- Overpayments: Keep overpayments visibly unresolved until refunded or otherwise resolved by a later approved launch rule. Do not silently treat them as revenue.
- Scope boundary: No reusable customer-credit wallet and no transfer of money between jobs or customers at launch.
- Confirmation: Financially significant and irreversible actions require a clear consequence summary and explicit confirmation. Routine draft corrections remain simple and contextual.
- Reconciliation: Corrections, correction documents and refunds update document balances, customer balances, cash KPIs and reminder eligibility from the same linked events. They remain in the accepted-quote workspace's chronological history.
- Compliance dependency: Mandatory Tunisian correction documents, issue events, numbering, VAT/stamp treatment and retention requirements remain controlled by the compliance workstream.

## D06.6 — Action-oriented Home, reminders and navigation

- Status: Approved on 2026-11-30.
- Product intent: Home answers “What needs my attention today?” rather than acting as a purely analytical dashboard.
- Navigation: Desktop uses Home, Customers, Quotes, Invoices, Actions and Settings. Mobile uses Home, Customers, Quotes, Invoices and More; the full Actions view is reachable from Home and secondary navigation.
- Contextual actions: Advances, payments, amendments, fulfilment, refunds and corrections remain actions inside the authoritative accepted-quote or invoice workspace. Do not create separate modules for them.
- KPI set: Home shows Net cash for the selected period, current Outstanding invoiced balance, current Accepted not invoiced value and current Pending collection amount.
- KPI semantics: Period-based cash is visually and textually distinct from current balances. Accepted contract value is never described as revenue, invoiced sales or cash received.
- KPI reconciliation: Every KPI is actionable and opens the exact filtered records contributing to its amount, with sufficient breakdown to reconcile the total.
- Action prioritization: Rank actions dynamically using urgency, due/expected dates, financial impact and whether the item blocks a downstream business workflow. Group the result into Urgent, Upcoming and Routine.
- Deduplication: One underlying obligation produces one current action. Quote, invoice, payment and reminder views may reference the action but must not generate duplicate notifications.
- Reminder rules: Ordinary payment reminders apply only to uncovered due amounts. Pending instruments use collection actions; rejected instruments return the amount to uncovered reminders. Financial obligations cannot be hidden by marking a reminder done.
- Communication evidence: Opening WhatsApp or email does not prove contact. The user explicitly records contact method/date and optional note. Preserve existing AI-assisted WhatsApp drafting, but never send messages automatically at launch.
- Empty states: A new or fully up-to-date workshop sees useful empty states with the next valid actions, such as creating a customer or first quote, rather than zero-value analytical noise.
- Mobile rules: Use compact one-column action cards, large touch targets, bottom-sheet filters, concise state/amount summaries and preserved list/filter context. Avoid wide financial tables as the primary mobile interaction.
- Scope boundary: No automatic messaging, notification engine configuration or additional analytics module at launch.

## D06.7 — Predefined launch roles and sensitive-action authority

- Status: Approved on 2026-11-30.
- Role set: Launch uses exactly three predefined roles: Owner, Admin and Sales. Do not introduce configurable permissions or custom roles.
- Owner: Full company authority, including membership/role administration, company ownership, fiscal settings and every operational, commercial, financial and corrective action.
- Admin: Full operational, commercial, financial and fiscal authority, including payments, collection confirmation/rejection, fulfilment, invoice issuance/correction, cancellation and refunds. Admin cannot transfer company ownership; membership/role administration remains Owner-only at launch.
- Sales: May manage customers, draft/revise/communicate quotes, record owner-received customer acceptance, prepare amendment proposals, use AI-assisted drafting and manage follow-up/contact history. Sales receives the financial context necessary for commercial follow-up as read-only.
- Sales restrictions: Sales cannot record or correct payments, confirm/reject instruments, issue or correct fiscal documents, record fulfilment/transport completion, cancel accepted work, create/complete refunds, change fiscal settings, archive protected history or manage membership/roles.
- Enforcement: Apply authorization in both the application experience and every authoritative database/API operation. Hidden actions alone do not provide authorization.
- Least privilege: New non-owner members receive the least-privileged applicable predefined role. No action gains authority merely because its route or identifier is known.
- Tenant isolation: Every read and mutation is restricted to the authenticated user’s company, including relationships and indirect document/payment access.
- Audit: Every sensitive operation preserves authenticated user and immutable recording timestamp in addition to any user-entered business date.

## D07 — Technical planning authorization and delivery approach

- Status: Approved on 2026-11-30.
- Authorization: Technical planning (`plan`, `tasks`, `analyze`) is authorized for `specs/001-commercial-readiness`. Implementation of each phase requires separate explicit owner approval of that phase.
- Source of truth: `specs/001-commercial-readiness/spec.md` and this decision log govern all development. A conflicting technical artefact yields to them; a needed change is recorded here first.
- Architecture: Reuse the existing application architecture and technology stack (TanStack Start/React, TanStack Router/Query, Supabase Postgres with RLS and transactional RPCs, Tailwind/shadcn, Vitest). Do not rebuild the application from scratch.
- Incremental delivery: Work is organized into independently testable phases with explicit dependencies and acceptance criteria. Each phase leaves the application releasable.
- Gating: Tasks dependent on unresolved Tunisian fiscal verification, security verification, migration validation or pilot validation are separated from immediately implementable tasks and remain blocked until their gate closes. Gated behavior is built behind explicit extension points and issuance gates, never with guessed fiscal values.
- Current-state baseline: Planning uses the working tree as of 2026-11-30 (HEAD `9b7a2aa` plus uncommitted changes), which has advanced beyond the discovery baseline `5a4b83d`. Existing partial implementations are adapted to the specification rather than replaced.

## D08 — Brand, language and visual direction

- Status: Approved on 2026-11-30.
- Product name: The binding product and brand name is **Artissant-One**. The in-app name "PVALUX Business OS" and every "PVALUX" title, logo text and placeholder are replaced. Workshop (tenant) names remain the customer's own.
- Languages: The launch interface is French. The design system and components are built right-to-left ready (logical CSS properties, mirrored iconography where directional, no hard-coded left/right), so Arabic can be added later without rework. Arabic and Tunisian Arabic remain available inside AI-drafted customer messages.
- Visual direction: Establish a new visual world for Artissant-One. The incumbent navy/orange look and its type pairing serve as evidence and anti-reference, not as a constraint. Product truth, approved workflows, content and functions are preserved.
- UX before visuals: A dedicated end-to-end UX and workflow audit precedes the visual design system. Both are integrated into the Spec Kit plan and tasks before implementation. No implementation is authorized by this decision.
- Audit environment: Browser testing uses a local Supabase stack with seeded demo data, never the hosted project.
- Audit environment amendment (2026-11-30): Docker Desktop requires an organisation sign-in that is not available, so the owner chose a code-only audit of authenticated screens. Real browser screenshots cover login only. Authenticated-screen browser validation moves to implementation (Phase 0 harness).

## D09 — Visual world: Workshop Shop Drawing

- Status: Approved on 2026-11-30 (decision round, Impeccable seed reference `seed:3bfc51c05ef2c251`; the owner chose the "Workshop Shop Drawing" card over the assigned "Dinar Security Print", the "Boarding Pass & Gate Board" challenger and the category standard).
- World: The workshop's own fabrication-drawing language: drafting-paper ground with a faint construction grid, graphite line weights, precise condensed grotesk type, and dimension lines (cotes) in millimetres.
- Signature move: Dimension lines carry meaning. Physical dimensions and money are both "measured": a KPI or a job's amount carries a cote, and a job's settlement is measured as collected versus pending versus uncovered along one line.
- Mode: Operate. The world lends type, palette, density and the signature move only. Navigation, layout and controls remain standard web components (D06.6 navigation is unchanged).
- Detailed design system: `specs/001-commercial-readiness/design-system.md`. The final DESIGN.md is produced from the built world at the end of the implementation phase that delivers it.

## D10 — UX workflow requirements and acceptance budgets

- Status: Adopted for planning on 2026-11-30 from the end-to-end UX and workflow audit (`specs/001-commercial-readiness/ux-audit/ux-workflow-audit.md`). Subject to owner approval of the plan.
- Principle: Functional correctness (FR/AS) and user-experience quality (UXR) are separate acceptance gates. A phase passes only when both pass.
- Requirements: UXR-001 to UXR-017. They cover:
  - bottom navigation, and a single sticky primary action from one `nextAction()`;
  - sheets instead of centred dialogs, and a one-scroll draft or offered quote;
  - one money card and selector, the line-card order, and inline customer creation;
  - explicit send and contact confirmation, and the acceptance and payment sheets;
  - the in-workspace final invoice draft, no horizontal scrolling at 360 px, and 44 px targets with numeric keypads;
  - honest loading, error and empty states, the unsaved-change guard, preserved list context, and an end-to-end tap budget.
- Boundary: The UXRs refine how approved requirements are experienced. They add no business rule and change no approved decision. Removing Travaux, Bons de livraison and Produits from the main navigation follows FR-077–FR-079 and the owner decisions F-01–F-03 (D11).

## D11 — Owner decisions on code built after discovery and on planning assumptions

- Status: Approved by the owner on 2026-11-30, all as recommended in plan.md "Assumptions requiring owner confirmation". This closes task T007 and analysis findings I1, I2, I3 and I5.
- D11.1 (F-01) Product catalogue: kept only as optional, editable quote-line shortcuts, under Paramètres › Catalogue. No further catalogue scope at launch.
- D11.2 (F-02) Production-style `work_status`: retired from the UI and RPC grants. It is replaced by the single fulfilment event (Retiré / Livré / Posé). The column stays read-only for history. The Travaux module leaves the navigation.
- D11.3 (F-03) Delivery notes: full-scope transport evidence only at launch. No partial-quantity notes.
- D11.4 (F-04) `forfait` unit: hidden for new lines. Existing lines render as piece × 1, with no change to stored history.
- D11.5 (F-05) `follow_up` quote status: existing rows map to offered (`sent`) with a recorded event. Follow-up becomes a derived action.
- D11.6 (A-01) Sales may archive and restore customer master data. This does not affect protected history.
- D11.7 (A-02) Existing `quotes.notes` content moves to `internal_notes` (privacy first). The owner re-enters any text meant for customers.
- D11.8 (A-03) Travaux, Bons de livraison and Produits leave the main navigation (UXR-001). Their routes redirect and no data is lost.

## D12 — Development and test environment

- Status: Approved by the owner on 2026-11-30. It replaces the local Docker stack assumed in R-01, T003 and the D08 audit amendment.
- Environment: A separate hosted Supabase test project, `artissant-one-test` (ref `wpdqbbpecwxbhrswdyxw`, created 2026-11-30), in the owner's organisation (Central EU, Frankfurt). It is used for migrations, synthetic demo data, authentication, browser testing and development.
- Production (`srvsmcmgcbbigvfnsdjd`) stays read-only for all tooling: the MCP server `supabase` is `read_only=true`. Production data is never modified and no production migration is applied without explicit owner authorization.
- A second MCP server, `supabase-test`, is scoped to the test project. Before any write operation, the frontend environment and the CLI link must be verified to point at the test project.
- Credentials: the test database password is kept in the local secret store, never in the repository.

## D13 — Approved UI prototype "B+" replaces D09 and parts of D11

- Status: Approved by the owner on 2026-12-01 after reviewing the clickable prototype `design/full-ui/` (all screens) and a UX review against UXR-001–017. The owner chose to keep the prototype where it contradicts D11.
- D13.1 Visual direction: "B+" replaces D09 (Workshop Shop Drawing). Workspace style (Inter, black primary buttons, dense tables, tabs with counts, side drawers on desktop and bottom sheets on mobile), the Home money block (collected this month, receivables bar, six-month chart, three stat cards) and a navy sidebar (`#0F1F3D`). The prototype is the reference for the React port; DESIGN.md is rewritten from it.
- D13.2 Navigation (replaces D11.8 and the rail part of UXR-001): the desktop sidebar keeps Accueil, Actions, Clients, Devis, Travaux, Factures, Paiements, Bons de livraison, Catalogue and Paramètres. The mobile bottom bar stays Accueil, Clients, Devis, Factures, Plus; the Plus sheet holds the other modules.
- D13.3 Job progress (replaces D11.2 for the UI): the Travaux board and the stages À démarrer, En production, Prêt / Pose prévue, Réalisé and Facturé stay. The fulfilment event (Retiré / Livré / Posé) remains the only trigger for the final invoice.
- D13.4 Unchanged: D11.3 (full-scope delivery notes only) and D11.4 (`forfait` hidden for new lines) stay in force; the prototype is aligned to them.
- Consequence: spec.md, plan.md, design-system.md and tasks.md must be updated where they assume D09, D11.2 or D11.8 before the React port of the affected screens.

## D14 — Database hardening: applied technical decisions and open business questions

- Status: Technical items applied on the QA project on 2026-12-01 (migrations `20261206090000` to `20261206093000`, see `MIGRATIONS_README.md`). Items marked **Open** need an owner decision; the database keeps today's behaviour until then.
- D14.1 Applied — tenant authority: company membership (`user_roles`) is the only source of tenant access; a profile can no longer point at a company the user is not a member of, and removing a member ends access on the next request. Fixes a confirmed privilege-escalation path (a user without a profile row could attach to any company and become its owner).
- D14.2 Applied — financial integrity: related records can never belong to different companies (database keys); payments, invoices, quotes and the event journal are never deleted; issued invoices and their lines are frozen at the database level; a retried "Enregistrer le paiement" never records the payment twice.
- D14.3 Applied — retired: `set_quote_status` (status changes go through the revision workflow only), `quotes.notes`, `companies.logo_url`, `payments.method_legacy`.
- D14.4 ~~**Open — refunds:**~~ Resolved by D17.10 (2026-12-26). Previously: there is no refund record. Corrections (reversal, replacement), collection undo and rejected instruments exist; money paid back to a customer (overpayment, cancelled job) cannot be recorded. Needed before cancellations with collected advances are supported.
- D14.5 **Open — invitation expiry:** invitations stay valid until accepted or revoked. Proposal: 14 days.
- D14.6 **Open — simultaneous edits of one draft:** two people editing the same draft quote save in sequence and the last save wins (no data corruption, but no warning). Proposal: refuse a save made on an outdated version.
- D14.7 **Open — account closure:** a company with documents cannot be deleted (legal and financial history is protected). A closure / data-export procedure for a workshop leaving the service is not defined.
- D14.8 **Open — SVG logos:** the logo upload accepts SVG. Files are private and served from the storage domain, so the risk is low; restricting logos to PNG/JPEG would remove it.
- D14.9 Unchanged — fiscal gates: invoices keep `rule_set_version = provisional-1`; credit notes and supplementary invoices exist in the data model but are not implemented, pending validation of the Tunisian fiscal rules.

## D15 — Subscriptions, platform billing and platform administration

- Status: Applied on the QA project on 2026-12-02 (migrations `20261207090000` to `20261207092000`). Items marked **Open** need an owner decision.
- D15.1 One subscription per workshop (`company_subscriptions`, keyed by company). Every member shares it. Platform billing (`subscription_payments`) is a separate domain from workshop invoices and payments: separate tables, functions, permissions and reports.
- D15.2 Commercial settings, plans and promotions live in the database and are edited in the platform portal. Each subscription keeps a snapshot of its agreed terms (plan, monthly and annual price, trial end, grace days). Changing a setting or a plan affects new registrations only; an existing agreement changes only through an explicit, reasoned operator action, and then only for future payments.
- D15.3 Status is computed from server time on every request, never stored, so expiry needs no scheduled job. Precedence: `suspended` > `complimentary` > `active` (paid period running) > `past_due` (paid period ended, within the paid grace days) > `trialing` (trial running, plus trial grace days) > `cancelled` > `expired`. A cancelled subscription keeps its current paid period or trial, then becomes `cancelled` with no grace.
- D15.4 Access: `full` for trialing, active, past_due and complimentary; `read_only` for expired and cancelled. Suspension is read-only too, and the workshop cannot declare a payment until an operator restores it. Read-only means that sign-in, consultation, documents, members, company profile, document settings and the subscription page keep working; every business mutation (customers, catalogue, quotes, amendments, invoices, payments, follow-ups, deliveries, acceptance evidence) is refused by the database. Data is never deleted.
- D15.5 Trial: on company creation the current settings apply (default 60 days, no card). Onboarding retries and invitations never restart a trial. A user who already started a trial for another workshop gets no second trial; their new workshop starts payment-required (`expired`). With trials disabled, a new workshop also starts payment-required.
- D15.6 Renewal: the period starts at the current paid-through date while the subscription is active or within its paid grace (no free days, no gap), at the trial end while a trial is running, otherwise at the confirmation time. It lasts one calendar month or year. A confirmation is applied once only; a repeated request returns the already-confirmed payment.
- D15.7 Payments: the workshop declares a payment ("Activer mon abonnement"), which stays `pending` until an operator confirms it; the operator can also record and confirm a payment directly. Confirmed payments are never edited or deleted; a correction reverses the latest confirmed payment and restores the previous paid-through date, with a reason.
- D15.8 Promotions: a code gives a percentage or amount off the agreed prices (kept for later renewals), and/or extra trial days while the trial runs. There is one promotion per workshop, with an optional validity window, plan restriction and redemption limit.
- D15.9 Metrics: MRR is the sum of the monthly-normalised amounts (annual / 12) of confirmed payments whose period contains today, for non-cancelled, non-complimentary, non-suspended workshops. ARR = MRR × 12. Collected revenue is the sum of confirmed payments by confirmation date. Trial-to-paid conversion = workshops with a confirmed payment / workshops whose trial has ended.
- D15.10 Platform administrators are a separate, database-held list (`platform_admins`), unrelated to workshop roles. Every platform function requires membership and an MFA (`aal2`) session. The first administrator is added by the project owner in the SQL editor (see `MIGRATIONS_README.md`); later grants are audited. The portal shows commercial and contact data only, never quotes, invoices, customers or notes, and there is no impersonation.
- D15.11 Existing workshops at migration time are made complimentary, with the reason recorded, so QA demo data and fixtures keep working. A fresh production database has none.
- D15.12 Reminders are in-app notices computed from the configured intervals (default 14, 7, 1 and 0 days). E-mail reminders are not sent: no SMTP is configured.
- D15.13 **Open — tax presentation:** the subscription price tax treatment (TTC / HT / not subject) is a setting with no default; the interface says "régime de TVA à confirmer" until it is set.
- D15.14 **Open — fiscal receipts:** confirmed subscription payments are not tax invoices. Issuing compliant invoices to workshops needs validated Tunisian rules (release blocker).
- D15.15 **Open — online payment:** only manual confirmation exists. `subscription_payments.method` and the confirmation function are the integration boundary for a future provider (Konnect, Flouci) once its capabilities are confirmed.

## D16 — Owner instructions recorded during release validation

- Status: These instructions were given by the owner on 2026-12-02 and are applied in the code. They record what was decided; they add no new rules. Spec lines they supersede are struck through with a reference to this entry.
- D16.1 Applied — no AI drafting. The Lovable AI gateway, `ai.functions.ts`, `LOVABLE_API_KEY` and the legacy AI composer are removed, and no other AI provider replaces them. Follow-up messages come from deterministic French templates (friendly / firm / final), editable before sending, in one composer (`RelanceDrawer`) reached from Home, Actions, the customer page and the invoice page. The remaining FR-075 rules still apply: nothing is sent automatically, and opening WhatsApp records nothing until "Contact effectué ?" is confirmed. A future AI option would be a plan entitlement (D15.2) and needs its own decision.
- D16.2 Applied — no Lovable platform dependency. The build uses an explicit Vite / TanStack Start configuration. Deployment packaging is chosen with `NITRO_PRESET` when the hosting target is decided (see the launch blockers in the release report).

## D17 — Workflow simplification and settlement decisions (owner, 2026-12-26)

- Status: Approved by the owner on 2026-12-26 after the Business Workflow Simplification Audit (`docs/audit/workflow-simplification/REPORT.md` in the app repository). Option A (incremental simplification inside the current architecture) is approved; no Project/Dossier entity is introduced (confirms D06.4). Spec lines this entry supersedes are marked with a reference to D17.
- Principle: simple by default, detailed when needed. A 300 TND intervention and a 50,000 TND project use the same workflow without the same administrative effort. The application guides; it does not impose unnecessary operational restrictions.
- D17.1 Advance request default — supersedes "disabled and blank by default" in D01.1 / FR-021. A new initial quote requests a 50 % advance by default; the owner can change it per quote (percentage, fixed amount or none). Amendments carry no new request by default. All other D01.1 rules stay: a request is not a receipt, and accepted terms are never rewritten.
- D17.2 The advance is a recommended payment target, not a production gate. Production may start with a partial or missing advance. There is no backend block, owner override or extra permission. The missing advance is shown clearly and drives a financial follow-up. Pending cheques and traites stay distinct from collected money.
- D17.3 The payment dialog opened for an advance defaults to the remaining requested advance (requested minus collected and pending), not the full contract. The printed payment conditions must never state a different advance than the quote's advance request.
- D17.4 Financial follow-ups are independent of invoicing (settlement decoupling, migrations `20261226090000`, `20261226100000`). One obligation per accepted root quote: missing advance (only the missing part of the agreed advance), balance to collect, broken payment promise, outstanding invoice receivable; pending and rejected instruments are handled as collection actions with no overlapping amounts (confirms D01.2, D06.6). Follow-up history is kept when an invoice is issued later. Payment deadlines are optional; without a deadline or contractual milestone an amount is "à encaisser", never overdue.
- D17.5 Three independent dimensions are tracked and displayed: work status, financial settlement and fiscal invoicing (confirms D06.4). A completed, fully collected job shows "Soldé" whether or not an invoice is issued; where an invoice is still required, "Facture à émettre" remains its own action. Issued invoices, their numbering and frozen documents are never modified by later payment corrections.
- D17.6 Trop-perçu (migration `20261226110000`): collected money above the current contract is displayed as "Trop-perçu (dû au client)", never as a negative amount to pay. The invoice may be issued with paid capped at its total; the excess is logged and stays visibly unresolved (D06.5). Traceable job-specific refunds per D06.5 resolve it (resolves the refund part of D14.4); customer credit is deferred to a later iteration (D06.5 scope boundary unchanged).
- D17.7 Cancellation with collected money shows a financial regularization action; the refundable amount is never assumed to equal everything collected (D06.5 retained-amount rules apply).
- D17.8 Simplification rules for the UX iterations: one source of truth for next actions; Actions is a daily work queue keeping Urgent / Upcoming / Routine with the less relevant groups collapsed (D06.6); relance status derived where possible; amendments handled from the accepted-quote workspace without duplicate buttons; fulfilment, delivery note and work status synchronized; detailed production stages kept (D13.3) but the common path lightweight; invoice preparation simplified while issuance keeps an explicit confirmation; explicit confirmation of real customer contact kept (D06.6, D16.1); technical terminology removed; visual identity and navigation unchanged unless proposed separately (D13.2).
- D17.9 Delivery: small, independently validated iterations; each stops for owner testing; no production deployment without owner approval (D07).
- D17.10 Applied on QA on 2026-12-26 (I2, migration `20261227090000_refunds_job_cancellation`): refunds and job cancellation.
  - Refunds are `customer_refunds` rows (pending → completed or cancelled), linked to the root quote, the customer and the latest collected receipt; never payments, never part of an invoice's paid amount or allocations. Completed and cancelled refunds are immutable; nothing is deleted. Owner/Admin only.
  - Refundable = collected − basis − (pending + completed refunds); basis = retained amount of a cancelled job, else the issued invoice total, else the current contract. Checked under the root quote lock; a reversal or collection undo that would leave refunds above the excess is refused.
  - A pending refund is a liability with no cash effect; a completed refund reduces cash on its completion date (Home) and the customer's "Total encaissé".
  - `cancel_job` needs a reason, a business date and an explicitly entered retained amount (0 to min(contract, collected − refunds)); the drawer never prefills it. Refused while an invoice exists (an issued invoice needs an avoir, still gated by G-FIS-08), an amendment is unresolved or a cheque/traite is pending. A cancelled job takes no new payment, invoice, amendment, fulfilment or delivery note; its money columns are frozen. The refundable rest is a "Rembourser le client" action.
  - Production start stays free of any advance gate (D17.2).
  - D14.4 (refunds) is resolved by this entry; customer credit stays deferred.
- D17.11 Applied on QA on 2026-12-26 (audit R9, migration `20261227100000_issued_invoice_advance_history`): an issued invoice is an immutable document; its payment status is dynamic. The advances it deducted at issue are append-only history (`invoice_advance_allocations.source = 'issue'`): reversing an advance after issue releases its allocation (released_at/by/reason) instead of deleting it, and the printed issued invoice always shows the deduction recorded at issue. Paid, balance and status keep following the money, so a reversed advance becomes payable again without changing the document.
- D17.12 Applied on QA on 2026-12-26 (I3): one next-action rule and a daily queue.
  - One next-step rule (`quote-next-step.ts`) feeds the quote workspace, the Devis list, the customer page and the Travaux board; a cancelled job's only step is "Rembourser le client" while money is owed back. Production may still start without the full advance (D17.2): a started job follows its stage.
  - One ranked action list (`home-model.ts`) feeds Home, Actions and the sidebar badge. Actions are grouped Urgent (late money, broken promise, rejected or due cheque, money owed back), À venir cette semaine (decisions, invoices to prepare or issue, dated items within 7 days) and Plus tard (amounts without deadline, later cheques). Urgent is open; the other groups are collapsed with their count (D06.6). Priority is the group. The badge counts urgent actions.
  - The relance status is derived (promise date → promise, final tone → escalated, confirmed contact → waiting), never chosen. Explicit contact confirmation stays (D06.6, D16.1).
  - "Encaisser" on a customer page offers only that customer's items (and opens the only one directly); the payment picker uses the current contract and skips cancelled jobs.
- D17.13 Applied on QA on 2026-12-27 (I4, migration `20261227110000_i4_amendment_work_sync`): avenants from the original devis and one owner per work status.
  - An avenant is handled from its original devis: one head entry named after what is left to do ("Finaliser l'avenant" for a draft, "Réponse à l'avenant" once sent; Home and Actions use the same words) opens the review drawer (Retirer / Modifier / Envoyer, then Retirer / Enregistrer le refus / Enregistrer l'acceptation). The banner no longer carries a second review button, and "Avenant" / "Créer un avenant" is hidden while one is open. Only a draft devis offers "Modifier"; a sent or accepted devis changes through a revision or an avenant.
  - Avenant lines keep the agreed line they were copied from (`source_line_id`) through edits, so the review shows one "Modifié" row instead of "Retrait" + "Ajout". A source line belongs to the same job and is used once per avenant (trigger, unique index).
  - An avenant always belongs to the customer of its original devis (trigger; the editor locks the customer and hides "Nouveau client").
  - Work status: "Terminé" is set only by recording the realisation (`record_fulfilment`), "Annulé" only by `cancel_job`; `set_quote_work_status` refuses both and refuses any change once the work is realised (no move back to an earlier stage).
  - A delivery note marked delivered that, with the job's other delivered notes, covers the whole current scope records the realisation (kind delivery, traced to the note) when no pose is billed or planned. With a billed or planned pose the job stays open until the pose is recorded.
  - Actions queue correction (D17.12): an amount "à encaisser" with neither a deadline nor a planned follow-up date is "Plus tard", as decided; it was shown under "À venir". Validated on an isolated synthetic workshop (`supabase/qa/actions-fixtures.sql`, 14 scenarios).
  - D17.1, D17.2 and D17.4–D17.11 are unchanged: no advance gate, settlement, production and invoicing stay independent, issued invoices and payment history are untouched.
- D17.14 Applied on QA on 2026-12-27 (I5, final workflow-simplification iteration; no migration): what is owed, in plain words.
  - A broken payment promise asks for what was due when it was made: before the work is realised and while part of the advance is missing, the missing advance only (collected money and pending cheques/traites deducted); once the advance is covered, the work realised or the invoice issued, the uncovered balance. A promise has no amount of its own; one obligation per root quote and no overlapping amounts (D17.4) are unchanged.
  - No invented date: an amount "à encaisser" without deadline or planned follow-up date reads "Sans échéance" on Actions (its internal sort date is never shown). Real deadlines and follow-up dates, and the D17.12 groups, are unchanged.
  - Terminology: "Non couvert" becomes "Reste à encaisser" (nothing in hand yet; pending cheques and traites are shown separately); an invoice's bottom line stays "Reste à payer" (its fiscal balance). An issued, unpaid invoice reads "Émise" (no sending is recorded for invoices). "R1" is gone from the screens: a quote shows "révision 2" only from its second version; printed documents are unchanged. "il y a 0 jours" reads "aujourd'hui", one day "hier".
  - Final invoice preparation previews the invoice in its drawer (contract, already collected, remaining or trop-perçu) and proposes a due date, always editable: the job's balance deadline while ahead, else the days written in the company's payment terms ("à 30 jours"), else today for payment at delivery or receipt, else 30 days. The draft is still checked on its page and issued with an explicit confirmation; numbering and issued documents are untouched (D17.11).
  - D17.1–D17.13 are unchanged.

## D18 — FODEC (owner, 2026-12-27)

- D18.1 Applied on QA on 2026-12-27 (migration `20261228090000_fodec`, additive): FODEC 0 % or 1 %.
  - Fiscal rules applied (Tunisian practice; to be confirmed by the workshop's accountant):
    - FODEC is 1 % of the HT sale price of goods manufactured by the workshop.
    - FODEC is part of the TVA base: TVA = (HT after discount + FODEC) × TVA rate.
    - TTC = HT after discount + FODEC + TVA. Services are outside the base.
    - Each amount is rounded to the millime as in contract provisional-1.
    - Contract provisional-1 is unchanged: with rate 0 every result is identical.
    - Example: 1 000 HT → FODEC 10 → TVA 191,900 → TTC 1 201,900.
  - Paramètres has "FODEC par défaut (%)" next to the default TVA (0 or 1; 0 for every existing workshop). It prefills new devis only. It never changes an existing devis, avenant or invoice.
  - Devis: "FODEC (%)" sits next to "TVA %" and can be changed while the devis is editable.
  - Mixed transactions:
    - Only lines marked "Soumis au FODEC" count. This is the default for new lines; untick service lines.
    - Transport and pose (header amounts) are never in the base.
    - The discount applies to the lines: the FODEC lines carry their pro-rata share of it.
  - Stored per devis (`fodec_rate`, `fodec_base`, `fodec_amount`) and per line (`fodec_applicable`).
  - The offered/accepted snapshot includes FODEC only when a rate applies. Every devis without FODEC, including devis offered before the migration, keeps the same terms and can still be accepted.
  - An avenant copies the agreed rate and line flags, not the current company setting. The avenant review shows a change of rate.
  - The invoice prints the FODEC of its agreed scope, which is frozen at acceptance. Devis and invoice documents show a "FODEC 1 %" line between Total HT and TVA when FODEC is charged.
  - Acompte (50 % default), solde, relances, trop-perçu and refunds use the resulting contract total through the existing logic. No FODEC-specific workflow or payment rule exists.
  - Timbre fiscal and other charges are not part of this decision.
  - D17.1–D17.14 are unchanged.
