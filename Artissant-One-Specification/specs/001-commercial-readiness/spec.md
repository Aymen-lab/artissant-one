# Feature Specification: Artissant-One Commercial Readiness

**Feature Branch**: `[not created — discovery only]`

**Created**: 2026-11-30

**Status**: Product specification complete — external compliance and launch validation gates open

**Input**: Finalize the existing Artissant-One product for Tunisian aluminium, PVC and similar workshops, prioritizing a complete mobile-first customer-to-payment workflow over additional ERP modules.

## Product Objective and Scope

Artissant-One enables a workshop owner to register a customer, prepare and communicate a quote, preserve acceptance, collect advances, manage accepted changes, record completion, issue one final commercial invoice, collect the remaining balance and resolve cancellations or refunds without parallel spreadsheets or destructive history changes.

Commercial launch targets Tunisian workshops operating under the régime réel and subject to VAT. It supports Particulier and private Entreprise customers and product sales, including fabrication, with optional accessory transport and installation.

## Clarifications

### Session 2026-11-30

- Approved product decisions are consolidated from `docs/product/decision-log.md` through D06.7.
- No implementation, refactoring or database modification is authorized by this specification.
- Regulatory conclusions remain launch gates until verified through `docs/product/compliance-workstream.md`.
- Launch authorization is fixed to predefined Owner, Admin and Sales roles with least privilege and enforcement in both the application and authoritative operations.
- D07 (2026-11-30) authorizes technical planning (`plan.md`, `tasks.md`, `analysis.md`). Implementation proceeds phase by phase, each phase only after explicit owner approval, reusing the existing architecture and stack.

## User Scenarios & Testing

### User Story 1 — Start a customer relationship (Priority: P0)

A workshop user registers a Particulier or Entreprise quickly, avoids accidental duplicates and begins a quote without completing unnecessary fiscal data.

**Why this priority**: Every commercial journey starts with an identifiable reusable customer.

**Independent Test**: A first-time user can create a customer from the customer list or quote editor and continue directly to a preselected draft quote.

**Acceptance Scenarios**:

1. **Given** a new Particulier prospect, **When** the user enters type and name, **Then** the customer can be saved without fiscal-document fields.
2. **Given** a possible normalized phone or tax-identifier match, **When** the user saves, **Then** the product warns about the likely duplicate and permits an explicit distinct-customer override.
3. **Given** a customer with commercial history, **When** the user tries to remove it, **Then** deletion is unavailable and archival preserves all history.

### User Story 2 — Build a mobile quote (Priority: P0)

The owner prepares a clear quote with optional chantier context and product dimensions in millimetres while keeping physical measurement separate from commercial pricing.

**Why this priority**: Fast, reliable quotation is the core workshop task.

**Independent Test**: On a smartphone, the owner can create a multi-line draft with m², linear-metre and piece-priced lines and review the exact customer-facing output.

**Acceptance Scenarios**:

1. **Given** a selected customer, **When** a quote starts, **Then** relevant address/contact data is defaulted once into independently editable chantier fields.
2. **Given** dimensions of 1200 × 1400 mm and m² pricing, **When** quantity and unit price are entered, **Then** the calculation uses exactly 1.680 m² per unit and displays dimensions separately from billing details.
3. **Given** piece pricing, **When** dimensions are present, **Then** they remain recorded but do not alter the piece calculation.
4. **Given** internal commercial or site notes, **When** the customer preview is opened, **Then** no internal note appears.

### User Story 3 — Communicate, revise and accept an offer (Priority: P0)

The owner preserves exactly what was offered and records practical customer acceptance without claiming a verified electronic signature.

**Why this priority**: Fabrication, advances and invoicing require an authoritative agreement.

**Independent Test**: An offered revision remains reproducible while later negotiations create a separate revision that can be accepted independently.

**Acceptance Scenarios**:

