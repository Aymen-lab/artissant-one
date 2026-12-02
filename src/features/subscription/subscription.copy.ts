// Subscription and platform administration strings (decision D15). French, as the rest of the product.
import type {
  BillingInterval,
  SubscriptionNotice,
  SubscriptionPaymentMethod,
  TaxTreatment,
} from "./subscription.api";

export const INTERVAL_LABEL: Record<BillingInterval, string> = {
  month: "Mensuel",
  year: "Annuel",
};

export const INTERVAL_PER: Record<BillingInterval, string> = {
  month: "par mois",
  year: "par an",
};

export const METHOD_LABEL: Record<SubscriptionPaymentMethod, string> = {
  bank_transfer: "Virement bancaire",
  cash: "Espèces",
  cheque: "Chèque",
  other: "Autre",
};

/** Explicit tax presentation of the subscription price; unset until the owner decides (D15.13). */
export function taxLabel(t: TaxTreatment) {
  if (t === "included") return "TTC";
  if (t === "excluded") return "HT";
  if (t === "not_subject") return "non soumis à la TVA";
  return "régime de TVA à confirmer";
}

const days = (n: number) => (n <= 1 ? `${Math.max(n, 0)} jour` : `${n} jours`);

/** One-line notice for the Home page and the subscription page. */
export function noticeText(n: SubscriptionNotice) {
  const d = n.days_left ?? 0;
  switch (n.kind) {
    case "trial_ending":
      return d <= 0
        ? "Votre période d'essai se termine aujourd'hui."
        : `Votre période d'essai se termine dans ${days(d)}.`;
    case "renewal_due":
      return d <= 0
        ? "Votre abonnement arrive à échéance aujourd'hui."
        : `Votre abonnement arrive à échéance dans ${days(d)}.`;
    case "past_due":
      return `Votre période payée est terminée : réglez votre abonnement d'ici ${days(d)} pour garder l'accès complet.`;
    case "expired":
      return "Votre abonnement n'est plus actif : vos données restent consultables, les nouvelles opérations nécessitent un abonnement actif.";
    case "cancelled":
      return "Votre abonnement est résilié : vos données restent consultables, les nouvelles opérations nécessitent un abonnement actif.";
    case "suspended":
      return "L'accès de votre atelier est suspendu : vos données restent consultables. Contactez le support Artissant-One.";
  }
}

export const SUBSCRIPTION_COPY = {
  title: "Abonnement",
  sub: "Votre formule Artissant-One, ses échéances et vos paiements.",
  settingsCard: "Abonnement",
  settingsCardSub: "Formule, échéance et paiements de votre abonnement Artissant-One.",
  open: "Gérer l'abonnement",
  loading: "Chargement de l'abonnement…",
  loadError: "L'abonnement n'a pas pu être chargé.",
  retry: "Réessayer",
  current: "Votre abonnement",
  plan: "Formule",
  status: "Statut",
  trialEnds: "Fin de l'essai",
  paidThrough: "Payé jusqu'au",
  renewal: "Prochaine échéance",
  graceEnds: "Accès complet jusqu'au",
  complimentaryUntil: "Accès offert jusqu'au",
  complimentaryOpen: "Accès offert, sans échéance",
  agreedPrice: "Prix convenu",
  interval: "Périodicité",
  promotion: "Offre appliquée",
  daysLeft: (n: number) =>
    n <= 0 ? "dernier jour" : n === 1 ? "1 jour restant" : `${n} jours restants`,
  readOnlyTitle: "Consultation seule",
  readOnlyBody:
    "Vos clients, devis, factures, paiements et documents restent consultables et téléchargeables. Les nouvelles opérations commerciales reprendront dès que votre abonnement sera actif.",
  suspendedTitle: "Accès suspendu",
  suspendedBody:
    "Vos données restent consultables. La reprise de l'accès se fait avec le support Artissant-One.",
  options: "Formules disponibles",
  optionsSub: "Le prix convenu pour votre atelier, appliqué à chaque échéance.",
  activate: "Activer mon abonnement",
  renew: "Renouveler mon abonnement",
  pendingTitle: "Paiement déclaré, en attente de confirmation",
  pendingBody: (amount: string, method: string) =>
    `${amount} par ${method.toLowerCase()}. Votre abonnement sera prolongé dès qu'Artissant-One aura confirmé la réception du paiement.`,
  withdraw: "Retirer la déclaration",
  withdrawn: "Déclaration retirée",
  instructions: "Comment payer",
  noInstructions: "Les instructions de paiement vous seront communiquées par le support.",
  support: "Support",
  history: "Historique des paiements d'abonnement",
  historyEmpty: "Aucun paiement d'abonnement pour l'instant.",
  receiptNote:
    "Ces paiements concernent votre abonnement Artissant-One ; ils ne figurent pas dans les encaissements de votre atelier.",
  cols: {
    date: "Date",
    period: "Période couverte",
    amount: "Montant",
    method: "Moyen",
    state: "État",
  },
  managedBy: "Le propriétaire et les administrateurs de l'atelier gèrent l'abonnement.",
  promoLabel: "Code promotionnel",
  promoApply: "Appliquer",
  promoApplied: "Offre appliquée à votre abonnement",
  declare: {
    title: "Activer mon abonnement",
    lead: "Indiquez le paiement effectué. Il sera confirmé par Artissant-One après réception.",
    interval: "Formule",
    method: "Moyen de paiement",
    reference: "Référence du paiement",
    referenceHint: "Par exemple le numéro du virement ou du reçu.",
    paidOn: "Date du paiement",
    amount: "Montant à régler",
    submit: "Déclarer le paiement",
    cancel: "Annuler",
    done: "Paiement déclaré : en attente de confirmation",
  },
  manage: "Gérer",
};

