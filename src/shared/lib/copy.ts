// Product-wide strings and locale (T130, T137, R-20). Feature strings live in `*.copy.ts` per feature.

/** One locale constant drives `<html lang dir>`; RTL is a later locale swap (R-16, D08). */
export const LOCALE = { lang: "fr", dir: "ltr", intl: "fr-TN" } as const;

export const BRAND = "Artissant-One";

/** Page titles follow "Devis DEV-26-7421 · Artissant-One" (design-system §12). */
export function pageTitle(title?: string | null) {
  return title ? `${title} · ${BRAND}` : BRAND;
}

export const COMMON_COPY = {
  loading: "Chargement…",
  retry: "Réessayer",
  loadError: "Le chargement a échoué. Vérifiez la connexion puis réessayez.",
  back: "Retour",
  moreActions: "Autres actions",
  cancel: "Annuler",
  close: "Fermer",
} as const;
