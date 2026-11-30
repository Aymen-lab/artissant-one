# Devis-to-Payment functional review

Baseline: repository commit `5a4b83d`, reviewed as an interconnected owner journey. This is discovery documentation only; it does not authorize implementation. Regulatory conclusions are separated into [the compliance workstream](compliance-workstream.md).

## End-to-end owner journey

| Owner stage | Current product | Commercially ready target |
|---|---|---|
| Enter and configure the business | Login, a short company onboarding flow and settings exist. Fiscal setup is incomplete. | Let the owner start simply, but show a clear fiscal-readiness gate before the first fiscal issue. |
| Capture a prospect or customer | Customer modal captures name, contacts, address, manual status, risk and notes. | Create a reusable Particulier or Entreprise quickly, warn about likely duplicates and request fiscal data only when needed. |
| Record the job context | A quote has a customer and free-text project name. Customer address is the only location. | Approved: the quote owns optional project label, installation address, site contact and private site notes. No Project/Chantier module. |
| Measure and price | Quote lines capture room category, product type, description, dimensions, quantity, unit and unit price. | Make measurement and pricing fast and error-resistant on a phone; define the workshop measurement convention and validation rules. |
| Prepare the commercial offer | Discount, transport, installation, VAT, notes and conditions form the total. | Show only launch-relevant controls, default from company settings, separate internal notes from customer text and optionally request an advance. |
| Send and negotiate | Print and WhatsApp handoff exist; a handoff may mark a draft as sent. | Preserve exactly what was offered, track the communication action honestly and create a visible revision when terms change. |
| Accept and take advances | Accepted is a manual status. Payments currently require an invoice. | Preserve accepted terms and evidence, then record collected or pending advances against that accepted work. |
| Amend accepted work | A linked amendment quote can be created, but its commercial effect is undefined. | Add or remove scope without rewriting the accepted original; show the net effect on price, advances and final invoicing. |
| Fabricate, transport and install | No fulfilment event; transport and installation are only charges. | Use the smallest completion/delivery evidence needed for operation and compliance, without production or service modules. |
| Invoice and collect | An accepted quote can be converted in the UI, but database rules do not consistently enforce acceptance. Invoice payments and balances exist. | Issue from authoritative accepted scope, apply collected advances once, track pending instruments separately and reconcile final balance. |
| Correct, refund and follow up | Limited archive/cancel actions, editable/deletable payments and a separate follow-up queue. | Preserve history, distinguish correction from reversal/refund and give the owner one actionable view of uncovered and pending amounts. |
| Review customer and business history | Customer detail and dashboard aggregate documents and money, but some meanings include unsuitable states. | Make every KPI reconcilable to documents and distinguish quoted pipeline, accepted work, invoiced sales, collected cash, pending instruments and uncovered balance. |

## Existing screen and action inventory

| Screen | Current purpose and useful behavior | Main finding / later review focus |
|---|---|---|
| Login and onboarding | Authenticate and create the owner/company context. | Recovery, fiscal readiness, tenant creation and first-use guidance require verification. |
| Dashboard | KPIs, action cockpit and quick actions. | Current aggregates do not yet reflect approved collected/pending/uncovered meanings and need state-qualified definitions. |
| Customers list | Search, create, edit, call/WhatsApp and delete. | The form is heavier than lead capture; deletion copy contradicts database restrictions; no duplicate/archive flow. |
| Customer detail | Commercial KPIs plus quote, invoice and recent-payment history. | “New quote” loses the selected customer; totals need state-aware definitions; editing is absent here. |
| Quotes list | Search, status filter, sort and summary. | Summary mixes draft, rejected and accepted value; validity/action-due information is absent. |
| New/edit quote | Customer, project, line pricing, totals and conditions. | Hard-coded 19% VAT and default 50% advance wording conflict with approvals; validation and mobile data entry need redesign. |
| Quote detail/document | Status actions, print, WhatsApp, duplicate, amendment, archive and invoice conversion. | Sent offers can change silently; acceptance/conversion gates disagree; current master data rewrites historical printouts; internal notes print to customers. |
| Invoices list | Search/filter invoice portfolio and balances. | Definitions must include advances, pending instruments, cancellation and fiscal document states. |
| Invoice detail/document | View/print, record payments, cancel under limited conditions. | It derives content from mutable related data and lacks the approved advance-allocation/correction workflow. |
| Payment dialog/history | Add, edit and delete invoice payments. | Currently invoice-only and effectively treats all methods as collected; destructive correction conflicts with auditability. |
| Follow-ups | Quote/invoice actions, AI-assisted text, WhatsApp and history. | Quote eligibility and statuses disagree; opening WhatsApp does not prove contact; pending instruments need a different action path. |
| Settings | Company details and account/company configuration. | Must become a simple fiscal profile and document-default source, with permissions and historical preservation. |