export const PLATFORM_COPY = {
  brand: "Artissant-One · Plateforme",
  nav: {
    dashboard: "Tableau de bord",
    workshops: "Ateliers",
    payments: "Paiements",
    offers: "Formules et offres",
    settings: "Paramètres",
    audit: "Journal",
  },
  logout: "Se déconnecter",
  loading: "Chargement…",
  loadError: "Les données n'ont pas pu être chargées.",
  retry: "Réessayer",
  denied: {
    title: "Accès réservé",
    body: "Cet espace est réservé à l'administration de la plateforme Artissant-One.",
    back: "Retour à l'application",
  },
  mfa: {
    title: "Vérification en deux étapes",
    enrollLead:
      "L'administration de la plateforme exige une application d'authentification (Google Authenticator, Microsoft Authenticator, 1Password…). Scannez le code puis saisissez le code à 6 chiffres.",
    verifyLead: "Saisissez le code à 6 chiffres de votre application d'authentification.",
    secret: "Clé à saisir manuellement",
    code: "Code à 6 chiffres",
    submit: "Vérifier",
    invalid: "Code incorrect ou expiré. Réessayez.",
    enrollError: "La vérification en deux étapes n'a pas pu être préparée.",
  },
  reason: "Motif",
  reasonHint: "Obligatoire : il est conservé dans le journal.",
  confirm: "Confirmer",
  cancel: "Annuler",
  saved: "Modification enregistrée",
  dashboard: {
    title: "Tableau de bord",
    sub: (date: string) => `Situation au ${date}.`,
    workshops: "Ateliers inscrits",
    active: "Abonnements payés",
    trialing: "En essai",
    trialsEnding: "Essais finissant sous 14 jours",
    expired: "Expirés",
    suspended: "Suspendus",
    complimentary: "Accès offerts",
    pending: "Paiements à confirmer",
    mrr: "Revenu mensuel récurrent (MRR)",
    arr: "Revenu annuel récurrent (ARR)",
    collectedMonth: "Encaissé ce mois",
    collectedTotal: "Encaissé depuis le début",
    conversion: "Conversion essai → payant",
    conversionSub: (converted: number, ended: number) =>
      `${converted} sur ${ended} essais terminés`,
    noConversion: "Aucun essai terminé",
    definitions:
      "MRR : paiements confirmés couvrant aujourd'hui, ramenés au mois (annuel ÷ 12), hors essais, accès offerts, résiliations et suspensions. ARR = MRR × 12. L'encaissé additionne les paiements confirmés à leur date de confirmation.",
  },
  workshops: {
    title: "Ateliers",
    sub: "Abonnements des ateliers inscrits.",
    search: "Rechercher un atelier, un e-mail, un téléphone",
    all: "Tous",
    cols: {
      name: "Atelier",
      registered: "Inscription",
      status: "Statut",
      plan: "Formule",
      until: "Échéance",
      price: "Prix convenu",
    },
    empty: "Aucun atelier ne correspond.",
    pending: "Paiement à confirmer",
  },
  workshop: {
    back: "Ateliers",
    contact: "Contact",
    owner: "Propriétaire",
    members: "Membres",
    registered: "Inscription",
    subscription: "Abonnement",
    actions: "Actions",
    extendTrial: "Prolonger l'essai",
    newTrialEnd: "Nouvelle fin d'essai",
    complimentary: "Accès offert",
    grantComplimentary: "Offrir l'accès",
    endComplimentary: "Mettre fin à l'accès offert",
    complimentaryUntil: "Jusqu'au (vide : sans échéance)",
    price: "Prix individuel",
    monthly: "Prix mensuel",
    annual: "Prix annuel",
    priceHint:
      "S'applique aux prochains paiements uniquement ; les paiements confirmés ne changent pas.",
    plan: "Changer de formule",
    planLabel: "Formule",
    applyPlanPrices: "Appliquer les prix de la formule",
    suspend: "Suspendre l'accès",
    restore: "Rétablir l'accès",
    suspendHint:
      "Les données restent consultables ; l'atelier ne peut plus rien créer ni déclarer de paiement.",
    cancelSub: "Résilier",
    resumeSub: "Annuler la résiliation",
    cancelHint:
      "La période en cours reste payée ; ensuite l'atelier passe en consultation seule, sans délai de grâce.",
    record: "Enregistrer un paiement",
    notes: "Notes internes",
    notePlaceholder: "Note visible uniquement par l'administration de la plateforme",
    addNote: "Ajouter la note",
    noNotes: "Aucune note.",
    history: "Historique",
    noHistory: "Aucun événement.",
    payments: "Paiements d'abonnement",
    noPayments: "Aucun paiement.",
    gracePaid: (n: number) => `${n} jours de grâce après échéance`,
    overridden: "prix individuel",
    cancelledOn: "Résilié le",
    suspendedOn: "Suspendu le",
  },
  payments: {
    title: "Paiements d'abonnement",
    sub: "Paiements déclarés par les ateliers et paiements reçus hors application.",
    filters: { pending: "À confirmer", confirmed: "Confirmés", all: "Tous" },
    cols: {
      workshop: "Atelier",
      date: "Déclaré le",
      period: "Période",
      amount: "Montant",
      method: "Moyen",
      state: "État",
    },
    empty: "Aucun paiement.",
    confirm: "Confirmer la réception",
    confirmLead: (amount: string, workshop: string) =>
      `Confirmer la réception de ${amount} de ${workshop}. L'abonnement est prolongé immédiatement, une seule fois.`,
    note: "Note (facultative)",
    reject: "Refuser",
    rejectLead: "Le paiement déclaré est refusé ; l'atelier peut en déclarer un nouveau.",
    reverse: "Corriger (annuler)",
    reverseLead:
      "Annule ce paiement confirmé et rétablit l'échéance précédente. Seul le paiement le plus récent peut être corrigé.",
    recordTitle: "Enregistrer un paiement reçu",
    recordLead:
      "Le paiement est enregistré et confirmé ; l'abonnement est prolongé selon les règles de renouvellement.",
    amount: "Montant",
    amountHint: (agreed: string) =>
      `Prix convenu : ${agreed}. Un autre montant demande un motif dans la note.`,
    reference: "Référence",
    paidOn: "Date du paiement",
    recorded: "Paiement enregistré et confirmé",
    confirmed: "Paiement confirmé",
    rejected: "Paiement refusé",
    reversed: "Paiement corrigé",
  },
  offers: {
    title: "Formules et offres",
    sub: "Les changements s'appliquent aux nouvelles inscriptions et aux prochaines souscriptions ; les conditions déjà convenues ne changent pas.",
    plans: "Formules",
    newPlan: "Nouvelle formule",
    editPlan: "Modifier la formule",
    promotions: "Codes promotionnels",
    newPromo: "Nouveau code",
    editPromo: "Modifier le code",
    cols: {
      name: "Nom",
      monthly: "Mensuel",
      annual: "Annuel",
      available: "Disponible",
      subscriptions: "Ateliers",
      code: "Code",
      benefit: "Avantage",
      validity: "Validité",
      used: "Utilisations",
    },
    code: "Code",
    codeHintPlan: "Minuscules, chiffres, - ou _ (non modifiable ensuite).",
    codeHintPromo: "Majuscules, chiffres, - ou _.",
    name: "Nom",
    description: "Description",
    monthly: "Prix mensuel",
    annual: "Prix annuel",
    available: "Proposée aux nouvelles inscriptions",
    entitlements: "Fonctionnalités incluses (JSON, pour les futures options)",
    order: "Ordre d'affichage",
    percent: "Remise en %",
    amount: "Remise en montant",
    trialDays: "Jours d'essai offerts",
    planOnly: "Réservé à la formule",
    anyPlan: "Toutes les formules",
    from: "Valable à partir du",
    until: "Jusqu'au",
    max: "Nombre maximal d'utilisations",
    active: "Actif",
    yes: "Oui",
    no: "Non",
    unlimited: "illimité",
    always: "sans limite",
    noPromos: "Aucun code promotionnel.",
    save: "Enregistrer",
    entitlementsError: 'Les fonctionnalités doivent être un objet JSON, par exemple {"ia": true}.',
  },
  settings: {
    title: "Paramètres commerciaux",
    sub: "Valeurs utilisées pour les prochaines inscriptions et souscriptions. Les essais et prix déjà accordés ne changent pas.",
    trial: "Période d'essai",
    trialEnabled: "Proposer un essai gratuit aux nouveaux ateliers",
    trialDays: "Durée de l'essai (jours)",
    trialGrace: "Délai de grâce après l'essai (jours)",
    paidGrace: "Délai de grâce après une échéance payée (jours)",
    defaultPlan: "Formule des nouveaux ateliers",
    reminders: "Rappels avant échéance (jours, séparés par des virgules)",
    remindersHint:
      "Affichés dans l'application de l'atelier. Aucun e-mail n'est envoyé (SMTP non configuré).",
    methods: "Moyens de paiement proposés",
    tax: "Présentation fiscale du prix",
    taxUnset: "À confirmer",
    instructions: "Instructions de paiement (visibles par les ateliers)",
    supportEmail: "E-mail du support",
    supportPhone: "Téléphone du support",
    save: "Enregistrer les paramètres",
    effect:
      "Effet : nouvelles inscriptions (essai, formule, délais) et prochaines souscriptions (prix des formules). Les abonnements existants gardent leurs conditions.",
    admins: "Administrateurs de la plateforme",
    adminsSub: "Accès séparé des rôles des ateliers. Vérification en deux étapes obligatoire.",
    grant: "Ajouter un administrateur",
    grantEmail: "E-mail d'un compte confirmé",
    revoke: "Retirer",
    mfaOk: "2FA active",
    mfaMissing: "2FA à configurer",
    beta: "Accès bêta",
    betaSub:
      "Sur invitation, seules les adresses de cette liste peuvent créer un atelier. Les membres invités par un atelier ne sont pas concernés.",
    betaMode: { invitation: "Sur invitation", open: "Ouvert à tous" },
    betaModeLabel: "Création d'atelier",
    betaModeSave: "Changer le mode",
    betaEmail: "E-mail à admettre",
    betaNote: "Note (facultatif)",
    betaAdd: "Admettre",
    betaRemove: "Retirer",
    betaUsed: (workshop: string | null) => `Atelier créé${workshop ? ` : ${workshop}` : ""}`,
    betaPending: "En attente d'inscription",
    betaEmpty: "Aucune adresse admise.",
  },
  audit: {
    title: "Journal d'administration",
    sub: "Actions de la plateforme : non modifiable, conservé.",
    cols: { date: "Date", action: "Action", workshop: "Atelier", actor: "Par", reason: "Motif" },
    system: "Système",
    more: "Afficher plus",
    empty: "Aucun événement.",
  },
};

