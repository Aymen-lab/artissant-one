import * as React from "react";

import { cn } from "@/lib/utils";
import { Cote } from "./cote";

const TND = new Intl.NumberFormat("fr-TN", { minimumFractionDigits: 3, maximumFractionDigits: 3 });

/** An amount in condensed tabular figures with the muted "TND" unit (design-system §4). */
function Amount({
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
      <span className="ms-[0.25em] text-[0.85em] font-medium text-muted-foreground">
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
 * The settlement bar (prototype `.moneybar`): collected (green), pending (amber) and uncovered
 * (grey) as proportional segments of the contract. A rejected instrument has no segment: its
 * amount is uncovered.
 */
export function SettlementLine({ contract, collected, pending, className }: SettlementLineProps) {
  const total = Math.max(contract, 0);
  const c = Math.max(0, Math.min(collected, total));
  const p = Math.max(0, Math.min(pending, total - c));
  const u = Math.max(0, total - c - p);
  return (
    <div aria-hidden="true" className={cn("flex h-2 gap-[3px]", className)}>
      <i className="block min-w-[3px] rounded-[3px] bg-teal" style={{ flex: c || 0.0001 }} />
      <i className="hatch-pending block min-w-[3px] rounded-[3px]" style={{ flex: p || 0.0001 }} />
      <i className="block min-w-[3px] rounded-[3px] bg-[#E5E5E5]" style={{ flex: u || 0.0001 }} />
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
 * Encaissé / En attente / Reste à encaisser / Demandé. Props only; callers pass reconciled figures.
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
      className={cn(
        "grid gap-3.5 rounded-xl border border-line bg-paper p-5 shadow-card",
        className,
      )}
    >
      <div className="grid gap-1">
        <div className="flex items-center justify-between gap-3">
          <h2 id={headingId} className="section-title">
            {title}
          </h2>
          {scope && <Cote>{scope}</Cote>}
        </div>
        <Amount value={contract} className="text-2xl font-bold tracking-[-0.02em]" />
      </div>
      <SettlementLine contract={contract} collected={collected} pending={pending} />
      <dl className="grid grid-cols-[1fr_auto] gap-y-3 text-[13.5px]">
        <dt className="flex items-center gap-2 text-ink-2">
          <span aria-hidden="true" className="size-[7px] rounded-full bg-teal" />
          Encaissé
        </dt>
        <dd className="text-end font-semibold">
          <Amount value={collected} />
        </dd>
        <dt className="flex items-center gap-2 text-ink-2">
          <span aria-hidden="true" className="hatch-pending size-[7px] rounded-full" />
          En attente
        </dt>
        <dd className="text-end font-semibold">
          <Amount value={pending} />
        </dd>
        <dt className="flex items-center gap-2 text-ink-2">
          <span aria-hidden="true" className="size-[7px] rounded-full bg-[#D4D4D4]" />
          Reste à encaisser
        </dt>
        <dd className="text-end font-semibold">
          <Amount value={uncovered} />
        </dd>
        {requested != null && (
          <>
            <dt className="border-t border-line-2 pt-2 text-ink-2">Demandé</dt>
            <dd className="border-t border-line-2 pt-2 text-end font-semibold">
              <Amount value={requested} />
            </dd>
          </>
        )}
      </dl>
    </section>
  );
}