1. **Given** a draft, **When** the owner confirms it was communicated, **Then** that revision becomes immutable and the method/date are recorded.
2. **Given** changed customer-facing terms, **When** the owner edits the offer, **Then** a new draft revision is created and the prior offered revision remains reproducible.
3. **Given** an offered revision, **When** acceptance is recorded, **Then** the acceptance date, method, accepting person, authenticated user and recording timestamp are retained.
4. **Given** an expired offer with unchanged terms, **When** the owner records explicit reconfirmation, **Then** acceptance is permitted and both expiry and reconfirmation evidence remain visible.

### User Story 4 — Record advances and payment commitments (Priority: P0)

The owner records money and instruments against accepted work before the final invoice while distinguishing collected cash from pending and rejected commitments.

**Why this priority**: Advances are required for real workshop cash flow and launch readiness.

**Independent Test**: Multiple mixed-method advances reconcile to collected, pending and uncovered amounts without requiring a final invoice.

**Acceptance Scenarios**:

1. **Given** an accepted quote with no requested advance, **When** cash is received, **Then** an advance may still be recorded and counts immediately as collected.
2. **Given** a cheque or traite, **When** recorded, **Then** it remains pending until explicitly collected or rejected.
3. **Given** a rejected instrument, **When** rejection is recorded, **Then** history remains visible and its amount returns to uncovered reminder eligibility.
4. **Given** an optional percentage advance request on a draft, **When** the draft total changes, **Then** the requested amount recalculates without creating cash or changing balances.

### User Story 5 — Amend accepted work (Priority: P0)

The owner changes current agreed scope through an intuitive working copy while the product derives and presents the delta.

**Why this priority**: Real jobs change after acceptance; overwriting the accepted quote would destroy commercial history.

**Independent Test**: An amendment can add, remove and modify scope, show the net change and resulting contract total, then affect the contract only after acceptance.

**Acceptance Scenarios**:

1. **Given** accepted work with prior accepted amendments, **When** a new amendment starts, **Then** the editable working copy represents the entire current agreement.
2. **Given** owner modifications, **When** amendment review opens, **Then** additions, removals, changed values, net TTC delta and resulting contract total are explicit.
3. **Given** an offered unresolved amendment, **When** final invoicing is attempted, **Then** it is blocked until the amendment is accepted, rejected or withdrawn.

### User Story 6 — Complete and invoice the job (Priority: P0)

The owner records the job-level completion event and produces one final commercial invoice from the accepted agreement and accepted amendments.

**Why this priority**: Completion and invoicing must remain correct without adding Project, Job or production modules.

**Independent Test**: A completed job produces one final invoice, applies collected advances once and leaves pending instruments unpaid.

**Acceptance Scenarios**:

1. **Given** accepted work, **When** the owner records collected-by-customer, delivered or installation-completed, **Then** fulfilment changes independently of payment and invoice states.
2. **Given** required transport evidence before installation, **When** it is issued, **Then** transport history is preserved without marking installation complete.
3. **Given** finalized accepted scope, **When** a final invoice is issued, **Then** it contains the accepted base and all accepted amendments and applies each collected advance once.
4. **Given** deliberate earlier invoicing, **When** fiscal eligibility is satisfied, **Then** invoicing may occur while fulfilment remains open.

### User Story 7 — Correct, cancel and refund safely (Priority: P0)

The owner resolves mistakes and cancellations using linked, understandable actions while preserving immutable financial history.

**Why this priority**: Destructive payment edits or document replacement make balances and audit history unreliable.

**Independent Test**: Administrative correction, customer refund and fiscal correction produce distinct histories and reconcile to the same balances and cash totals.

**Acceptance Scenarios**:

1. **Given** a duplicate collected-payment entry, **When** it is administratively corrected, **Then** cash is reversed without recording an outbound customer refund.
2. **Given** accepted work with collected and pending amounts, **When** cancellation starts, **Then** the owner sees a settlement summary and unresolved obligations before confirming.
3. **Given** a completed partial refund, **When** history and KPIs are viewed, **Then** it appears as outbound cash linked to the source receipt and correction document.
4. **Given** an unissued invoice draft, **When** it is changed or abandoned, **Then** no fiscal correction workflow is required.

