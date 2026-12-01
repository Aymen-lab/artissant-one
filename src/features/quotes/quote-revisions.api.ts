// Offer, revise, accept and reject quotes through the revision RPCs (T057; contracts/rpc-contracts.md Phase 3).
// Business rules stay in the database; this module only shapes calls and results for the screens.
import { supabase } from "@/integrations/supabase/client";
import { sqlNull } from "@/integrations/supabase/rpc-args";
import type { Database } from "@/integrations/supabase/types";
import type {
  AcceptanceMethod,
  CommunicationMethod,
  QuoteRevisionSnapshot,
  QuoteRevisionStatus,
} from "./quote.types";

type RevisionRow = Database["public"]["Tables"]["quote_revisions"]["Row"];
type AcceptanceRow = Database["public"]["Tables"]["quote_acceptances"]["Row"];

export type QuoteRevision = Omit<RevisionRow, "snapshot" | "status"> & {
  status: QuoteRevisionStatus;
  snapshot: QuoteRevisionSnapshot;
};

export type QuoteAcceptance = Omit<AcceptanceRow, "method"> & {
  method: AcceptanceMethod | "legacy";
};

/** Stable refusal codes of these RPCs (DETAIL), for the sheets to react to. */
export type QuoteRevisionErrorCode =
  | "forbidden_role"
  | "not_found"
  | "invalid_state"
  | "quote_not_offered"
  | "quote_expired_requires_reconfirmation"
  | "terms_changed_requires_revision";

/** Keeps the French database message and the DETAIL code (e.g. to open the reconfirmation block). */
export class QuoteRevisionError extends Error {
  constructor(
    message: string,
    readonly code: QuoteRevisionErrorCode | null,
    readonly original?: unknown,
  ) {
    super(message);
    this.name = "QuoteRevisionError";
  }
}

function raise(error: { message?: string; details?: string | null; code?: string }): never {
  const code = (error.details?.trim() || null) as QuoteRevisionErrorCode | null;
  throw new QuoteRevisionError(
    error.message || "L'opération a échoué. Réessayez.",
    code ?? (error.code === "P0002" ? "not_found" : null),
    error,
  );
}

/**
 * Record that revision n was communicated (FR-026, FR-027) and freeze it. Call it only from the explicit
 * "Avez-vous envoyé R{n} ?" confirmation, never when opening WhatsApp or printing.
 */
export async function offerQuoteRevision(params: {
  quoteId: string;
  method: CommunicationMethod;
  /** Business date (yyyy-mm-dd), today or earlier. */
  communicatedOn: string;
}): Promise<QuoteRevision> {
  const { data, error } = await supabase.rpc("offer_quote_revision", {
    p_quote_id: params.quoteId,
    p_method: params.method,
    p_communicated_on: params.communicatedOn,
  });
  if (error) raise(error);
  return data as unknown as QuoteRevision;
}

/** Reopen an offered or rejected quote as draft n+1; the offered revision stays reproducible (FR-028). */
export async function startQuoteRevision(quoteId: string): Promise<{ id: string; status: string }> {
  const { data, error } = await supabase.rpc("start_quote_revision", { p_quote_id: quoteId });
  if (error) raise(error);
  return { id: data!.id, status: data!.status };
}

/**
 * Record the customer's acceptance of the current offered revision (FR-029–FR-033). The recording user and
 * time are set by the database. When the offer has expired, pass the reconfirmation date and method;
 * otherwise the call fails with `quote_expired_requires_reconfirmation`.
 */