/** French labels for platform audit actions. */
export const AUDIT_ACTION_LABEL: Record<string, string> = {
  "subscription.created": "Abonnement créé",
  "subscription.migrated": "Abonnement créé (atelier existant)",
  "subscription.cancelled": "Résiliation",
  "subscription.resumed": "Résiliation annulée",
  "trial.extended": "Essai prolongé",
  "complimentary.granted": "Accès offert",
  "complimentary.ended": "Fin de l'accès offert",
  "price.overridden": "Prix individuel",
  "plan.changed": "Changement de formule",
  "plan.created": "Formule créée",
  "plan.updated": "Formule modifiée",
  "promotion.created": "Code promotionnel créé",
  "promotion.updated": "Code promotionnel modifié",
  "promotion.redeemed": "Code promotionnel utilisé",
  "payment.requested": "Paiement déclaré",
  "payment.withdrawn": "Déclaration retirée",
  "payment.confirmed": "Paiement confirmé",
  "payment.rejected": "Paiement refusé",
  "payment.reversed": "Paiement corrigé",
  "access.suspended": "Accès suspendu",
  "access.restored": "Accès rétabli",
  "settings.updated": "Paramètres commerciaux",
  "admin.granted": "Administrateur ajouté",
  "admin.revoked": "Administrateur retiré",
  "admission.added": "Accès bêta accordé",
  "admission.removed": "Accès bêta retiré",
};
