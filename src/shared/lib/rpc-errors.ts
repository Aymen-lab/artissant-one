// Maps the stable RPC error codes (contracts/rpc-contracts.md, DETAIL) to French messages (T027).
// Business rules stay in the database; this only explains a refusal to the user.
type RpcErrorLike = { code?: string; details?: string | null; message?: string } | null | undefined;

const MESSAGES: Record<string, string> = {
  forbidden_role: "Votre rôle ne permet pas cette action.",
  not_found: "Élément introuvable. Il a peut-être été supprimé ou appartient à un autre atelier.",
  invalid_state: "Cette action n'est pas possible dans l'état actuel du document.",
  invalid_vat_rate: "Le taux de TVA doit être renseigné et compris entre 0 et 100.",
  invalid_dimensions: "Les dimensions saisies ne sont pas valides pour cette unité.",
  amount_exceeds_remaining: "Le montant dépasse le reste à couvrir.",
  payment_not_pending: "Ce paiement n'est plus en attente.",
  payment_not_collected: "Ce paiement n'est pas encaissé.",
  payment_not_rejected: "Ce paiement n'est pas rejeté.",
  already_handled: "Cette action a déjà été traitée.",
  collection_not_revertible:
    "Seul l'encaissement d'un chèque ou d'une traite confirmé par erreur peut être annulé.",
  allocated_to_issued_invoice:
    "Cet acompte est déjà déduit d'une facture émise : utilisez « Corriger ».",
  payment_corrected: "Ce paiement a déjà été corrigé : son encaissement ne peut plus être annulé.",
  invoice_exists: "Une facture existe déjà pour ce devis.",
  amendment_unresolved: "Un avenant attend encore la réponse du client.",
  fiscal_not_ready: "Les informations fiscales de l'atelier sont incomplètes.",
  issued_document_immutable: "Un document émis ne peut plus être modifié.",
  subscription_inactive:
    "Votre abonnement n'est plus actif. Vos données restent consultables ; activez votre abonnement pour reprendre les opérations.",
  subscription_suspended:
    "L'accès de votre atelier est suspendu. Vos données restent consultables ; contactez le support Artissant-One.",
  payment_request_pending: "Un paiement déclaré attend déjà la confirmation d'Artissant-One.",
  promotion_invalid: "Ce code n'est pas valable.",
  promotion_exhausted: "Cette offre n'est plus disponible.",
  promotion_already_applied: "Une offre est déjà appliquée à votre abonnement.",
  mfa_required: "Validez la vérification en deux étapes pour continuer.",
  reason_required: "Indiquez le motif de cette action.",
};

const SQLSTATE_MESSAGES: Record<string, string> = {
  "42501": MESSAGES.forbidden_role,
  P0002: MESSAGES.not_found,
  "55000": MESSAGES.invalid_state,
  "23505": "Cet élément existe déjà.",
};

const looksFrench = (text: string | undefined) => !!text && /[éèêàâçùûôî]/i.test(text);

function rpcErrorCode(error: RpcErrorLike): string | null {
  const detail = error?.details?.trim();
  if (detail && detail in MESSAGES) return detail;
  return null;
}

/** French message for a Supabase/PostgREST error. Database messages written in French are kept. */
export function rpcErrorMessage(
  error: unknown,
  fallback = "L'opération a échoué. Réessayez.",
): string {
  const e = error as RpcErrorLike;
  const code = rpcErrorCode(e);
  // The Phase 1+ RPCs raise a precise French message; older ones raise English text.
  if (code) return looksFrench(e?.message) ? (e?.message as string) : MESSAGES[code];
  if (e?.code && SQLSTATE_MESSAGES[e.code]) return SQLSTATE_MESSAGES[e.code];
  if (error instanceof Error && looksFrench(error.message)) return error.message;
  return fallback;
}

/** Rethrows a Supabase error as an Error carrying the French message and the original as `cause`. */
export function throwRpcError(error: unknown): never {
  throw new Error(rpcErrorMessage(error), { cause: error });
}