### User Story 8 — Run the workshop from Home (Priority: P1)

The owner sees urgent, upcoming and routine work with four reconciled KPIs and opens the exact contributing records.

**Why this priority**: The product must drive daily action, not merely display analytics.

**Independent Test**: Every Home amount reconciles to its filtered records, and each underlying obligation appears as one current action.

**Acceptance Scenarios**:

1. **Given** overdue uncovered money and a pending cheque, **When** Home loads, **Then** the uncovered amount creates a payment action and the cheque creates one collection action without duplicate reminders.
2. **Given** a KPI, **When** it is selected, **Then** the contributing filtered records and their summed breakdown match the displayed amount.
3. **Given** a newly registered workshop, **When** Home has no commercial data, **Then** useful next steps replace zero-heavy analytics.
4. **Given** a prepared WhatsApp message (template, D16.1), **When** the owner reviews it, **Then** no message is sent and no contact is recorded until the owner performs and records those actions.

### Edge Cases

- A historical metre dimension converts to a non-integral millimetre value; its original value and commercial totals remain unchanged.
- An accepted negative amendment reduces contract value below collected advances; the resulting overpayment remains unresolved until a job-specific refund or approved resolution.
- A pending instrument reaches its expected date without confirmation; it becomes urgent collection work but not collected cash.
- A fully paid job remains uncompleted; payment status must not alter fulfilment.
- A completed job remains uninvoiced; fulfilment must not create an invoice silently.
- A customer/company master record changes after an offer, acceptance or fiscal issuance; historical snapshots remain unchanged.
- Two users attempt a protected financial transition concurrently; only one authoritative result may succeed and no duplicate allocation may occur.
- An offered amendment exists during cancellation or final invoicing; the owner must resolve or withdraw it explicitly.
- Fiscal readiness becomes incomplete after a draft is prepared; drafting remains available while issuance is blocked with corrective guidance.
- ~~An AI service is unavailable; manual WhatsApp message composition and follow-up recording remain available.~~ *(no AI service since D16.1; messages come from templates and stay editable)*

## End-to-End Acceptance Scenarios

- **AS-001 Normal B2C flow**: Register Particulier → create millimetre-based quote → communicate → record acceptance → collect cash advance → record installation completion → issue final invoice → apply advance once → collect final cash → reconcile Home and customer history.
- **AS-002 B2B pending cheque**: Register Entreprise → accept quote → record pending cheque advance → suppress ordinary reminder for covered amount → confirm collection → include cash on collection date → issue final invoice with collected advance.
- **AS-003 Rejected instrument**: Record pending traite → reject it → retain rejection history → return amount to uncovered balance and reminder flow → collect replacement transfer.
- **AS-004 Unrequested/mismatched advance**: Accept a quote with no request or a different requested amount → record multiple actual advances → retain requested-versus-received distinction → reconcile final invoice.
- **AS-005 Accepted amendment increase**: Accept base → collect advance → offer and accept increased scope → update contract total without changing receipt history → complete and invoice revised total.
- **AS-006 Accepted amendment decrease/overpayment**: Accept decrease below collected advances → flag overpayment → prevent silent allocation → complete linked correction/refund workflow.
- **AS-007 Expired acceptance**: Offer expires → owner records unchanged-term reconfirmation → accept exact revision → preserve expiry and reconfirmation evidence.
- **AS-008 Changed expired offer**: Offer expires and price changes → prevent acceptance of old revision → issue and accept a new revision.
- **AS-009 Cancellation before final invoice**: Accepted work with collected and pending amounts → show cancellation summary → resolve pending instruments → issue mandatory correction evidence → complete partial/full refund → reconcile balances, cash and reminders.
- **AS-010 Administrative payment correction**: Duplicate collected entry → reverse administratively → enter correct payment → never show a customer refund → reconcile cash and chronology.
- **AS-011 Earlier invoice**: Accepted finalized scope → pass fiscal eligibility gate → issue final invoice before completion → later record delivery/installation independently.
- **AS-012 Transport before installation**: Generate required transport document → preserve delivery event → keep installation open → later record installation completion.
- **AS-013 Historical migration**: Convert stored dimensions from metres to millimetres → preserve every historical line/document total → reproduce original quote and invoice amounts.
- **AS-014 Mobile daily work**: On a common smartphone viewport, create customer and quote, record acceptance/payment and resolve a Home action without horizontal-table dependency or lost form state.
- **AS-015 Tenant and authority isolation**: A user cannot view or mutate another company’s data, and a user without authority cannot perform a sensitive financial/fiscal action.