## Customer registration review

### What works

- A customer can be created without leaving the customer list, searched by name or phone, edited and contacted by phone/WhatsApp.
- The customer detail page already acts as a useful commercial workspace by collecting related quotes, invoices, payments and headline amounts.
- Customer references are company-scoped and the database prevents deletion when commercial documents still reference the customer.

### Gaps and inconsistencies

| Priority | Finding | Business consequence | Recommendation |
|---|---|---|---|
| P0 | The UI offers irreversible deletion and says related documents will remain, while database foreign keys restrict deletion. | The owner receives a failed or misleading action and may misunderstand record retention. | Delete only a never-used mistaken record; archive/deactivate any customer with history. Preserve issued documents. |
| P1 | Current creation asks for manual lead/active/inactive status and low/medium/high risk. Neither drives a coherent workflow. | Extra decisions slow phone entry and create unreliable data. | Remove both from quick registration. Derive lifecycle from activity; defer credit-risk scoring until it supports a real action. |
| P1 | No customer-type or conditional fiscal fields exist. | Particulier and Entreprise cannot be handled consistently at issuance. | Apply the approved lightweight type model and use a later fiscal-readiness gate. |
| P1 | No duplicate detection or merge/archive path exists. | Repeat customers fragment history and balances. | Warn on normalized phone/WhatsApp and, for businesses, tax identifier. Allow explicit override; do not auto-merge. |
| P1 | “New quote” from customer detail does not carry the customer into the form. | The owner searches for the same customer twice and can select the wrong one. | Preselect the customer and retain context through navigation. |
| P1 | Customer address doubles as billing and worksite address. | Repeat customers with different sites overwrite context or produce incorrect documents. | Keep customer identity/address reusable; apply the approved quote-owned chantier context. |
| P2 | Editing exists on the list but not the detail workspace. | An owner must navigate back for a common action. | Put edit/contact actions in the customer workspace; keep the list uncluttered. |

## Quote creation review

### Current functional model

- A quote chooses a customer and project name, then adds one or more line cards.
- Each line uses a room-like category, product type, description, unit (`m²`, linear metre or piece), dimensions, quantity and unit price.
- `m²` totals use width × height × quantity × unit price; linear totals use width × quantity × unit price; pieces use quantity × unit price.
- Totals apply a fixed discount, transport and installation, then one VAT percentage. The UI displays TND with three decimals.
- Notes labeled internal and general conditions are both rendered on the customer document.
- The form defaults to 19% VAT and the sentence “Acompte 50% à la commande,” even though approved behavior requires a company default and advance requests disabled by default.

### Launch blockers and important improvements

