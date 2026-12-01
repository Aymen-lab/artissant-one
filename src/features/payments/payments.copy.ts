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
    uncovered: (amount: string) => `non couvert ${amount} TND`,
    method: "Mode de paiement",
    amount: "Montant (TND)",
    all: "Tout le non couvert",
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
      `Le montant dépasse le montant non couvert (${cap} TND, chèques et traites en attente déjà déduits).`,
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
    body: "Le montant revient en « non couvert ».",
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
} as const;