## Requirements

### Functional Requirements

#### Company and Customer

- **FR-001**: The product MUST support company onboarding and a fiscal-readiness state that remains distinct from basic account readiness.
- **FR-002**: The product MUST support Particulier and Entreprise customers and exclude public procurement workflows at launch.
- **FR-003**: Customer type and display/legal name MUST be sufficient to create a customer; fiscal fields MUST be required only before the applicable fiscal issue.
- **FR-004**: Entreprise-specific fields MUST appear conditionally and include legal identity, tax identifier and billing address as required by verified compliance rules.
- **FR-005**: The product MUST warn on likely customer duplicates using normalized contact/fiscal identifiers and MUST require explicit override rather than auto-merging.
- **FR-006**: A customer referenced by commercial or financial history MUST be archivable but not deletable; only a never-used mistaken record may be deleted.
- **FR-007**: Customer workspace MUST provide reusable identity, chronological history, state-qualified balances and a New quote action with the customer preselected.
- **FR-008**: Drafting a quote MUST remain possible when customer fiscal readiness is incomplete; applicable issuance MUST be blocked with a concise missing-data checklist.

#### Quote, Chantier and Calculation

- **FR-009**: The quote MUST remain the central commercial object and MAY contain optional project label, installation address, site contact and internal site notes.
- **FR-010**: Relevant customer address/contact values MUST default once into a new quote and then remain independently editable without changing the customer record.
- **FR-011**: Offered and accepted chantier information MUST be snapshotted and carried into relevant fulfilment, transport and invoice history.
- **FR-012**: Internal commercial and site notes MUST never appear in customer-facing output or communication templates.
- **FR-013**: New physical dimensions MUST be entered and displayed in millimetres.
- **FR-014**: The product MUST support m², linear-metre and piece pricing and MUST retain physical dimensions independently of the billing unit.
- **FR-015**: m² pricing MUST require the dimensions needed for area, linear pricing MUST require applicable length, and piece pricing MUST NOT require dimensions for its calculation.
- **FR-016**: The product MUST NOT apply hidden minimum billable area, automatic commercial dimension rounding or concealed price uplift.
- **FR-017**: Quote lines MUST clearly show physical dimensions, quantity, billing unit, unit price, formula and line total.
- **FR-018**: Quote totals MUST use one verified calculation and TND rounding contract across preview, persistence, acceptance, invoice and correction.
- **FR-019**: A quote MUST support fixed discount, accessory transport, accessory installation, one document VAT rate and optional advance request.
- **FR-020**: VAT MUST default from company settings and MUST NOT be hardcoded; unsupported mixed-rate transactions MUST be blocked before issuance.
- **FR-021**: An advance request ~~MUST be disabled by default and~~ MUST default to 50 % of total TTC on a new initial quote (D17.1), can be changed or removed per quote, and must support either fixed TND or percentage of total TTC. It is a recommended payment target and never blocks production (D17.2).
- **FR-022**: Percentage requests MUST recalculate with draft TTC; fixed requests MUST remain unchanged subject to validation; accepted terms MUST be preserved.
- **FR-023**: A request MUST have no cash, balance or KPI effect until a payment is recorded.
- **FR-024**: Quotes MUST store and display a structured validity date.
- **FR-025**: Quote editing MUST protect unsaved mobile work and preserve valid input/context after validation errors or inline customer creation.