| Priority | Finding | Consequence | Recommended solution |
|---|---|---|---|
| P0 | “Notes internes” appear on the printed customer quote. | Private comments can be disclosed. | Separate internal notes, never printed, from customer-visible scope notes and terms. |
| P0 | A sent or rejected quote can be edited in place; the transactional update only blocks invoiced quotes. | The system can no longer prove what the customer saw or rejected. | Only drafts are freely mutable. A material change after sending creates a new visible revision; the offered version remains reproducible. |
| P0 | Acceptance is not consistently enforced before invoice conversion at the database boundary. | An unaccepted draft can become the financial source. | Use one authoritative state-transition contract across UI and data operations. |
| P0 | Documents re-read current customer/company data and quote lines. | Historical quotes and invoices can change when master data changes. | Snapshot identity, terms, lines and calculations at acceptance/issuance as applicable. |
| P1 | Hard-coded VAT and default 50% advance wording contradict approved decisions. | New quotes start commercially and fiscally wrong. | Default VAT from the company; leave advance request off until the owner enables fixed TND or percentage. |
| P1 | The customer selector shows only a name and has no inline create. | Duplicate names are ambiguous and a new prospect interrupts the quote task. | Show name plus phone/company identifier and allow the shared compact create flow. |
| P1 | No valid-until date is captured, despite default “valid 30 days” wording. | Expiry and follow-up cannot be determined reliably. | Store a validity date/default duration and print it; avoid status changes based only on text. |
| P1 | Dimensions and amount constraints are mostly client-side and incomplete. | Zero/invalid sizes, excessive discounts or unsupported taxes can enter through another path. | Validate the same business rules in UI and transactional operations. Decide the workshop measurement convention next. |
| P1 | No unsaved-change protection exists on a long mobile form. | A call, back gesture or navigation can lose quote work. | Warn before abandoning a dirty draft; autosave can remain post-launch unless field testing proves necessary. |
| P1 | “Category” mixes rooms while “product type” uses a fixed list. | The hierarchy may not match how workshops group openings and could create repetitive entry. | Treat grouping as an optional customer-facing location/section and keep product description flexible; validate with pilots before adding a catalogue. |
| P2 | No line reordering, templates or repeat-item shortcut beyond duplicate. | Larger quotes are slower, but launch is still possible. | Add reordering if document readability needs it; postpone catalogues/templates until observed repetition justifies them. |

## Proposed target workflow: customer to accepted quote

This target resolves the obvious defects and groups the launch experience into three working surfaces. It introduces no Project, Job, Sales Order, Service or Measurement module.

### 1. Customers screen and compact customer form

**Purpose:** Find an existing customer or capture enough information to start a quote without turning prospect entry into fiscal onboarding.

- Search by name, phone, WhatsApp and business tax identifier where present. Default the list to active records; archived customers remain searchable.
- Primary action: **New customer**. Secondary row actions: call, WhatsApp and open customer. Editing and archiving belong in the customer workspace instead of crowding every row.
- Use one compact form wherever customer creation is needed, including inline from the quote editor.
- Default type to Particulier. Require customer type and display/legal name. Keep phone, WhatsApp and ordinary address available and strongly encouraged, but do not confuse them with legally mandatory fiscal fields.
- Reveal Entreprise fields conditionally. Warn on likely duplicates using normalized phone/WhatsApp and business tax identifier. The owner may confirm a genuinely distinct customer; the system does not auto-merge records.
- Do not ask for manual lead/active/inactive status or risk during registration. Customer activity is derived from business history. Credit-risk functionality is excluded until it drives a defined launch action.
- A never-used mistaken record may be deleted after confirmation. A customer referenced by any commercial or financial history can only be archived, never deleted.
- After save, return to the initiating task: select the customer in the open quote or open the new customer workspace.

### 2. Customer workspace

**Purpose:** Give the owner one reusable commercial history and the shortest path to repeat business.

- Header actions: **New quote**, Edit customer, Call/WhatsApp and Archive where permitted.
- **New quote** always opens the editor with the customer preselected; the owner must not search for the customer again.
- Show concise, state-qualified summaries rather than one ambiguous lifetime total: active quote pipeline, accepted work, invoiced total, collected amount, pending instruments and uncovered balance. Their final definitions will follow the payment/dashboard review.
- Present chronological quotes, invoices, payments and follow-up events. Archived or cancelled records remain discoverable with their state; they are not silently removed from history.
- Show fiscal-readiness information only when relevant to the next action. Missing fiscal data does not block customer creation or draft quoting, but it blocks the applicable fiscal issuance with a short corrective checklist.

### 3. Quote editor

**Purpose:** Create a reliable customer offer on a smartphone with minimal navigation.

Use one scrollable editor with collapsible sections rather than a multi-page wizard. Keep a sticky mobile footer with **Save draft** and **Review quote**.

