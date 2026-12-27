// Payment strings (R-20), wording from the prototype (design/full-ui/finance.js, sales.js paymentTable).
const isTraite = (method: string) => method === "Traite";

export const PAYMENTS_COPY = {
  title: "Paiements",
  sub: "Espèces, virements, chèques et traites. Seul l'argent encaissé compte comme payé.",
  record: "Enregistrer un paiement",
  summary: "Résumé",
  kpi: {
    collected: (month: string) => `Encaissé en ${month}`,
    pending: "Chèques et traites en attente",
    instruments: (n: number) => `${n} instrument${n > 1 ? "s" : ""}`,
    dueToday: "Encaissement prévu aujourd'hui",
    rejected: "Rejetés",
  },
  tabs: {
    all: "Tous",
    collected: "Encaissés",
    pending: "En attente",
    rejected: "Rejetés",
    voided: "Corrigés",
  },
  cols: {
    payment: "Paiement",
    date: "Date",
    reference: "Référence",
    state: "État",
    amount: "Montant",
    actions: "Actions",
  },
  advance: "Acompte",
  payment: "Paiement",
  draft: "Brouillon",
  expected: (date: string) => `prévu le ${date}`,
  confirm: "Confirmer l'encaissement",
  reject: "Marquer rejeté",
  correct: "Corriger",
  collected: (method: string, amount: string) =>
    `${method} encaissé${isTraite(method) ? "e" : ""} · ${amount} TND`,
  handled: (date: string) => `Traité le ${date}`,
  loading: "Chargement…",
  loadError: "Le chargement a échoué. Vérifiez la connexion puis réessayez.",
  empty: "Aucun paiement enregistré.",
  failed: "L'opération a échoué.",

  // Payment drawer (prototype paymentForm)
  form: {
    titlePayment: "Enregistrer un paiement",
    titleAdvance: "Enregistrer un acompte",
    titleEdit: "Modifier le paiement",
    uncovered: (amount: string) => `reste à encaisser ${amount} TND`,
    method: "Mode de paiement",
    amount: "Montant (TND)",
    all: "Tout le reste à encaisser",
    half: "50 % du total",
    received: "Reçu le",
    expected: "Encaissement prévu *",
    expectedMissing: "Indiquez la date d'encaissement prévue.",
    number: "N° de chèque/traite",
    bank: "Banque",
    bankPlaceholder: "BIAT, STB, Attijari…",
    note: "Note (optionnel)",
    hintImmediate: "Espèces, virement et carte comptent comme encaissés tout de suite.",
    hintPending:
      "Un chèque ou une traite reste « en attente » jusqu'à la confirmation de l'encaissement.",
    amountMissing: "Indiquez un montant.",
    overCap: (cap: string) =>
      `Le montant dépasse le reste à encaisser (${cap} TND, chèques et traites en attente déjà déduits).`,
    cancel: "Annuler",
    save: "Enregistrer",
    saving: "Enregistrement…",
    savedPending: (method: string) =>
      `${method} enregistré${isTraite(method) ? "e" : ""} · en attente d'encaissement`,
    savedCollected: "Paiement encaissé",
    savedEdit: "Paiement modifié",
  },

  // Reject drawer (prototype ACT.reject)
  rejectForm: {
    title: (method: string) =>
      isTraite(method) ? "Marquer la traite comme rejetée" : "Marquer le chèque comme rejeté",
    body: "Le montant revient dans le reste à encaisser.",
    reason: "Motif",
    reasonDefault: "Provision insuffisante",
    confirm: (method: string) => (isTraite(method) ? "Marquer rejetée" : "Marquer rejeté"),
    done: (method: string) => `${method} rejeté${isTraite(method) ? "e" : ""}`,
  },

  // Correction drawer (prototype ACT.correct)
  correctForm: {
    title: "Corriger le paiement",
    body: (amount: string, method: string, state: string) =>
      `La saisie de ${amount} TND (${method}, ${state}) est annulée et reste visible dans l'historique.`,
    reason: "Motif de la correction *",
    reasonMissing: "Indiquez le motif.",
    replace: "Ressaisir le bon paiement",
    amount: "Montant correct (TND)",
    confirm: "Corriger",
    done: "Paiement corrigé",
  },

  // Undo a collection confirmed by mistake (revert_payment_collection); not a refund.
  revertForm: {
    title: "Annuler l'encaissement",
    body: (instrument: string, amount: string) =>
      `${instrument} · ${amount} TND revient « En attente » : l'encaissement a été confirmé par erreur. Ce n'est pas un remboursement.`,
    reason: "Motif *",
    reasonMissing: "Indiquez le motif.",
    back: "Retour",
    confirm: "Annuler l'encaissement",
    immediate: "Confirmation annulée immédiatement",
    done: "Encaissement annulé",
  },

  // Refunds (I2, D06.5): money paid back to the customer, never a payment and never an invoice change.
  refunds: {
    title: "Remboursements",
    overpayment: "Trop-perçu",
    cancellation: "Annulation",
    states: { pending: "À rembourser", completed: "Remboursé", cancelled: "Annulé" } as Record<
      string,
      string
    >,
    complete: "Marquer remboursé",
    cancel: "Annuler le remboursement",
    cancelReason: "Motif de l'annulation",
    completedDone: "Remboursement effectué",
    cancelledDone: "Remboursement annulé",
  },
  refundForm: {
    title: "Rembourser le client",
    cta: "Rembourser",
    body: (amount: string) =>
      `À rembourser : ${amount} TND. Les factures émises ne sont pas modifiées.`,
    amount: "Montant remboursé (TND)",
    method: "Mode de remboursement",
    reference: "Référence (n° de virement, de chèque…)",
    done: "Déjà remboursé",
    doneOn: "Remboursé le",
    pendingHint: "Non coché : le remboursement reste « à rembourser » et ne change pas la caisse.",
    note: "Note (optionnel)",
    amountMissing: "Indiquez un montant.",
    overCap: (cap: string) => `Le montant dépasse le montant à rembourser (${cap} TND).`,
    confirm: "Enregistrer le remboursement",
    savedPending: "Remboursement prévu",
    savedDone: "Remboursement enregistré",
  },
  cancelJob: {
    menu: "Annuler le chantier",
    title: "Annuler le chantier ?",
    contract: "Contrat TTC",
    collected: "Encaissé",
    refunded: "Déjà remboursé",
    pending: "Chèques et traites en attente",
    pendingBlock:
      "Un chèque ou une traite est en attente : confirmez l'encaissement ou marquez-le rejeté avant d'annuler.",
    invoiceBlock:
      "Une facture existe. Abandonnez d'abord le brouillon ; une facture émise ne peut pas être annulée ici (avoir non disponible).",
    amendmentBlock: "Un avenant est en cours : retirez-le avant d'annuler.",
    retained: "Montant conservé par l'atelier (TND) *",
    retainedHint:
      "Ce que vous gardez (travail réalisé, matériel acheté…). Saisissez 0 si tout est à rembourser.",
    retainedMissing: "Indiquez le montant conservé, même 0.",
    retainedOver: (max: string) => `Le montant conservé ne peut pas dépasser ${max} TND.`,
    refundable: "À rembourser au client",
    reason: "Motif de l'annulation *",
    reasonMissing: "Indiquez le motif.",
    date: "Date d'annulation",
    after:
      "Le chantier est fermé : plus de paiement, de facture ni d'avenant. Le remboursement se fait ensuite depuis Finance.",
    confirm: "Annuler le chantier",
    back: "Retour",
    done: "Chantier annulé",
    banner: (date: string, reason: string) => `Chantier annulé le ${date} · ${reason}`,
    bannerRetained: (amount: string) => `Montant conservé : ${amount} TND`,
  },
} as const;