#### Offer, Revision and Acceptance

- **FR-026**: Only a draft MAY be edited in place; confirming communication MUST freeze an identifiable offered revision.
- **FR-027**: Opening WhatsApp/email MUST NOT prove communication; the authenticated user MUST explicitly confirm method and business date.
- **FR-028**: Any changed customer-facing commercial term MUST create a new offered revision; prior offered, rejected and superseded revisions MUST remain reproducible.
- **FR-029**: Acceptance MUST identify one exact offered revision and record acceptance date, method and accepting person.
- **FR-030**: Acceptance date MUST default to today while permitting historical dates; accepting person SHOULD prefill from the customer/relevant contact.
- **FR-031**: Authenticated recording user and immutable system timestamp MUST be captured automatically and remain distinct from the business acceptance date.
- **FR-032**: Notes and documentary evidence MAY accompany acceptance; owner-recorded acceptance MUST NOT be presented as a verified customer signature.
- **FR-033**: Expired offers MUST require explicit unchanged-term reconfirmation date/method; changed terms MUST require a new revision.
- **FR-034**: Launch MUST NOT depend on a customer portal, electronic-signature service or verified message-read mechanism.

#### Advances and Payments

- **FR-035**: One or more advances MUST be recordable against accepted work before final invoicing, whether or not an advance was requested and regardless of requested-versus-received difference.
- **FR-036**: Supported methods MUST include cash, cheque, bank transfer, traite, card and an explicit other method where compliance permits.
- **FR-037**: Cash, confirmed transfer and successful card payments MUST count as collected immediately; cheque and traite MUST begin pending.
- **FR-038**: Pending instruments MUST require explicit collection confirmation or rejection; rejected history MUST remain visible.
- **FR-039**: The product MUST distinguish collected, pending, rejected and uncovered amounts across quote workspace, invoice, customer, Home and reminders.
- **FR-040**: Only collected amounts MUST reduce paid balance and cash KPIs; pending instruments MUST remain part of outstanding balance while separately covering a reminder obligation.
- **FR-041**: Only collected advances MUST be automatically applied to the final invoice, and each MUST be applied exactly once.
- **FR-042**: Payment history MUST retain business date, collection date where applicable, method, reference, status, authenticated user and recording timestamp.
- **FR-043**: Ordinary payment reminders MUST exclude amounts covered by a pending instrument until its expected collection action becomes due.

#### Amendments, Fulfilment and Final Invoice

- **FR-044**: Amendment creation MUST present an editable copy of the complete current agreed scope and automatically derive additions, removals, changed values, net TTC delta and resulting total.
- **FR-045**: Only accepted amendment deltas MUST affect the current contract; draft, offered, rejected and withdrawn amendments MUST have no financial effect.
- **FR-046**: The current contract MUST equal the accepted base plus accepted amendment deltas in sequence, preserving every historical agreement.
- **FR-047**: Only one offered unresolved amendment MAY be active at a time; final invoicing MUST remain blocked until every offered amendment is accepted, rejected or explicitly withdrawn.
- **FR-048**: Commercial, fulfilment, invoicing and payment states MUST remain independent.
- **FR-049**: Launch MUST support one job-level completion event: collected by customer, delivered or installation completed, with business date, authenticated user and recording timestamp.
- **FR-050**: Notes, photos and customer acknowledgement MAY accompany completion without being mandatory.
- **FR-051**: Required transport documents/events MUST remain independent from final installation completion.
- **FR-052**: One final commercial invoice MUST derive from the accepted base plus all accepted amendments, alongside mandatory advance/correction documents.
- **FR-053**: Earlier final invoicing MUST require deliberate user action and verified fiscal eligibility while leaving fulfilment open.
- **FR-054**: Post-invoice value changes MUST use linked correction/additional documents rather than modifying the invoice basis or adding a pre-invoice amendment.
- **FR-055**: Launch MUST NOT support partial fulfilment, progress invoices, milestone billing, production tracking or a Project/Job module.

