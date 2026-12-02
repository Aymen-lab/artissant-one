import { useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { BTabs } from "@/shared/bplus";
import { fetchPlatformPayments } from "@/features/subscription/subscription.api";
import { PLATFORM_COPY } from "@/features/subscription/subscription.copy";
import { PaymentsTable } from "./PaymentsTable";

const C = PLATFORM_COPY.payments;
export type PaymentFilter = "pending" | "confirmed" | "all";

export function PlatformPaymentsPage({ filter = "pending" }: { filter?: PaymentFilter }) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ["platform", "payments", filter],
    queryFn: () => fetchPlatformPayments(filter === "all" ? null : filter),
  });
  return (
    <>
      <div className="head">
        <div>
          <h1>{C.title}</h1>
          <p className="sub">{C.sub}</p>
        </div>
      </div>
      <BTabs
        label={C.title}
        items={(["pending", "confirmed", "all"] as const).map((k) => [k, C.filters[k]])}
        value={filter}
        onChange={(k) =>
          nav({ to: "/platform/payments", search: k === "pending" ? {} : { f: k }, replace: true })
        }
      />
      <div style={{ marginTop: 6 }}>
        {isLoading ? (
          <p className="muted">{PLATFORM_COPY.loading}</p>
        ) : error ? (
          <p style={{ color: "var(--late)" }}>{PLATFORM_COPY.loadError}</p>
        ) : (
          <PaymentsTable
            payments={data ?? []}
            showWorkshop
            onChanged={() => void qc.invalidateQueries({ queryKey: ["platform"] })}
            onOpenWorkshop={(id) => nav({ to: "/platform/workshops/$id", params: { id } })}
          />
        )}
      </div>
    </>
  );
}