1. **Customer and chantier**
   - Select or create the customer. When entered from a customer workspace, keep that customer selected.
   - The quote owns optional project label, installation address, site contact and internal site notes.
   - Default relevant address/contact values from the customer only when the quote is first created. Later quote edits do not silently resync them, and changing them does not change the customer record.
   - Keep chantier fields optional unless the specific supported transaction or an applicable transport/fulfilment rule requires one before the relevant action.
2. **Products/openings**
   - Use large collapsible line cards with a short summary when collapsed: location/label, product description, dimensions, quantity and line total.
   - Make the customer-facing location/section optional and free-form rather than forcing a fixed room taxonomy. Keep product description flexible; fixed launch product choices may be shortcuts but never prevent an accurate description.
   - Provide duplicate and remove actions. Require confirmation only when removing a populated line. Preserve entered data when cards collapse.
   - Enter and display physical dimensions in millimetres. Convert exactly to m² or linear metres for the selected billing unit, while also supporting piece pricing.
   - Keep dimensions independent of pricing: retain them for piece-priced products, require only the dimensions needed by m² or linear-metre calculation, and never apply a hidden billable minimum or commercial rounding.
   - Display the physical dimensions, quantity, billing unit, unit price, formula and recalculated line total immediately.
3. **Price and commercial conditions**
   - Show subtotal, fixed discount, optional accessory transport, optional accessory installation, the approved document-level VAT rate and total TTC.
   - Default VAT from company settings; never hardcode 19%. Validate that discount and charges cannot produce an invalid total.
   - Keep the optional advance request under payment conditions, disabled by default, with the approved fixed-TND or percentage behavior.
   - Store a structured validity date, defaulted from a simple company duration, and print the actual date rather than relying on prose.
4. **Notes and review**
   - Separate customer-visible scope notes and payment/general conditions from internal commercial notes and internal site notes.
   - No internal field is rendered by any customer-facing document or communication template.
   - **Review quote** opens the exact customer preview, not a second editable form. It highlights missing data required for the intended next action.

Mobile rules across the editor:

- Use appropriate numeric keypads, generous touch targets, compact summaries and a sticky primary action.
- Keep advanced/optional sections collapsed until needed. Do not put fiscal configuration or status selection in the pricing flow.
- Warn before abandoning unsaved changes. Draft autosave is a later optimization unless pilot testing shows that interruption loss remains common.
- Preserve scroll position and open-card context after inline customer creation or validation errors.
- Show validation beside the affected field and a short summary near the primary action; do not erase valid input after an error.

### 4. Quote review/detail and actions

**Purpose:** Make the quote the authoritative commercial workspace after drafting.

- The top of the screen shows customer, chantier label/address when present, current revision, status, validity date and total TTC.
- Customer preview is visually separate from the private activity/history panel. Private notes never enter preview, print or WhatsApp content.
- Show only actions valid for the current lifecycle state:

| State | Permitted primary actions | Rules |
|---|---|---|
| Draft | Edit, Review, Communicate offer, Duplicate, Archive | Freely editable. No cash, accepted-work or invoice effect. |
| Offered | Record acceptance, Record rejection, Create revised offer, Remind, Duplicate | Offered revision is immutable and reproducible. Opening WhatsApp alone does not prove delivery; the owner confirms the communication event and method. |
| Accepted | Record advance, Create amendment, Record transport/fulfilment event, Create final invoice when eligible | Accepted commercial and chantier data are immutable. The quote remains the lifecycle workspace; no direct edit or ordinary rejection. |
| Rejected | Create revised offer, Duplicate, Archive | Rejected revision stays visible and cannot be edited in place. |
| Superseded | View history, Duplicate | Read-only; points to the replacement revision. |
| Archived | View and restore where allowed | Archive affects active lists, never historical integrity. Accepted or financially referenced work cannot be casually archived. |

Expiry is derived from the validity date and does not overwrite the commercial state. An expired offered quote may be accepted only after the owner explicitly records that its unchanged terms were reconfirmed, including the reconfirmation date and method. Any customer-facing change requires a new offered revision.

### Lifecycle and revision rules resolved in this review