#### Cancellation, Corrections and Refunds

- **FR-056**: Accepted agreements, issued documents, collected payments and completed refunds MUST be immutable.
- **FR-057**: Administrative payment correction MUST be represented as a linked reversal/replacement and MUST NOT appear as an outbound customer refund.
- **FR-058**: Voiding an erroneous pending instrument MUST remain distinct from rejecting a real instrument.
- **FR-059**: An unissued invoice draft MAY be edited, abandoned or regenerated freely.
- **FR-060**: Cancellation MUST present current contract, collected, pending, refundable, proposed retained and unresolved amounts before explicit confirmation.
- **FR-061**: Full and partial refunds MUST be job-specific, linked to the originating receipt and applicable correction document, and record method/date/reference/status.
- **FR-062**: Pending refunds MUST remain liabilities; only completed refunds MUST affect cash and customer balance.
- **FR-063**: Retained cancellation amounts MUST be explicit, justified, customer-visible and supported by verified fiscal treatment.
- **FR-064**: Overpayments MUST remain unresolved obligations until refunded or otherwise resolved by an approved rule; they MUST NOT become revenue automatically.
- **FR-065**: Launch MUST NOT provide a reusable customer-credit wallet or cross-job/customer transfers.
- **FR-066**: Financially significant irreversible actions MUST show their consequences and require explicit confirmation.

#### Home, Actions, Reminders and Navigation

- **FR-067**: Home MUST prioritize current actions using urgency, due/expected date, financial impact and downstream blockage: overdue financial obligations, pending refund liabilities and workflow blockers are Urgent; items due within the next seven days are Upcoming; remaining actionable work is Routine. Within a group, blockers precede higher financial impact and earlier due dates.
- **FR-068**: One underlying obligation MUST produce at most one current action notification.
- **FR-069**: Home MUST show exactly four launch KPIs: Net cash for a selected period, current Outstanding invoiced, current Accepted not invoiced and current Pending collection.
- **FR-070**: Period cash MUST be clearly distinguished from point-in-time balances; accepted contract value MUST NOT be labeled as revenue, invoice sales or cash.
- **FR-071**: Every KPI MUST open the exact filtered contributing records and a breakdown that reconciles to the displayed total.
- **FR-072**: Net cash MUST equal collected incoming payments less completed refunds for the period; administrative reversals MUST correct the source rather than appear as refunds.
- **FR-073**: Actions MUST include overdue uncovered invoices, due pending instruments, pending refunds/overpayments, offered quotes needing response, unresolved amendments, fulfilment/invoice blockers and fiscal-readiness blockers.
- **FR-074**: Users MAY reschedule contact work but MUST NOT dismiss an unresolved financial obligation as completed.
- **FR-075**: ~~AI-assisted WhatsApp drafting MUST remain available;~~ *(superseded by D16.1: deterministic French templates, friendly / firm / final)* automatic sending MUST be excluded and contact MUST be recorded explicitly.
- **FR-076**: New and up-to-date workshops MUST see useful empty states and next valid actions.
- **FR-077**: Desktop navigation MUST provide Home, Customers, Quotes, Invoices, Actions and Settings.
- **FR-078**: Mobile navigation MUST provide Home, Customers, Quotes, Invoices and More, with Actions accessible from Home/secondary navigation.
- **FR-079**: Advances, payments, amendments, fulfilment, corrections and refunds MUST remain contextual actions rather than top-level modules.

#### Authorization, Integrity and Compliance

