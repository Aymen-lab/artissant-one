# Tunisian launch compliance workstream

This workstream isolates regulatory validation from the functional product review. It preserves the approved launch perimeter without forcing the owner to decide each fiscal field while the end-to-end experience is still being designed.

## Approved perimeter

- Workshops operate under the régime réel and are subject to VAT.
- Customers are Particulier or private Entreprise. Public procurement is excluded.
- Supported transactions are product sales, including fabrication, with optional accessory transport and installation. Stand-alone installation, repair and maintenance are excluded.
- One legally applicable VAT rate applies to a launch document. The company default is configurable and historical calculations are preserved. Mixed-rate transactions are excluded.
- Actual advances can be recorded before final invoicing. An optional fixed or percentage advance request can appear on the quote but has no cash or balance effect.
- Collected, pending and rejected payment states have distinct financial effects.

## Questions to verify before fiscal workflows are approved

| Topic | Required outcome | Product areas blocked |
|---|---|---|
| Issuer and customer identity | Authoritative mandatory fields for B2C and B2B issuance, including any conditional identity requirements | Company setup, customer fiscal-readiness gate, document snapshots |
| VAT classification | Supported rates and confirmation that product fabrication plus accessory transport/installation can use one document-level treatment in the target scenarios | Quote acceptance, advance handling, invoice and correction calculations |
| Monetary precision and rounding | Authoritative TND precision and fiscal rounding sequence for lines, bases, tax, stamps, advances, invoices and corrections | Quote totals, historical migration, cross-document reconciliation |
| Advance evidence and tax point | Required document when money is received before final invoicing and the event/date that determines VAT | Advance receipt, numbering, final-invoice allocation, cancellations |
| Fiscal stamp | Applicable documents, trigger, amount/rate and whether it is included in the payable total or VAT base | Quote display, invoice totals, receipts, refunds |
| Withholding | Whether a private-business customer may withhold, applicable bases/rates, required certificate and effect on settlement | B2B payment capture, invoice paid status, customer balance, reporting |
| Electronic invoicing | Which launch transactions and workshops are in scope, enrollment prerequisites, required identifiers, signing/transmission and failure handling | Issuance gate, numbering, status, archive and delivery to customer |
| Transport/delivery evidence | Required document for movement/delivery of fabricated goods, minimum content and whether it can precede installation completion | Independent transport event, fulfilment status, document history, invoice timing |
| Corrections and refunds | Required credit/correction documents, issue boundary, numbering, tax/stamp treatment and link to the source document | Cancellation, partial/full refund, administrative payment reversal, reporting |
| Retention and audit | Minimum preservation period, immutable content and proof of transmission/receipt | Archive, document events, permissions, export |

## Evidence rules

Every conclusion will be labeled as one of: verified legal requirement, official administrative guidance, established workshop practice, competitor design, or Artissant-One recommendation. Legal conclusions require an authoritative Tunisian source and review by a qualified Tunisian accountant or tax adviser before launch.

Current official starting points include the Ministry of Finance guidance on [invoice and transport-document obligations](https://www.finances.gov.tn/fr/node/952), its [general fiscal overview and VAT chargeable-event guidance](https://www.finances.gov.tn/fr/apercu-general-sur-la-fiscalite), and the tax administration's [2026 general note on electronic invoicing](https://jibaya.tn/wp-content/uploads/2026/01/%D9%85%D8%B0%D9%83%D8%B1%D8%A9-%D8%B9%D8%A7%D9%85%D8%A9-%D8%B9%D8%AF%D8%AF-2-%D9%84%D8%B3%D9%86%D8%A9-2026.pdf). Competitor claims of compliance are evidence of product positioning, not legal authority.

## Completion gate

This workstream is complete only when each supported transaction has a documented issue event, mandatory data, numbering rule, tax calculation, customer evidence, correction/refund path, archive requirement and testable acceptance scenarios. Unsupported transactions must be detected before issuance rather than taxed by a convenient default.
