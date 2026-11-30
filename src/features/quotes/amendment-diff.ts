// Full-scope amendment diff (FR-044–FR-046, T077). An amendment is an editable copy of the complete
// current agreed scope; each copied line keeps `sourceLineId` pointing at the agreed line it came from.
import { calcQuoteTotals, subtractTnd, type LineInput } from "@/shared/lib/money";

export type ScopeLine = LineInput & {
  id: string;
  /** Agreed line this amendment line was copied from; null for an added line. */
  sourceLineId?: string | null;
  description?: string | null;
};

export type ScopeTotals = {
  discount?: number;
  transport?: number;
  installation?: number;
  taxRate: number;
};

export type LineChange = { field: keyof ScopeLine; from: unknown; to: unknown };

export type AmendmentDiff = {
  added: ScopeLine[];
  removed: ScopeLine[];
  changed: { before: ScopeLine; after: ScopeLine; changes: LineChange[] }[];
  unchanged: ScopeLine[];
  previousTotal: number;
  resultingTotal: number;
  /** Net TTC delta: resulting total − previous total. */
  deltaTtc: number;
};

const COMPARED: (keyof ScopeLine)[] = [
  "unit",
  "widthMm",
  "heightMm",
  "lengthMm",
  "quantity",
  "unitPrice",
  "description",
];

const same = (a: unknown, b: unknown) => {
  const empty = (value: unknown) => value === null || value === undefined || value === "";
  if (empty(a) && empty(b)) return true;
  if (typeof a === "number" || typeof b === "number" || /^-?\d/.test(String(a)))
    return Number(a) === Number(b);
  return String(a).trim() === String(b).trim();
};

export function diffAmendment(input: {
  agreed: ScopeLine[];
  agreedTotals: ScopeTotals;
  proposed: ScopeLine[];
  proposedTotals: ScopeTotals;
}): AmendmentDiff {
  const proposedBySource = new Map(
    input.proposed
      .filter((line) => line.sourceLineId)
      .map((line) => [line.sourceLineId as string, line]),
  );
  const added = input.proposed.filter((line) => !line.sourceLineId);
  const removed: ScopeLine[] = [];
  const changed: AmendmentDiff["changed"] = [];
  const unchanged: ScopeLine[] = [];

  for (const before of input.agreed) {
    const after = proposedBySource.get(before.id);
    if (!after) {
      removed.push(before);
      continue;
    }
    const changes = COMPARED.filter((field) => !same(before[field], after[field])).map((field) => ({
      field,
      from: before[field],
      to: after[field],
    }));
    if (changes.length) changed.push({ before, after, changes });
    else unchanged.push(before);
  }

  const previousTotal = calcQuoteTotals({ lines: input.agreed, ...input.agreedTotals }).total;
  const resultingTotal = calcQuoteTotals({ lines: input.proposed, ...input.proposedTotals }).total;
  return {
    added,
    removed,
    changed,
    unchanged,
    previousTotal,
    resultingTotal,
    deltaTtc: subtractTnd(resultingTotal, previousTotal),
  };
}

/**
 * FR-046: the current contract is the accepted base plus accepted amendment deltas in sequence. Only
 * accepted amendments count; draft, offered, rejected and withdrawn ones have no financial effect.
 */
export function currentContractAmount(
  baseTotal: number,
  amendments: {
    status: "draft" | "offered" | "accepted" | "rejected" | "withdrawn";
    deltaTtc: number;
  }[],
): number {
  return amendments
    .filter((amendment) => amendment.status === "accepted")
    .reduce((total, amendment) => subtractTnd(total, -amendment.deltaTtc), baseTotal);
}