- **FR-080**: All data access and mutations MUST be restricted to the authenticated user’s company and validated at the authoritative transaction boundary.
- **FR-081**: Launch MUST use exactly three predefined roles. Owner has full authority including membership/role and ownership administration. Admin has full operational, commercial, financial and fiscal authority but cannot transfer ownership or administer membership/roles. Sales may manage customers, quotes/revisions, communication, acceptance records, amendment proposals and follow-ups with read-only financial context, but MUST NOT mutate payments/instruments, issue/correct fiscal documents, record fulfilment/transport completion, cancel accepted work, refund, change fiscal settings or manage membership/roles.
- **FR-082**: Protected transitions MUST enforce identical company, role and business preconditions in the user interface and authoritative transaction operation. A failed or concurrent protected transition MUST leave prior authoritative state unchanged and MUST NOT create duplicate allocations or events.
- **FR-083**: Offered, accepted and issued documents MUST preserve company, customer, chantier, line, calculation and tax snapshots applicable at the event.
- **FR-084**: Every acceptance, amendment resolution, payment state change, issue, correction, cancellation, refund, transport and completion event MUST record actor and timestamp.
- **FR-085**: Fiscal issuance MUST be prevented when verified mandatory issuer, customer, transaction or tax information is missing.
- **FR-086**: The product MUST preserve legally required numbering, evidence, correction links and historical reproduction according to the completed compliance workstream.
- **FR-087**: Historical metre-to-millimetre migration MUST preserve stored line/document financial totals exactly, retain a source/migration trace for lossy physical conversions, prove reconciliation in a dry run before commitment and provide a recoverable rollback when validation fails.

### Screen and Navigation Requirements

- **Home**: Four reconciled KPIs, prioritized action groups, useful empty state and quick creation actions.
- **Customers**: Searchable active list, compact reusable create form, duplicate warning and archive behavior.
- **Customer workspace**: Identity/contact actions, state-qualified history and balances, preselected New quote.
- **Quote editor**: One mobile-first scrollable editor with collapsible Customer/Chantier, Products, Price/Conditions and Notes/Review sections.
- **Quote review/workspace**: Exact customer preview, private history, revision/acceptance controls and consolidated accepted-work lifecycle.
- **Quotes list**: State-accurate filters and metrics; draft/rejected values excluded from accepted-work totals.
- **Invoices**: Issued/draft distinction, current balances, corrections and contextual payment actions.
- **Actions**: Complete filterable view of the same deduplicated actions summarized on Home.
- **Settings**: Company/fiscal readiness and simple supported defaults; no generic tax engine.

### State Model

- **Quote revision**: Draft → Offered → Accepted, Rejected or Superseded; Archived is a visibility state with guarded restoration.
- **Amendment**: Draft → Offered → Accepted, Rejected or Withdrawn; only Accepted changes contract.
- **Payment/instrument**: Pending → Collected or Rejected; erroneous records may be administratively Voided/Reversed with links.
- **Fulfilment**: Not completed → Collected by customer, Delivered or Installation completed; transport evidence is independent.
- **Invoice**: Draft → Issued → Open, Partially paid or Paid; overdue is derived; correction documents link without rewriting issuance.
- **Refund**: Planned/Pending → Completed or Failed/Voided; only Completed changes cash.
- **Cancellation**: Proposed summary → Confirmed only after unresolved obligations are explicitly addressed or retained as visible blockers.

### Key Entities