- Only a draft is edited in place. Communicating an offer freezes an identifiable revision containing customer identity, chantier context, lines, totals, VAT, advance request, validity and customer-visible terms.
- A material negotiation change creates a new draft revision linked to the offered revision. Once the replacement is communicated, the prior offered revision becomes superseded. Historical PDFs/content remain reproducible.
- Acceptance applies to one exact offered revision. It freezes the accepted commercial and chantier data used by advances, amendments, fulfilment and invoicing.
- Recording acceptance requires the business acceptance date, method and accepting person. Date defaults to today and the person defaults from the customer/relevant contact, but historical acceptance may be recorded. Authenticated user and system recording timestamp are captured automatically.
- Notes and documentary evidence are optional. The record is labeled as owner-recorded acceptance, never as a verified customer signature. No portal or electronic-signature dependency exists at launch.
- Customer or company master-data changes never rewrite offered, accepted or fiscally issued history.
- Quote communication, customer response, acceptance/rejection, revision, archive and later financial events are timestamped history events with the acting user.
- Quote-to-invoice and all other protected transitions enforce the same preconditions in the interface and transactional database operation; UI-only restrictions are insufficient.
- Current quote-list totals are replaced with explicitly labeled, state-qualified metrics. Draft and rejected amounts never appear as accepted work or revenue.

### Measurement and calculation rules resolved in this review

- New width, height and length entry uses millimetres with an integer-oriented mobile numeric keypad and an always-visible `mm` suffix.
- Physical measurements remain stored on the line independently of commercial pricing. A line priced per piece may still show fabrication dimensions.
- Square-metre pricing uses the required physical width and height; linear-metre pricing uses the required applicable length; piece pricing uses quantity and does not require dimensions for its price calculation.
- Supported commercial units are m², linear metre and piece. The customer quote displays physical dimensions separately from quantity, billing unit, unit price and line total.
- No minimum billable area, automatic commercial dimension rounding or hidden price adjustment is applied. The owner expresses a higher commercial charge transparently through the billing unit or unit price.
- A single calculation/rounding contract must be shared by draft preview, persisted quote, accepted revision, advance allocation, invoice and correction. Exact TND fiscal rounding remains a compliance verification item rather than an assumed rule.
- Historical metre-to-millimetre migration must preserve the stored commercial results. Existing line totals, tax bases, taxes and document totals are not recomputed from converted dimensions. Non-integral historical millimetre conversions retain their exact source/migration trace instead of being silently rounded.

### Accepted-work workspace and downstream lifecycle

The accepted quote becomes a consolidated commercial workspace, not a new Project or Job record.

**Workspace summary**

- Original accepted revision and its accepted date/contact.
- Accepted amendments in chronological order and current contract total.
- Collected advances, pending instruments and amount remaining.
- Independent fulfilment and invoicing states.
- Required transport documents and relevant events.
- Final invoice and later correction/refund links when they exist.

Do not reduce these dimensions to one overall status. A job can be fully paid but not completed, completed but not invoiced, invoiced with a pending cheque, or transported before installation completion.

**Amendment experience**

1. Start **Create amendment** from the accepted-work workspace.
2. Present an editable working copy of the current agreed scope: accepted base plus every accepted amendment.
3. Let the owner add, remove or change the relevant scope, dimensions, quantities, prices, accessories, chantier data or customer-visible terms using the familiar quote editor.
4. Automatically compare the working copy to the current agreement and generate a review showing each change, the net TTC delta and resulting contract total. The owner does not manually construct negative accounting lines.
5. Save as draft, communicate and record acceptance/rejection using the approved offer lifecycle. The source agreements remain immutable.
6. Apply the delta to the authoritative contract only on acceptance. A rejected or withdrawn amendment remains visible but has no financial effect.

Only one unresolved offered amendment should normally be active at a time to avoid competing proposed versions. If one exists, the interface directs the owner to resolve or withdraw it before offering another. Final invoicing is blocked until all offered amendments are accepted, rejected or explicitly withdrawn.

**Fulfilment and transport**

