import { ago } from "@/shared/lib/format";
// Home and action strings (R-20), wording from the prototype (design/full-ui/app.js, data.js).
const jours = (n: number) => `${n} jour${n > 1 ? "s" : ""}`;

export const DASHBOARD_COPY = {
  title: "Accueil",
  hello: (name: string) => (name ? `Bonjour ${name}` : "Bonjour"),
  loading: "Chargement…",
  loadError: "Le chargement a échoué. Vérifiez la connexion puis réessayez.",
  retry: "Réessayer",
  money: {
    collected: (month: string) => `Encaissé en ${month}`,
    prev: "Mois précédent : ",
    prevScope: " sur le mois complet",
    record: "Enregistrer un paiement",
    rest: "Reste à payer",
    lateUncovered: "En retard, à encaisser",
    notDue: "Pas encore échu, à encaisser",
    pending: "Chèques et traites en attente",
    chart: "Encaissements des six derniers mois",
    current: " (en cours)",
  },
  stats: {
    pending: "Chèques et traites en attente",
    pendingScope: (n: number) =>
      `${n} chèque${n > 1 ? "s" : ""} ou traite${n > 1 ? "s" : ""} · non encaissé${n > 1 ? "s" : ""}`,
    pendingLink: "Voir les encaissements",
    overdue: "Paiements en retard",
    overdueScope: (n: number, pending: string | null) =>
      `${n} dossier${n > 1 ? "s" : ""}${pending ? ` · + ${pending} en chèques attendus` : ""}`,
    overdueLink: "Relancer",
    toInvoice: "À facturer",
    toInvoiceScope: (n: number) => `${n} ${n > 1 ? "travaux réalisés" : "travail réalisé"}`,
    toInvoiceLink: "Préparer les factures",
  },
  todo: "À faire en priorité",
  seeAll: (n: number) => `Voir toutes les actions (${n})`,
  cols: {
    customer: "Client",
    action: "Action",
    document: "Document",
    situation: "Situation",
    amount: "Montant",
  },
  empty: "Tout est à jour. Aucune action dans cette catégorie.",
  /** Short month labels of the six-month chart. */
  months: [
    "Janv.",
    "Févr.",
    "Mars",
    "Avr.",
    "Mai",
    "Juin",
    "Juil.",
    "Août",
    "Sept.",
    "Oct.",
    "Nov.",
    "Déc.",
  ],
  // ---- Ranked actions (prototype D.actions()) ----
  actions: {
    relance: {
      title: "Relancer la facture",
      detail: (due: string, late: number) => `Échue le ${due} · ${jours(late)} de retard`,
      short: (late: number) => `${late} j de retard`,
      cta: "Relancer sur WhatsApp",
    },
    /** One financial obligation per accepted quote (acompte, engagement, solde). */
    obligation: {
      advance: "Acompte manquant",
      promise: "Engagement de paiement dépassé",
      balance: "Solde à encaisser",
      promisedLate: (date: string, late: number) =>
        `Promis pour le ${date} · ${jours(late)} de retard`,
      expected: (date: string) => `Attendu le ${date}`,
      noDeadline: "Sans échéance",
      toCollect: "À encaisser",
    },
    cheque: {
      title: (traite: boolean) => (traite ? "Encaisser la traite" : "Encaisser le chèque"),
      today: "Encaissement prévu aujourd'hui",
      on: (date: string) => `Encaissement prévu le ${date}`,
      shortToday: "Aujourd'hui",
      cta: "Confirmer l'encaissement",
      collected: (method: string, traite: boolean, amount: string) =>
        `${method} encaissé${traite ? "e" : ""} · ${amount} TND`,
    },
    rejet: {
      title: (method: string, traite: boolean) =>
        `${method} ${traite ? "rejetée" : "rejeté"} · contacter le client`,
      detail: (traite: boolean, reason: string | null) =>
        `${traite ? "Rejetée" : "Rejeté"}${reason ? ` : ${reason}` : ""}. Le montant est de nouveau à encaisser.`,
      short: (traite: boolean) => (traite ? "Rejetée" : "Rejeté"),
      cta: "Ressaisir un paiement",
      handle: "Marquer comme traité",
      handled: "Action traitée",
      whatsapp: "WhatsApp",
      message: (instrument: string, amount: string, company: string) =>
        `Bonjour, le ${instrument} de ${amount} TND nous est revenu impayé. Merci de nous indiquer comment vous souhaitez régler ce montant. ${company}`.trim(),
      note: (method: string, traite: boolean) =>
        `WhatsApp · ${method} ${traite ? "rejetée" : "rejeté"}`,
    },
    overpayment: {
      title: "Trop-perçu à régulariser",
      detail: "Encaissé au-delà du contrat (avenant accepté). Montant dû au client, à régulariser.",
      short: "À régulariser",
      cta: "Ouvrir le dossier",
    },
    cancelRefund: {
      title: "Rembourser le client",
      detail: "Chantier annulé : montant encaissé au-delà du montant conservé, dû au client.",
      short: "À rembourser",
      cta: "Ouvrir le dossier",
    },
    decision: {
      title: "Enregistrer la décision",
      amendmentTitle: "Avenant en attente de réponse",
      amendment: " · avenant",
      detail: (method: string | null, n: number) =>
        `Envoyé${method ? ` par ${method}` : ""} ${ago(n)}`,
      short: (n: number) => (n <= 1 ? `Envoyé ${ago(n)}` : `Envoyé il y a ${n} j`),
      cta: "Enregistrer l'acceptation",
      amendmentCta: "Réponse à l'avenant",
    },
    prepare: {
      title: "Préparer la facture finale",
      detail: (how: string, date: string) => `${how} le ${date}`,
      done: "Réalisé",
      settled: "Soldé · facture non émise",
      cta: "Préparer la facture",
    },
    issue: {
      title: "Émettre la facture",
      doc: (quote: string) => `Brouillon · ${quote}`,
      detail: "Brouillon non émis",
      short: "Brouillon",
      cta: "Émettre la facture",
    },
    prio: { high: "Haute", medium: "Moyenne", low: "Basse" },
    follow: {
      decision: "Sans réponse",
      cheque: "En attente",
      rejet: "À contacter",
      todo: "À faire",
    },
    unknownCustomer: "Client",
  },
  drawer: {
    situation: "Situation",
    document: "Document",
    open: "Ouvrir le dossier",
  },
  /** How an offer was sent (quote_revisions.communicated_method). */
  sentBy: {
    whatsapp: "WhatsApp",
    email: "E-mail",
    in_person: "en main propre",
    printed: "imprimé",
    phone: "téléphone",
    other: "autre",
  } as Record<string, string>,
} as const;
