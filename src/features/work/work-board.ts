import { normalizeWorkStatus } from "@/features/quotes/quote-workflow";
import { NEXT_ACTION_LABEL } from "@/shared/lib/next-action";
import { WORK_COPY } from "./work.copy";

// Pure rules of the Travaux board (prototype sales.js `#/travaux` and data.js nextStep()).

export type WorkStage = "start" | "prod" | "ready" | "planned" | "done" | "invoiced";

export const WORK_COLUMNS: { key: string; label: string; stages: WorkStage[] }[] = [
  { key: "start", label: WORK_COPY.columns.start, stages: ["start"] },
  { key: "prod", label: WORK_COPY.columns.prod, stages: ["prod"] },
  { key: "ready", label: WORK_COPY.columns.ready, stages: ["ready", "planned"] },
  { key: "done", label: WORK_COPY.columns.done, stages: ["done"] },
  { key: "invoiced", label: WORK_COPY.columns.invoiced, stages: ["invoiced"] },
];

/** Board stage of an accepted job; `null` when the job is off the board (cancelled). */
export function workStage(input: {
  workStatus: string | null | undefined;
  fulfilled: boolean;
  invoiceIssued: boolean;
}): WorkStage | null {
  const status = normalizeWorkStatus(input.workStatus);
  if (status === "cancelled") return null;
  if (input.invoiceIssued) return "invoiced";
  if (input.fulfilled || status === "completed") return "done";
  if (status === "installation_scheduled") return "planned";
  if (status === "ready") return "ready";
  if (status === "in_production" || status === "materials_purchase") return "prod";
  return "start";
}

/** Label of the next step shown on the card (prototype D.nextStep for accepted quotes). */
export function workNext(input: {
  stage: WorkStage;
  invoice: { issued: boolean; rest: number } | null;
  advanceRequested: number;
  advanceRecorded: number;
}): string {
  const { stage, invoice } = input;
  if (invoice) {
    if (!invoice.issued) return WORK_COPY.next.issue;
    return invoice.rest > 0.0005 ? WORK_COPY.next.collect : WORK_COPY.next.viewInvoice;
  }
  if (
    stage === "start" &&
    input.advanceRequested > 0 &&
    input.advanceRecorded < input.advanceRequested
  )
    return WORK_COPY.next.advance;
  switch (stage) {
    case "start":
      return NEXT_ACTION_LABEL.start_work;
    case "prod":
      return NEXT_ACTION_LABEL.mark_ready;
    case "ready":
      return NEXT_ACTION_LABEL.plan_installation;
    case "planned":
      return NEXT_ACTION_LABEL.complete_work;
    default:
      return NEXT_ACTION_LABEL.create_invoice;
  }
}

/** Invoiced and fully collected jobs leave the board. */
export function isOnBoard(stage: WorkStage | null, invoice: { rest: number } | null) {
  if (!stage) return false;
  return !(stage === "invoiced" && invoice && invoice.rest <= 0.0005);
}

/** Workspace tab the card opens: money once the work is done, else the work tab. */
export const workTab = (stage: WorkStage) =>
  stage === "done" || stage === "invoiced" ? "finance" : "work";
