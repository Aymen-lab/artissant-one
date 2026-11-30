import * as React from "react";

import { cn } from "@/lib/utils";
import { Cote } from "./cote";

const TND = new Intl.NumberFormat("fr-TN", { minimumFractionDigits: 3, maximumFractionDigits: 3 });

/** An amount in condensed tabular figures with the muted "TND" unit (design-system §4). */
export function Amount({
  value,
  className,
  currency = "TND",
}: {
  value: number;
  className?: string;
  currency?: string;
}) {
  return (
    <span className={cn("money whitespace-nowrap", className)}>
      {TND.format(value)}
      <span className="ms-[0.2em] font-sans text-[0.8em] font-medium text-muted-foreground">
        {currency}
      </span>
    </span>
  );
}

export type SettlementLineProps = {
  contract: number;
  collected: number;
  pending: number;
  className?: string;
};

/**
 * The settlement line: collected (teal solid), pending (amber hatch) and uncovered (outline)
 * against the contract total. A rejected instrument has no segment: its amount is uncovered.
 */
export function SettlementLine({ contract, collected, pending, className }: SettlementLineProps) {
  const total = Math.max(contract, 0);
  const pct = (value: number) =>
    total > 0 ? Math.min(100, Math.max(0, (value / total) * 100)) : 0;
  const c = pct(collected);
  const p = Math.min(pct(pending), 100 - c);
  return (
    <div
      aria-hidden="true"
      className={cn(
        "relative flex h-2.5 rounded-[1px] border border-line-strong bg-paper before:absolute before:-inset-y-[5px] before:-start-px before:border-s-[1.5px] before:border-ink after:absolute after:-inset-y-[5px] after:-end-px after:border-e-[1.5px] after:border-ink",
        className,
      )}
    >
      {c > 0 && <span className="bg-teal" style={{ width: `${c}%` }} />}
      {p > 0 && <span className="hatch-pending" style={{ width: `${p}%` }} />}
    </div>
  );
}

export type MoneyCardProps = {
  /** Contract total TTC. */
  contract: number;
  collected: number;
  pending: number;
  uncovered: number;
  /** Advance or balance requested from the customer, when there is a request. */
  requested?: number | null;
  title?: string;
  /** Scope of the contract figure for the cote (e.g. "Contrat TTC · DEV-26-0418"). */
  scope?: string;
  className?: string;
};

/**
 * One money card (design-system §8, FR-039): contract with its cote, the settlement line and
 * Encaissé / En attente / Non couvert / Demandé. Props only; callers pass reconciled figures.
 */
export function MoneyCard({
  contract,
  collected,
  pending,
  uncovered,
  requested,
  title = "Contrat",
  scope,
  className,
}: MoneyCardProps) {
  const headingId = React.useId();
  return (
    <section
      aria-labelledby={headingId}
      className={cn("grid gap-3.5 rounded-sm border-[1.5px] border-ink bg-paper p-4", className)}
    >
      <div className="grid gap-1">
        <h2 id={headingId} className="section-title">
          {title}
        </h2>
        <Amount value={contract} className="text-[clamp(24px,7.5vw,30px)] leading-[34px]" />
        {scope && <Cote>{scope}</Cote>}
      </div>
      <SettlementLine contract={contract} collected={collected} pending={pending} />
      <dl className="grid grid-cols-[1fr_auto] gap-y-2 text-sm">
        <dt className="flex items-center gap-2">
          <span aria-hidden="true" className="size-2.5 rounded-[1px] bg-teal" />
          Encaissé
        </dt>
        <dd className="text-end">
          <Amount value={collected} className="text-base" />
        </dd>
        <dt className="flex items-center gap-2">
          <span aria-hidden="true" className="hatch-pending size-2.5 rounded-[1px]" />
          En attente
        </dt>
        <dd className="text-end">
          <Amount value={pending} className="text-base" />
        </dd>
        <dt className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="size-2.5 rounded-[1px] border border-line-strong bg-paper"
          />
          Non couvert
        </dt>
        <dd className="text-end">
          <Amount value={uncovered} className="text-base" />
        </dd>
        {requested != null && (
          <>
            <dt className="border-t border-line pt-2">Demandé</dt>
            <dd className="border-t border-line pt-2 text-end">
              <Amount value={requested} className="text-base" />
            </dd>
          </>
        )}
      </dl>
    </section>
  );
}
