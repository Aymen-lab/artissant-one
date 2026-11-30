// Shell strings (R-20). French UI; keep accents.
export const SHELL_COPY = {
  skip: "Aller au contenu",
  mainNav: "Navigation principale",
  more: "Plus",
  logout: "Se déconnecter",
  toTreat: (count: number) => `, ${count} à traiter`,
  actionsHint: "relances et actions à traiter",
  catalogueHint: "raccourcis pour les lignes de devis",
  documentsHint: "bons de livraison",
  settingsHint: "entreprise et fiscalité",
  onboarding: {
    title: "Créez votre atelier",
    lead: "Quelques informations pour commencer. Vous pourrez les compléter dans Paramètres.",
    name: "Nom de l'entreprise",
    namePlaceholder: "Ex. : Menuiserie Atlas Alu",
    phone: "Téléphone",
    address: "Adresse",
    submit: "Créer l'atelier",
    created: "Atelier créé.",
    failed: "La création de l'atelier a échoué :",
    unexpected: "Erreur inattendue. Réessayez.",
  },
} as const;