export async function recordQuoteAcceptance(params: {
  revisionId: string;
  /** Defaults to today; may be in the past, never before the offer. */
  acceptanceDate?: string | null;
  method: AcceptanceMethod;
  acceptingPerson: string;
  notes?: string | null;
  /** Path returned by uploadAcceptanceEvidence(). */
  evidencePath?: string | null;
  reconfirmedOn?: string | null;
  reconfirmationMethod?: AcceptanceMethod | null;
}): Promise<QuoteAcceptance> {
  const { data, error } = await supabase.rpc("record_quote_acceptance", {
    p_revision_id: params.revisionId,
    p_acceptance_date: sqlNull(params.acceptanceDate),
    p_method: params.method,
    p_accepting_person: params.acceptingPerson,
    p_notes: sqlNull(params.notes?.trim() || null),
    p_evidence_path: sqlNull(params.evidencePath),
    p_reconfirmed_on: sqlNull(params.reconfirmedOn),
    p_reconfirmation_method: sqlNull(params.reconfirmationMethod),
  });
  if (error) raise(error);
  return data as unknown as QuoteAcceptance;
}

/** Record that the customer declined the current offered revision. */
export async function recordQuoteRejection(params: {
  revisionId: string;
  reason?: string | null;
}): Promise<QuoteRevision> {
  const { data, error } = await supabase.rpc("record_quote_rejection", {
    p_revision_id: params.revisionId,
    p_reason: sqlNull(params.reason?.trim() || null),
  });
  if (error) raise(error);
  return data as unknown as QuoteRevision;
}

/** Every revision of a quote, oldest first, with the acceptance of the accepted one. */
export async function fetchQuoteRevisionHistory(quoteId: string): Promise<{
  revisions: QuoteRevision[];
  acceptance: QuoteAcceptance | null;
  nextRevisionNo: number;
}> {
  const [revisionsRes, acceptanceRes] = await Promise.all([
    supabase.from("quote_revisions").select("*").eq("quote_id", quoteId).order("revision_no"),
    supabase.from("quote_acceptances").select("*").eq("quote_id", quoteId).maybeSingle(),
  ]);
  if (revisionsRes.error) throw revisionsRes.error;
  if (acceptanceRes.error) throw acceptanceRes.error;
  const revisions = (revisionsRes.data ?? []) as unknown as QuoteRevision[];
  return {
    revisions,
    acceptance: (acceptanceRes.data as QuoteAcceptance | null) ?? null,
    // Number shown on a draft ("R{n}") and in the send confirmation.
    nextRevisionNo: (revisions.at(-1)?.revision_no ?? 0) + 1,
  };
}

export const ACCEPTANCE_EVIDENCE_BUCKET = "acceptance-evidence";

/** Status and frozen letterhead (set once offered or accepted) of one revision. */
export async function fetchRevisionLayout(
  revisionId: string,
): Promise<{ status: string; layout_snapshot: unknown } | null> {
  const { data, error } = await supabase
    .from("quote_revisions")
    .select("status, layout_snapshot")
    .eq("id", revisionId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * Upload an optional acceptance photo or PDF (≤ 10 MB; jpeg, png, webp, heic or pdf) into the company
 * folder and return the path to pass as `evidencePath`. Storage policies scope the folder to the company.
 */
export async function uploadAcceptanceEvidence(params: {
  companyId: string;
  quoteId: string;
  file: File;
}): Promise<string> {
  const safeName = params.file.name.replace(/[^\w.-]+/g, "_").slice(-80) || "preuve";
  const path = `${params.companyId}/${params.quoteId}/${crypto.randomUUID()}-${safeName}`;
  const { error } = await supabase.storage
    .from(ACCEPTANCE_EVIDENCE_BUCKET)
    .upload(path, params.file, { contentType: params.file.type || undefined, upsert: false });
  if (error)
    throw new QuoteRevisionError("Le justificatif n'a pas pu être envoyé. Réessayez.", null, error);
  return path;
}

/** Short-lived link to view an evidence file. */
export async function acceptanceEvidenceUrl(path: string, expiresInSeconds = 300): Promise<string> {
  const { data, error } = await supabase.storage
    .from(ACCEPTANCE_EVIDENCE_BUCKET)
    .createSignedUrl(path, expiresInSeconds);
  if (error || !data) throw new QuoteRevisionError("Justificatif introuvable.", "not_found", error);
  return data.signedUrl;
}