- **Company fiscal profile**: Legal/fiscal identity, supported VAT defaults, document settings and readiness state.
- **User membership/role**: Company membership, launch role and authority over sensitive actions.
- **Customer**: Particulier/Entreprise identity, contact, fiscal readiness, archive state and history.
- **Quote and revision**: Central commercial workspace, customer/chantier snapshots, lines, terms, validity and lifecycle.
- **Quote line**: Physical dimensions, quantity, billing unit, unit price and preserved calculated amounts.
- **Acceptance**: Exact revision, business date, method, accepting person, actor, timestamp and optional evidence.
- **Amendment**: Proposed delta, resulting scope/total and independent offer/acceptance lifecycle.
- **Payment**: Amount, method, business/collection dates, state, source accepted work/invoice and correction links.
- **Invoice/fiscal document**: Immutable issued snapshot, balances, numbering and source commercial agreement.
- **Transport/fulfilment event**: Independent business event and supporting evidence.
- **Correction/refund**: Linked administrative/fiscal correction and actual outbound payment where applicable.
- **Action/contact event**: Derived obligation reference, priority inputs, next contact and explicit communication history.

## Explicitly Excluded from Commercial Launch

- Public-sector procurement.
- Other fiscal regimes or generic tax engine.
- Mixed VAT rates within one document.
- Stand-alone installation, repair or maintenance services.
- Inventory, purchasing, supplier management and material catalogue.
- Product configurator, cutting optimization and production planning.
- Separate Project, Chantier, Job, Sales Order or Measurement Visit modules.
- Partial fulfilment, milestone/progress billing and multiple commercial invoices per accepted job.
- Customer credit wallet or cross-job/customer transfers.
- Customer portal, mandatory electronic signature and automatic customer messaging.
- Advanced analytics, configurable workflow engine or credit scoring.

## Dependencies and Launch Gates

- Complete and approve the Tunisian compliance workstream for invoice/advance/correction documents, VAT event and rounding, fiscal stamp, withholding, electronic invoicing, transport evidence, numbering and retention.
- Verify effective tenant isolation and guarded financial/fiscal mutations in the deployed database.
- Define historical migration reconciliation and rollback acceptance before transforming dimensions or document snapshots.
- Validate primary journeys with representative Tunisian workshops on smartphones.

## Success Criteria

### Measurable Outcomes

- **SC-001**: At least 90% of pilot owners create a new customer and complete a valid first draft quote on a smartphone in under 5 minutes without assistance.
- **SC-002**: At least 90% of pilot owners create and review a delta amendment in under 3 minutes without manually calculating the delta.
- **SC-003**: 100% of offered, accepted and issued documents in launch testing reproduce the identity, scope and financial totals preserved at their event.
- **SC-004**: 100% of final-invoice scenarios apply each collected advance exactly once and exclude pending/rejected instruments from paid totals.
- **SC-005**: Every Home KPI in the launch test dataset reconciles exactly to its filtered contributing records under the verified TND rounding contract.
- **SC-006**: No underlying obligation in the launch test dataset produces more than one current action notification.
- **SC-007**: 100% of administrative payment corrections and actual refunds remain distinguishable in chronology, balances and cash reporting.
- **SC-008**: All P0 end-to-end acceptance scenarios pass for normal, amendment, pending/rejected instrument, cancellation/refund, earlier-invoice and historical-migration paths.
- **SC-009**: All sensitive actions reject cross-company access and unauthorized roles in launch authorization testing.
- **SC-010**: A user can complete every primary launch journey at a 360-pixel-wide smartphone viewport without relying on a horizontally scrolling financial table.
- **SC-011**: No fiscal document can be issued while a verified mandatory compliance datum or unresolved offered amendment blocks issuance.
- **SC-012**: A new workshop’s Home always presents at least one valid next step until its first customer-to-payment journey begins.

## Assumptions

- Target workshops are small businesses with owner-led operations and occasional staff users.
- TND is the launch currency and monetary precision/rounding follows verified Tunisian rules.
- Internet connectivity may be intermittent enough to require clear retry/error preservation, but offline-first operation is outside launch scope.
- Existing authentication methods remain unless a separate security review identifies a launch blocker.
- ~~AI message drafting is optional assistance; core follow-up remains usable without it.~~ *(D16.1: AI drafting removed; a future AI option would be a plan entitlement, D15.2)*
- A qualified Tunisian accountant or tax adviser validates compliance conclusions before commercial launch.
