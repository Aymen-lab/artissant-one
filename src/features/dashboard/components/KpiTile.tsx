import { Link } from "@tanstack/react-router";
import { Skeleton } from "@/components/ui/skeleton";
import { Cote } from "@/components/ui/cote";
import { Amount } from "@/components/ui/money-card";
import { cn } from "@/lib/utils";

export type KpiTileProps = {
  label: string;
  /** A count, or an amount in TND when `money` is set. */
  value: number;
  money?: boolean;
  /** What the figure measures (design-system §7, cote use 2). */
  scope: string;
  to: "/quotes" | "/invoices" | "/follow-ups";
  loading?: boolean;
  /** Desktop-only figure: phones show the money tiles and go straight to the actions. */
  desktopOnly?: boolean;
};

/** One measured cell of the KPI strip: label, figure and its scope cote. */
export function KpiTile({ label, value, money, scope, to, loading, desktopOnly }: KpiTileProps) {
  return (
    <Link
      to={to}
      className={cn(
        "grid content-start gap-0.5 px-3 py-2.5 text-ink hover:bg-row-hover md:gap-1.5 md:px-[18px] md:py-3.5",
        desktopOnly && "max-md:hidden",
      )}
    >
      <span className="text-xs font-medium leading-4 text-muted-foreground md:text-[13px] md:leading-[18px]">
        {label}
      </span>
      {loading ? (
        <Skeleton className="h-7 w-24 md:h-9" />
      ) : money ? (
        <Amount
          value={value}
          className="text-[clamp(20px,6.2vw,26px)] leading-[1.2] md:text-[32px] md:leading-9"
        />
      ) : (
        <span className="money text-[clamp(20px,6.2vw,26px)] leading-[1.2] md:text-[32px] md:leading-9">
          {value}
        </span>
      )}
      <Cote align="start" className="truncate">
        {scope}
      </Cote>
    </Link>
  );
}
