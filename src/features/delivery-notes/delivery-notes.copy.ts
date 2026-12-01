// Bons de livraison strings (R-20), wording from the prototype (design/full-ui/finance.js).
export const DELIVERY_NOTES_COPY = {
  title: "Bons de livraison",
  sub: "Livraisons et poses créées depuis un devis accepté ou une facture.",
  cols: { note: "Bon / client", quote: "Devis", date: "Date", state: "État" },
  client: "Client",
  loading: "Chargement…",
  loadError: "Les bons de livraison n'ont pas pu être chargés.",
  empty: "Aucun bon de livraison. Un bon se crée depuis un devis accepté ou une facture.",

  // Detail
  noteTitle: "Bon de livraison",
  detailLoadError: "Impossible de charger le bon.",
  print: "Imprimer",
  cancelNote: "Annuler le bon",
  deliver: "Marquer comme livré",
  paperTitle: (no: string) => `Bon de livraison / pose ${no}`,
  deliveryAddress: "Adresse de livraison",
  lineCols: { desc: "Description", dims: "Dimensions", qty: "Quantité livrée", unit: "Unité" },
  receivedBy: "Reçu par : ",
  notes: "Notes",
  cancelReason: "Motif d'annulation : ",
  links: "Liens",
  quote: "Devis",
  invoice: "Facture",

  // Drawers
  receivedByLabel: "Reçu par",
  reasonLabel: "Motif",
  cancel: "Annuler",
  keep: "Garder",
  delivered: "Bon marqué comme livré",
  deliverError: "Impossible de marquer le bon comme livré.",
  cancelled: "Bon annulé",
  cancelError: "Impossible d'annuler le bon.",

  // New note (D11.3: full scope only)
  createTitle: "Créer un bon de livraison / pose",
  createLead: "Le bon reprend toute la commande du contrat actuel.",
  createCols: { line: "Ligne", dims: "Dimensions", qty: "Quantité" },
  createNothing: "Toute la commande figure déjà sur un bon de livraison.",
  createSubmit: "Créer le bon",
  creating: "Création…",
  created: (no: string) => `Bon ${no} créé en brouillon`,
  createdPlain: "Bon créé en brouillon",
  createError: "Impossible de créer le bon de livraison.",

  // A4 document
  doc: {
    title: "Bon de livraison / pose",
    no: "N°",
    date: "Date",
    quote: "Devis",
    invoice: "Facture",
    client: "Client",
    address: "Adresse de livraison",
    cols: { n: "N°", desc: "Désignation", dims: "Dimensions", qty: "Quantité livrée" },
    notes: "Notes",
    mention:
      "Ce bon confirme les quantités livrées ou posées. Les prix figurent uniquement sur les devis et factures.",
    receiver: "Reçu par · date et signature du client",
    company: "Cachet et signature de l'entreprise",
    phone: "Tél.",
    mf: "MF",
    page: "Page 1 / 1",
  },
} as const;
