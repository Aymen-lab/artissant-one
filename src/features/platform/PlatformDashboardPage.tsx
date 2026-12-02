import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Info } from "lucide-react";

import { Kpi } from "@/shared/bplus";
import { tnDateTime } from "@/shared/lib/format";
import { fetchPlatformDashboard } from "@/features/subscription/subscription.api";
import { PLATFORM_COPY } from "@/features/subscription/subscription.copy";
import { amount } from "./platform.helpers";

const C = PLATFORM_COPY.dashboard;

/** Platform metrics (definitions: decision D15.9). Every figure comes from platform_dashboard(). */
export function PlatformDashboardPage() {
  const {
    data: d,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ["platform", "dashboard"],
    queryFn: fetchPlatformDashboard,
  });
  if (isLoading) return <p className="muted">{PLATFORM_COPY.loading}</p>;
  if (error || !d)
    return (
      <div className="banner fault" role="alert">
        <Info className="i" aria-hidden="true" />
        <div className="grow">{PLATFORM_COPY.loadError}</div>
        <button type="button" className="btn" onClick={() => refetch()}>
          {PLATFORM_COPY.retry}
        </button>
      </div>
    );
  const conversion =
    d.trials_ended > 0 ? Math.round((d.trials_converted / d.trials_ended) * 100) : null;
  return (
    <>
      <div className="head">
        <div>
          <h1>{C.title}</h1>
          <p className="sub">{C.sub(tnDateTime(d.as_of))}</p>
        </div>
        {d.pending_payments > 0 && (
          <div className="head-actions">
            <Link className="btn btn-dark" to="/platform/payments">
              {`${C.pending} · ${d.pending_payments}`}
            </Link>
          </div>
        )}
      </div>
      <section className="kpis" aria-label={C.title}>
        <Kpi label={C.mrr} value={amount(d.mrr, d.currency)} color="var(--in)" />
        <Kpi label={C.arr} value={amount(d.arr, d.currency)} color="var(--in)" />
        <Kpi
          label={C.collectedMonth}
          value={amount(d.collected_month, d.currency)}
          color="var(--info)"
        />
        <Kpi
          label={C.conversion}
          value={conversion == null ? "—" : `${conversion} %`}
          color="var(--muted-foreground)"
          sub={
            conversion == null
              ? C.noConversion
              : C.conversionSub(d.trials_converted, d.trials_ended)
          }
        />
      </section>
      <section className="kpis" aria-label={PLATFORM_COPY.nav.workshops}>
        <Kpi label={C.workshops} value={d.workshops} color="var(--ink)" />
        <Kpi
          label={C.active}
          value={d.active}
          color="var(--in)"
          sub={d.past_due ? `+ ${d.past_due} en délai de grâce` : undefined}
        />
        <Kpi
          label={C.trialing}
          value={d.trialing}
          color="var(--info)"
          sub={`${d.trials_ending_14d} · ${C.trialsEnding.toLowerCase()}`}
        />
        <Kpi
          label={C.pending}
          value={d.pending_payments}
          color="var(--amber)"
          sub={d.pending_payments ? amount(d.pending_amount, d.currency) : undefined}
        />
      </section>
      <section className="kpis" aria-label={C.expired}>
        <Kpi
          label={C.expired}
          value={d.expired + d.cancelled}
          color="var(--late)"
          sub={d.cancelled ? `dont ${d.cancelled} résiliés` : undefined}
        />
        <Kpi label={C.suspended} value={d.suspended} color="var(--late)" />
        <Kpi label={C.complimentary} value={d.complimentary} color="var(--muted-foreground)" />
        <Kpi
          label={C.collectedTotal}
          value={amount(d.collected_total, d.currency)}
          color="var(--info)"
        />
      </section>
      <p className="hint" style={{ marginTop: 16, maxWidth: 820 }}>
        {C.definitions}
      </p>
    </>
  );
}
