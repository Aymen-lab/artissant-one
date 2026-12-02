import { useState } from "react";
import { Check, RotateCcw, X } from "lucide-react";

import { StateChip } from "@/components/ui/state-chip";
import { Kebab, type KebabItem } from "@/shared/bplus";
import { tnDate } from "@/shared/lib/format";
import { SUBSCRIPTION_PAYMENT_STATE, stateToken } from "@/shared/lib/state-tokens";
import {
  platformConfirmPayment,
  platformRejectPayment,
  platformReversePayment,
  type PlatformPayment,
} from "@/features/subscription/subscription.api";
import {
  INTERVAL_LABEL,
  METHOD_LABEL,
  PLATFORM_COPY,
} from "@/features/subscription/subscription.copy";
import { ActionDrawer } from "./ActionDrawer";
import { amount } from "./platform.helpers";

const C = PLATFORM_COPY.payments;

type Pending = { kind: "confirm" | "reject" | "reverse"; payment: PlatformPayment } | null;

/** Subscription payments table with the operator actions (confirm, reject, reverse). */
export function PaymentsTable({
  payments,
  showWorkshop,
  onChanged,
  emptyText = C.empty,
  onOpenWorkshop,
}: {
  payments: PlatformPayment[];
  showWorkshop?: boolean;
  onChanged: () => void;
  emptyText?: string;
  onOpenWorkshop?: (companyId: string) => void;
}) {
  const [pending, setPending] = useState<Pending>(null);
  const [note, setNote] = useState("");
  const latestConfirmed = new Map<string, string>();
  for (const p of payments)
    if (p.status === "confirmed" && p.confirmed_at) {
      const prev = payments.find((x) => x.id === latestConfirmed.get(p.company_id));
      if (!prev || (prev.confirmed_at ?? "") < p.confirmed_at)
        latestConfirmed.set(p.company_id, p.id);
    }
  const items = (p: PlatformPayment): KebabItem[] =>
    p.status === "pending"
      ? [
          {
            label: C.confirm,
            icon: Check,
            onSelect: () => setPending({ kind: "confirm", payment: p }),
          },
          {
            label: C.reject,
            icon: X,
            danger: true,
            onSelect: () => setPending({ kind: "reject", payment: p }),
          },
        ]
      : p.status === "confirmed" && latestConfirmed.get(p.company_id) === p.id
        ? [
            {
              label: C.reverse,
              icon: RotateCcw,
              danger: true,
              onSelect: () => setPending({ kind: "reverse", payment: p }),
            },
          ]
        : [];
  const cols = showWorkshop ? 7 : 6;
  return (
    <>
      <table className="tbl">
        <thead>
          <tr>
            {showWorkshop && <th>{C.cols.workshop}</th>}
            <th className="m-hide">{C.cols.date}</th>
            <th className="m-hide">{C.cols.period}</th>
            <th className="r">{C.cols.amount}</th>
            <th className="m-hide">{C.cols.method}</th>
            <th>{C.cols.state}</th>
            <th aria-label="Actions" />
          </tr>
        </thead>
        <tbody>
          {payments.length === 0 ? (
            <tr>
              <td colSpan={cols} className="empty">
                {emptyText}
              </td>
            </tr>
          ) : (
            payments.map((p) => (
              <tr key={p.id}>
                {showWorkshop && (
                  <td>
                    {onOpenWorkshop ? (
                      <button
                        type="button"
                        className="link"
                        style={{ all: "unset", cursor: "pointer", fontWeight: 550 }}
                        onClick={() => onOpenWorkshop(p.company_id)}
                      >
                        {p.company_name}
                      </button>
                    ) : (
                      p.company_name
                    )}
                    <small className="m-only m-sub">{tnDate(p.requested_at)}</small>
                  </td>
                )}
                <td className="m-hide doc">{tnDate(p.requested_at)}</td>
                <td className="m-hide doc">
                  {p.period_start
                    ? `${tnDate(p.period_start)} → ${tnDate(p.period_end)}`
                    : INTERVAL_LABEL[p.billing_interval]}
                </td>
                <td className="r num">{amount(p.amount, p.currency)}</td>
                <td className="m-hide">
                  {METHOD_LABEL[p.method]}
                  {p.reference && (
                    <small className="muted" style={{ display: "block" }}>
                      {p.reference}
                    </small>
                  )}
                </td>
                <td>
                  <StateChip state={stateToken(SUBSCRIPTION_PAYMENT_STATE, p.status)} />
                  {p.status_reason && (
                    <small className="muted" style={{ display: "block" }}>
                      {p.status_reason}
                    </small>
                  )}
                </td>
                <td className="r">
                  <Kebab items={items(p)} />
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
      {pending && (
        <ActionDrawer
          key={`${pending.kind}-${pending.payment.id}`}
          open
          onOpenChange={(o) => {
            if (!o) {
              setPending(null);
              setNote("");
            }
          }}
          title={
            pending.kind === "confirm"
              ? C.confirm
              : pending.kind === "reject"
                ? C.reject
                : C.reverse
          }
          lead={
            pending.kind === "confirm"
              ? C.confirmLead(
                  amount(pending.payment.amount, pending.payment.currency),
                  pending.payment.company_name ?? "",
                )
              : pending.kind === "reject"
                ? C.rejectLead
                : C.reverseLead
          }
          reasonRequired={pending.kind !== "confirm"}
          danger={pending.kind !== "confirm"}
          onSubmit={(reason) =>
            pending.kind === "confirm"
              ? platformConfirmPayment(pending.payment.id, note)
              : pending.kind === "reject"
                ? platformRejectPayment(pending.payment.id, reason)
                : platformReversePayment(pending.payment.id, reason)
          }
          onDone={onChanged}
        >
          {pending.kind === "confirm" && (
            <div className="field">
              <label htmlFor="confirmNote">{C.note}</label>
              <input
                id="confirmNote"
                className="inp"
                value={note}
                maxLength={1000}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
          )}
        </ActionDrawer>
      )}
    </>
  );
}
