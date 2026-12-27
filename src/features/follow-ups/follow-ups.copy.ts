// Actions page, relance and contact strings (R-20), wording from the prototype (design/full-ui/app.js).
import type { FollowUpStatus } from "./follow-ups.types";

/** Follow-up statuses, in the prototype order of the "Statut" select. */
export const FOLLOW_UP_STATUS_LABEL: Record<FollowUpStatus, string> = {
  new: "Nouveau",
  waiting: "En attente",
  promise: "Promesse",
  partial: "Partiel",
  escalated: "Escaladé",
  closed: "Clôturé",
};

export type RelanceTone = "friendly" | "firm" | "final";

export const FOLLOW_UPS_COPY = {
  title: "Actions",
  sub: "Votre liste du jour : l'urgent d'abord, le reste quand vous avez le temps.",
  summary: "Résumé",
  kpi: {
    today: "Urgent",
    late: "Relances en retard",
    noAnswer: "Devis sans réponse",
    overdue: "Montant en retard",
    overduePending: (amount: string) => `+ ${amount} en chèques attendus`,
  },
  tabs: {
    all: "Tout",
    relance: "Relances",
    cheque: "Encaissements",
    decision: "Décisions",
    invoice: "Facturation",
  },
  // Daily queue groups (home-model ActionGroup, D06.6).
  groups: {
    urgent: "Urgent",
    upcoming: "À venir cette semaine",
    routine: "Plus tard",
    urgentHint: "Argent en retard, chèques à encaisser ou rejetés, client à rembourser.",
    upcomingHint: "Décisions attendues, factures à préparer, échéances des 7 prochains jours.",
    routineHint: "Montants à encaisser sans échéance et chèques attendus plus tard.",
    show: (n: number) => `Afficher (${n})`,
    hide: "Masquer",
    today: "Aujourd'hui",
    urgentEmpty: "Rien d'urgent aujourd'hui.",
  },
  cols: {
    customer: "Client / action",
    document: "Document",
    priority: "Priorité",
    follow: "Suivi",
    next: "Prochaine relance",
    amount: "Montant",
  },
  todayLower: "aujourd'hui",
  // No real deadline or planned follow-up date (I5): never show an invented date.
  noDeadline: "Sans échéance",
  noDeadlineLower: "sans échéance",
  promise: (date: string) => `Promesse le ${date}`,
  empty: "Rien à traiter pour cette période.",
  loading: "Chargement…",
  loadError: "Le chargement a échoué. Vérifiez la connexion puis réessayez.",
  relance: {
    title: (no: string) => `Relancer ${no}`,
    hasWhatsapp: "WhatsApp enregistré",
    noWhatsapp: "Pas de WhatsApp",
    amount: "Montant",
    late: "Retard",
    lateDays: (n: number) => `${n} jour${n > 1 ? "s" : ""}`,
    sent: "Envoyé",
    sentOn: (date: string) => `Le ${date}`,
    tone: "Ton",
    tones: { friendly: "Amical", firm: "Ferme", final: "Dernier rappel" } as Record<
      RelanceTone,
      string
    >,
    message: "Message WhatsApp",
    messageHint:
      "Le message s'ouvre dans WhatsApp ; rien n'est envoyé ni enregistré sans votre confirmation.",
    status: "Statut",
    promise: "Promesse de paiement",
    next: "Prochaine relance",
    note: "Note interne",
    save: "Enregistrer le suivi",
    saved: "Suivi enregistré",
    open: "Ouvrir WhatsApp",
    noPhone: "Numéro WhatsApp manquant",
    saveError: "Impossible d'enregistrer le suivi",
    templates: {
      friendly: (no: string, amount: string, due: string, company: string) =>
        `Bonjour, nous espérons que tout va bien. Petit rappel : la facture ${no} de ${amount} TND est arrivée à échéance le ${due}. Merci de nous indiquer la date de règlement prévue. ${company}`.trim(),
      firm: (no: string, amount: string, late: number, company: string) =>
        `Bonjour, la facture ${no} (${amount} TND) est en retard de ${late} jours. Merci de procéder au règlement cette semaine ou de nous appeler. ${company}`.trim(),
      final: (no: string, amount: string, late: number, company: string) =>
        `Bonjour, malgré nos relances, la facture ${no} (${amount} TND) reste impayée après ${late} jours. Sans règlement sous 5 jours, nous serons contraints d'engager une procédure. ${company}`.trim(),
    },
    /** Relance on a quote before its invoice is issued (acompte, solde, engagement). */
    subject: {
      advance: (no: string) => `l'acompte du devis ${no}`,
      balance: (no: string) => `le solde du devis ${no}`,
      promise: (no: string) => `le règlement promis du devis ${no}`,
    },
    quoteTemplates: {
      friendly: (subject: string, amount: string, due: string | null, company: string) =>
        `Bonjour, nous espérons que tout va bien. Petit rappel : ${subject} (${amount} TND) reste à régler${due ? `, échéance le ${due}` : ""}. Merci de nous indiquer la date de règlement prévue. ${company}`.trim(),
      firm: (subject: string, amount: string, late: number, company: string) =>
        `Bonjour, ${subject} (${amount} TND) reste à régler${late > 0 ? ` avec ${late} jours de retard` : ""}. Merci de procéder au règlement cette semaine ou de nous appeler. ${company}`.trim(),
      final: (subject: string, amount: string, late: number, company: string) =>
        `Bonjour, malgré nos relances, ${subject} (${amount} TND) reste impayé${late > 0 ? ` après ${late} jours` : ""}. Sans règlement sous 5 jours, nous serons contraints d'engager une procédure. ${company}`.trim(),
    },
    deadline: "Échéance",
    noDeadline: "Sans échéance",
  },
  contact: {
    title: "Contact effectué ?",
    lead: "WhatsApp s'est ouvert avec ce message. Avez-vous envoyé le message au client ?",
    no: "Pas encore",
    yes: "Oui, message envoyé",
    nothing: "Rien n'a été enregistré",
    done: "Contact enregistré",
  },
} as const;