- Record one job-level completion event: collected by customer, delivered, or installation completed, based on the agreed fulfilment mode.
- Default the date to today, allow historical recording and capture authenticated user/system timestamp automatically. Notes, photos and acknowledgement are optional.
- Transport documentation and its event/date are tracked independently when required. A delivery/transport document does not automatically mark optional installation as complete.
- No partial completion quantities, milestone schedule or production workflow exists at launch.

**Final invoicing and advances**

- The final commercial invoice uses the accepted base plus all accepted amendments. Draft, offered, rejected and withdrawn amendments are excluded.
- One final commercial invoice is supported, alongside legally required advance and correction documents.
- Collected advances are automatically applied exactly once. Pending instruments remain visible commitments and do not reduce the paid balance.
- Invoicing normally follows job-level completion. Earlier invoicing requires an explicit user action and must pass the fiscal eligibility rules established by the compliance workstream; fulfilment remains independently open.
- If an accepted decrease makes collected advances exceed the contract total, show an unresolved overpayment. Do not silently reduce, delete, reclassify or refund a receipt.
- After final invoice issuance, value corrections use linked fiscal correction/additional documents and refunds rather than changing the accepted or invoiced history.

**Cancellation, correction and refund history**

- The accepted-work workspace contains one chronological history of commercial agreements, payment entries, administrative corrections, fiscal correction documents, refunds, transport, fulfilment and invoice events.
- Keep administrative payment correction visually and financially distinct from an actual customer refund. Correcting a duplicated or mistyped receipt reverses the erroneous record; it does not create an outbound cash event.
- Allow unissued invoice drafts to be edited, abandoned or regenerated without invoking fiscal correction flows.
- Once issued, a fiscal document is immutable. Use the applicable linked correction, credit or additional document and preserve the original.
- Before cancelling accepted work, present a compact settlement summary: current contract, collected payments, pending instruments, refundable amount, any proposed retained amount and unresolved actions. Financially significant confirmation states the effect before the owner proceeds.
- A job-specific refund links to the originating receipt and applicable correction document. Full and partial refunds record method, date, reference and optional evidence. Pending refunds remain liabilities; only completed refunds change cash and customer balance.
- Overpayments remain explicit unresolved obligations until refunded. There is no customer-credit wallet or cross-job/customer allocation at launch.
- Every linked correction and refund feeds the same customer balance, cash KPI and reminder rules; no module maintains an independent competing total.

### Explicit launch exclusions for this workflow

- Separate Project/Chantier, Job, Sales Order and Measurement Visit modules.
- Product catalogue/configurator, technical cutting optimization and production planning.
- Automatic customer merging, credit scoring and complex workflow configuration.
- Customer portal, verified message delivery/read receipts and electronic signatures unless later approved as necessary acceptance evidence.
- Partial fulfilment, progress invoices, milestone billing and production tracking.

## Competitor and industry comparison

These are competitor product choices, not legal requirements:

- [Finco’s aluminium-joinery workflow](https://finco.tn/facturation/menuiserie-aluminium) presents a connected quote, order, partial-delivery, invoice and credit-note history. Its breadth supports traceability but does not mean Artissant-One needs every intermediate document at launch.
- [Jobber quote approvals](https://help.getjobber.com/en/articles/quote-approvals/) distinguish awaiting response, requested changes and approval, retain a signature when required, and convert approved quotes into jobs. Its communication evidence and visible states are useful; a separate Job module would add unnecessary launch scope here.
- [Odoo quotations](https://www.odoo.com/documentation/18.0/applications/sales/sales/sales_quotations/create_quotations.html) can default invoice/delivery addresses from the customer, preserve a separate delivery context, request signature/payment and turn confirmation into a sales order. Artissant-One should borrow the separation of customer and delivery/worksite data, not Odoo’s configuration surface.
- [Joist estimates](https://www.joist.com/features/estimates/) emphasize onsite mobile quoting, recorded approval, deposit requests and one-step conversion to invoice. The simplicity matches Artissant-One’s target better than a full ERP chain.
- Tunisian workshop tools such as [AluCalcul](https://alucalcul.com/) and [AluMetr](https://alumetr.com/solutions/tunis) emphasize measurement-to-quote continuity and millimetre-level fabrication dimensions. This makes the current metre entry convention a genuine workflow decision, not a cosmetic preference.

## Consolidated product recommendations

- Keep one short path: Customer → Draft quote → Offered revision → Accepted work → Advance/fulfilment → Final invoice → Settlement. Introduce another document only when it proves customer agreement, operational completion or a legal event.
- Do not add Project, Sales Order, Job, Service or Measurement modules for launch. The approved lightweight chantier context belongs directly to the quote.
- Make immutable history a product behavior: master-data edits and later negotiation cannot rewrite what was sent, accepted or issued.
- Replace manually maintained labels with useful states. Every state must change an available action, a reminder or a meaningful KPI.
- Design the primary path for a smartphone: progressive fields, large line cards, immediate calculations, no duplicate customer selection and no fiscal questionnaire during lead capture.

## Remaining decision roadmap

1. **Compliance gates:** resolve the separate regulatory workstream and mandatory audit/retention requirements before launch approval.
2. **External validation gates:** verify deployed tenant isolation, historical migration and representative workshop mobile usability.

## First significant decision

No material product decision remains open in this functional review. Fiscal conclusions, effective tenant isolation, historical migration and workshop pilot usability remain external validation gates.

## Approved Home, Actions and mobile navigation

### Navigation model

- Desktop: Home, Customers, Quotes, Invoices, Actions and Settings.
- Mobile bottom navigation: Home, Customers, Quotes, Invoices and More.
- Home provides the prioritized daily action summary and a link to the complete filtered Actions view.
- Advances, payments, amendments, transport, fulfilment, corrections and refunds are contextual actions in accepted-quote/invoice workspaces, not top-level modules.

### Home KPIs

| KPI | Time basis | Meaning | Drill-down |
|---|---|---|---|
| Net cash | Selected period | Collected incoming payments minus completed refunds; administrative corrections reverse erroneous entries rather than masquerading as refunds | Payments and refunds contributing to the period |
| Outstanding invoiced | Current balance | Issued invoice balances after correction documents and collected allocations; pending instruments remain unpaid but identified | Open invoices with collected, pending and uncovered portions |
| Accepted not invoiced | Current balance | Current contract value for accepted work without a final invoice, including accepted amendments | Accepted-quote workspaces awaiting final invoice |
| Pending collection | Current balance | Pending cheques and traites awaiting confirmation | Instruments grouped by expected date and urgency |

Accepted contract value is commercial backlog only. It is never labeled or included as recognized revenue, invoiced sales or cash received. Every KPI opens the filtered contributing records and exposes a reconcilable breakdown.

### Action model

- Derive actions from authoritative source states and events. Do not store a competing balance or lifecycle in the action/reminder layer.
- Rank using urgency, due/expected dates, financial exposure and downstream blockage; present Urgent, Upcoming and Routine groups.
- Include overdue uncovered invoices, pending instruments due for collection, pending refunds/overpayments, offered quotes requiring response, unresolved offered amendments, accepted work awaiting fulfilment, completed work awaiting invoicing and missing compliance data blocking an intended action.
- Deduplicate by underlying obligation. A single unpaid amount or pending instrument cannot appear as multiple current notifications merely because it is visible from several modules.
- Ordinary payment reminders exclude amounts covered by pending instruments. Rejection returns the amount to the uncovered reminder flow.
- Users may reschedule follow-up contact, but cannot dismiss an unresolved financial obligation as completed. Resolution is driven by the source transaction.
- Retain AI-assisted WhatsApp message drafting and user editing. Opening or drafting a message never sends it automatically and never records successful contact; contact is a separate explicit event.

### Mobile and empty-state behavior

- Show compact single-column cards with the customer, source document, material amount/state and next valid action visible.
- Use large touch targets and bottom-sheet filters; preserve scroll position and filters when returning from a record.
- Avoid wide tables as the primary mobile presentation; detailed breakdown remains accessible.
- New workshops see guided next actions: complete company basics, create a customer, create the first quote and resolve fiscal readiness before issuance.
- A workshop with no due work sees a clear up-to-date state and shortcuts to valid creation actions, not misleading zero-heavy analytics.
