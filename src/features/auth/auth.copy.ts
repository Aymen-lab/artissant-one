// Sign-in and first-run strings (R-20). French UI; keep accents.
export const AUTH_COPY = {
  pitch: "Devis, acomptes, factures et encaissements de l'atelier, mesurés au millimètre.",
  pitchSub:
    "Pour les ateliers de menuiserie aluminium et PVC : ce qui a été convenu, encaissé et reste dû, à tout moment.",
  rights: (year: number) => `© ${year} Artissant-One`,
  title: "Connexion",
  sub: "Accédez à vos devis et factures.",
  modes: { in: "Se connecter", up: "Créer un compte" },
  modeLabel: "Connexion ou création de compte",
  email: "E-mail",
  password: "Mot de passe",
  passwordHintUp: "6 caractères minimum.",
  submit: { in: "Se connecter", up: "Créer mon compte" },
  busy: { in: "Connexion…", up: "Création…" },
  or: "ou",
  google: "Continuer avec Google",
  created: "Compte créé.",
  confirmEmail: "Compte créé. Vérifiez votre e-mail pour le confirmer, puis connectez-vous.",
  failed: "La connexion a échoué. Réessayez.",
  invalidCredentials: "E-mail ou mot de passe incorrect.",
  errors: {
    email_address_invalid: "Cette adresse e-mail n'est pas acceptée. Utilisez une autre adresse.",
    email_not_confirmed:
      "Confirmez d'abord votre adresse e-mail avec le lien reçu, puis connectez-vous.",
    user_already_exists: "Un compte existe déjà avec cette adresse : connectez-vous.",
    weak_password: "Mot de passe trop faible : 6 caractères minimum.",
    over_email_send_rate_limit: "Trop de tentatives. Patientez quelques minutes puis réessayez.",
    over_request_rate_limit: "Trop de tentatives. Patientez quelques minutes puis réessayez.",
  } as Record<string, string>,
} as const;
