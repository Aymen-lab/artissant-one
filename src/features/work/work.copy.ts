// Travaux board strings (R-20), wording from the prototype (design/full-ui/sales.js `#/travaux`).
export const WORK_COPY = {
  title: "Travaux",
  sub: "Les devis acceptés, de la production à l'encaissement.",
  columns: {
    start: "À démarrer",
    prod: "En production",
    ready: "Prêt / pose prévue",
    done: "Réalisé · à facturer",
    invoiced: "Facturé · à encaisser",
  },
  nothing: "Rien ici.",
  pose: (date: string) => `Pose ${date}`,
  fulfilled: { pickup: "Retiré", delivery: "Livré", installation: "Posé" },
  amendmentPending: "Avenant en attente",
  next: {
    issue: "Émettre la facture",
    collect: "Encaisser",
    viewInvoice: "Voir la facture",
    advance: "Enregistrer un acompte",
  },
  legend: { collected: "Encaissé", pending: "En attente", uncovered: "Reste à encaisser" },
  loading: "Chargement…",
  loadError: "Le chargement a échoué. Vérifiez la connexion puis réessayez.",
} as const;
