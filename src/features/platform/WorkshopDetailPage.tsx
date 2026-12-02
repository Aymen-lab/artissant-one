import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Info } from "lucide-react";
import { toast } from "sonner";

import { StateChip } from "@/components/ui/state-chip";
import { tnDate, tnDateTime } from "@/shared/lib/format";
import { SUBSCRIPTION_STATE, stateToken } from "@/shared/lib/state-tokens";
import {
  fetchPlatformConfig,
  fetchPlatformWorkshop,
  platformAddNote,
  platformChangePlan,
  platformExtendTrial,
  platformRecordPayment,
  platformSetCancellation,
  platformSetComplimentary,
  platformSetPrice,
  platformSetSuspension,
  type BillingInterval,
  type PlatformWorkshop,
  type SubscriptionPaymentMethod,
} from "@/features/subscription/subscription.api";
import {
  AUDIT_ACTION_LABEL,
  INTERVAL_LABEL,
  INTERVAL_PER,
  METHOD_LABEL,
  PLATFORM_COPY,
} from "@/features/subscription/subscription.copy";
import { ActionDrawer } from "./ActionDrawer";
import { amount, endOfTunisDay, parseAmount, tunisToday } from "./platform.helpers";
import { PaymentsTable } from "./PaymentsTable";

const C = PLATFORM_COPY.workshop;
const P = PLATFORM_COPY.payments;

type Action =
  | "trial"
  | "complimentary"
  | "price"
  | "plan"
  | "suspension"
  | "cancellation"
  | "payment"
  | null;

export function WorkshopDetailPage({ id }: { id: string }) {
  const qc = useQueryClient();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["platform", "workshop", id],
    queryFn: () => fetchPlatformWorkshop(id),
  });
  const [action, setAction] = useState<Action>(null);
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["platform"] });
  };

  if (isLoading) return <p className="muted">{PLATFORM_COPY.loading}</p>;
  if (error || !data)
    return (
      <div className="banner fault" role="alert">
        <Info className="i" aria-hidden="true" />
        <div className="grow">{PLATFORM_COPY.loadError}</div>
        <button type="button" className="btn" onClick={() => refetch()}>
          {PLATFORM_COPY.retry}
        </button>
      </div>
    );

  const { company: co, subscription: s } = data;
  const paid = !!s.paid_through;
  const buttons: [Exclude<Action, null>, string, boolean?][] = [
    ["payment", C.record],
    ...(!paid ? ([["trial", C.extendTrial]] as [Exclude<Action, null>, string][]) : []),
    ["complimentary", s.complimentary ? C.endComplimentary : C.grantComplimentary],
    ["price", C.price],
    ["plan", C.plan],
    ["cancellation", s.cancelled_at ? C.resumeSub : C.cancelSub, true],
    ["suspension", s.suspended_at ? C.restore : C.suspend, !s.suspended_at],
  ];

  return (
    <>
      <Link
        className="link"
        to="/platform/workshops"
        style={{ display: "inline-flex", gap: 6, alignItems: "center" }}
      >
        <ArrowLeft className="i" aria-hidden="true" />
        {C.back}
      </Link>
      <div className="head" style={{ marginTop: 8 }}>
        <div>
          <h1>{co.name}</h1>
          <p className="sub">
            <StateChip state={stateToken(SUBSCRIPTION_STATE, s.status)} /> · {s.plan_name}
          </p>
        </div>
      </div>
      <div className="grid-2">
        <div className="stack">
          <div className="mcard card-pad">
            <h2 style={{ marginBottom: 10 }}>{C.subscription}</h2>
            <SubscriptionTerms data={data} />
          </div>
          <div className="mcard card-pad">
            <h2 style={{ marginBottom: 10 }}>{C.payments}</h2>
            <PaymentsTable
              payments={data.payments.map((p) => ({ ...p, company_name: co.name }))}
              onChanged={refresh}
              emptyText={C.noPayments}
            />
          </div>
          <div className="mcard card-pad">
            <h2 style={{ marginBottom: 10 }}>{C.history}</h2>
            <History data={data} />
          </div>
        </div>
        <div className="stack">
          <div className="mcard card-pad">
            <h2 style={{ marginBottom: 12 }}>{C.actions}</h2>
            <div className="stack" style={{ gap: 8 }}>
              {buttons.map(([key, label, danger]) => (
                <button
                  key={key}
                  type="button"
                  className={key === "payment" ? "btn btn-dark" : danger ? "btn btn-danger" : "btn"}
                  onClick={() => setAction(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="mcard card-pad">
            <h2 style={{ marginBottom: 10 }}>{C.contact}</h2>
            <dl className="dl">
              <div>
                <dt>{C.owner}</dt>
                <dd>{co.owner_email ?? "—"}</dd>
              </div>
              {co.email && (
                <div>
                  <dt>E-mail</dt>
                  <dd style={{ overflowWrap: "anywhere", textAlign: "end" }}>{co.email}</dd>
                </div>
              )}
              {co.phone && (
                <div>
                  <dt>Téléphone</dt>
                  <dd>{co.phone}</dd>
                </div>
              )}
              <div>
                <dt>{C.members}</dt>
                <dd className="num">{co.members}</dd>
              </div>
              <div>
                <dt>{C.registered}</dt>
                <dd>{tnDate(co.registered_at)}</dd>
              </div>
            </dl>
          </div>
          <Notes data={data} onAdded={refresh} />
        </div>
      </div>
      {action && (
        <ActionFor
          key={action}
          action={action}
          data={data}
          onClose={() => setAction(null)}
          onDone={refresh}
        />
      )}
    </>
  );
}

function SubscriptionTerms({ data }: { data: PlatformWorkshop }) {
  const s = data.subscription;
  const rows: [string, string][] = [
    [C.planLabel, s.plan_name],
    [
      "Prix convenu",
      `${amount(s.agreed_monthly_price, s.currency)} ${INTERVAL_PER.month} · ${amount(s.agreed_annual_price, s.currency)} ${INTERVAL_PER.year}${s.price_overridden ? ` (${C.overridden})` : ""}`,
    ],
  ];
  if (s.trial_ends_at) rows.push(["Fin de l'essai", tnDateTime(s.trial_ends_at)]);
  if (s.paid_through) rows.push(["Payé jusqu'au", tnDateTime(s.paid_through)]);
  if (s.billing_interval) rows.push(["Périodicité", INTERVAL_LABEL[s.billing_interval]]);
  rows.push(["Délai de grâce", C.gracePaid(s.paid_grace_days)]);
  if (s.complimentary)
    rows.push([
      C.complimentary,
      `${s.complimentary_until ? `jusqu'au ${tnDate(s.complimentary_until)}` : "sans échéance"} · ${s.complimentary_reason ?? ""}`,
    ]);
  if (data.promotion) rows.push(["Offre", `${data.promotion.name} (${data.promotion.code})`]);
  if (s.cancelled_at)
    rows.push([C.cancelledOn, `${tnDate(s.cancelled_at)} · ${s.cancel_reason ?? ""}`]);
  if (s.suspended_at)
    rows.push([C.suspendedOn, `${tnDate(s.suspended_at)} · ${s.suspended_reason ?? ""}`]);
  return (
    <dl className="dl">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd style={{ textAlign: "end" }}>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function History({ data }: { data: PlatformWorkshop }) {
  if (!data.events.length) return <p className="muted">{C.noHistory}</p>;
  return (
    <ul style={{ margin: 0, padding: 0, listStyle: "none" }}>
      {data.events.map((e) => (
        <li key={e.id} style={{ padding: "8px 0", borderBottom: "1px solid var(--line)" }}>
          <b>{AUDIT_ACTION_LABEL[e.action] ?? e.action}</b>
          <small className="muted" style={{ display: "block" }}>
            {tnDateTime(e.occurred_at)} · {e.actor_email ?? PLATFORM_COPY.audit.system}
            {e.reason ? ` · ${e.reason}` : ""}
          </small>
        </li>
      ))}
    </ul>
  );
}

function Notes({ data, onAdded }: { data: PlatformWorkshop; onAdded: () => void }) {
  const [body, setBody] = useState("");
  const add = useMutation({
    mutationFn: () => platformAddNote(data.company.id, body),
    onSuccess: () => {
      setBody("");
      onAdded();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <div className="mcard card-pad">
      <h2 style={{ marginBottom: 10 }}>{C.notes}</h2>
      <form
        className="field"
        onSubmit={(e) => {
          e.preventDefault();
          if (body.trim()) add.mutate();
        }}
      >
        <label htmlFor="note" className="sr">
          {C.notes}
        </label>
        <textarea
          id="note"
          className="inp"
          rows={3}
          maxLength={2000}
          placeholder={C.notePlaceholder}
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
        <button
          type="submit"
          className="btn"
          disabled={!body.trim() || add.isPending}
          style={{ justifySelf: "start" }}
        >
          {C.addNote}
        </button>
      </form>
      {data.notes.length === 0 ? (
        <p className="muted">{C.noNotes}</p>
      ) : (
        <ul style={{ margin: "12px 0 0", padding: 0, listStyle: "none" }}>
          {data.notes.map((n) => (
            <li key={n.id} style={{ padding: "8px 0", borderTop: "1px solid var(--line)" }}>
              <div style={{ whiteSpace: "pre-line" }}>{n.body}</div>
              <small className="muted">
                {tnDateTime(n.created_at)} · {n.author_email}
              </small>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** One drawer per operator action; each one states its effect and asks for a reason. */
function ActionFor({
  action,
  data,
  onClose,
  onDone,
}: {
  action: Exclude<Action, null>;
  data: PlatformWorkshop;
  onClose: () => void;
  onDone: () => void;
}) {
  const s = data.subscription;
  const id = data.company.id;
  const [date, setDate] = useState("");
  const [monthly, setMonthly] = useState(String(s.agreed_monthly_price));
  const [annual, setAnnual] = useState(String(s.agreed_annual_price));
  const [planId, setPlanId] = useState(s.plan_id);
  const [applyPrices, setApplyPrices] = useState(true);
  const [interval, setInterval] = useState<BillingInterval>(s.billing_interval ?? "year");
  const [method, setMethod] = useState<SubscriptionPaymentMethod>("bank_transfer");
  const [paid, setPaid] = useState("");
  const [reference, setReference] = useState("");
  const [paidOn, setPaidOn] = useState(tunisToday());
  const [note, setNote] = useState("");
  const [requestId] = useState(() => crypto.randomUUID());
  const { data: config } = useQuery({
    queryKey: ["platform", "config"],
    queryFn: fetchPlatformConfig,
    enabled: action === "plan",
  });
  const agreed = interval === "year" ? s.agreed_annual_price : s.agreed_monthly_price;
  const common = { open: true, onOpenChange: (o: boolean) => !o && onClose(), onDone };

  switch (action) {
    case "trial":
      return (
        <ActionDrawer
          {...common}
          title={C.extendTrial}
          lead={`Fin actuelle : ${tnDateTime(s.trial_ends_at)}.`}
          disabled={!date}
          onSubmit={(reason) => platformExtendTrial(id, endOfTunisDay(date), reason)}
        >
          <div className="field">
            <label htmlFor="trialEnd">{C.newTrialEnd}</label>
            <input
              id="trialEnd"
              className="inp"
              type="date"
              min={tunisToday()}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
        </ActionDrawer>
      );
    case "complimentary":
      return s.complimentary ? (
        <ActionDrawer
          {...common}
          title={C.endComplimentary}
          danger
          onSubmit={(reason) => platformSetComplimentary(id, false, null, reason)}
        />
      ) : (
        <ActionDrawer
          {...common}
          title={C.grantComplimentary}
          onSubmit={(reason) =>
            platformSetComplimentary(id, true, date ? endOfTunisDay(date) : null, reason)
          }
        >
          <div className="field">
            <label htmlFor="compUntil">{C.complimentaryUntil}</label>
            <input
              id="compUntil"
              className="inp"
              type="date"
              min={tunisToday()}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
        </ActionDrawer>
      );
    case "price": {
      const m = parseAmount(monthly);
      const a = parseAmount(annual);
      return (
        <ActionDrawer
          {...common}
          title={C.price}
          lead={C.priceHint}
          disabled={!(m >= 0) || !(a >= 0)}
          onSubmit={(reason) => platformSetPrice(id, m, a, reason)}
        >
          <div className="row-2">
            <div className="field">
              <label htmlFor="pm">{C.monthly}</label>
              <input
                id="pm"
                className="inp num"
                inputMode="decimal"
                value={monthly}
                onChange={(e) => setMonthly(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="pa">{C.annual}</label>
              <input
                id="pa"
                className="inp num"
                inputMode="decimal"
                value={annual}
                onChange={(e) => setAnnual(e.target.value)}
              />
            </div>
          </div>
        </ActionDrawer>
      );
    }
    case "plan":
      return (
        <ActionDrawer
          {...common}
          title={C.plan}
          lead={C.priceHint}
          onSubmit={(reason) => platformChangePlan(id, planId, applyPrices, reason)}
        >
          <div className="field">
            <label htmlFor="plan">{C.plan}</label>
            <select
              id="plan"
              className="inp"
              value={planId}
              onChange={(e) => setPlanId(e.target.value)}
            >
              {(config?.plans ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {`${p.name} · ${amount(p.monthly_price, p.currency)} / ${amount(p.annual_price, p.currency)}`}
                </option>
              ))}
            </select>
          </div>
          <label className="check">
            <input
              type="checkbox"
              checked={applyPrices}
              onChange={(e) => setApplyPrices(e.target.checked)}
            />
            {C.applyPlanPrices}
          </label>
        </ActionDrawer>
      );
    case "suspension":
      return (
        <ActionDrawer
          {...common}
          title={s.suspended_at ? C.restore : C.suspend}
          lead={s.suspended_at ? undefined : C.suspendHint}
          danger={!s.suspended_at}
          onSubmit={(reason) => platformSetSuspension(id, !s.suspended_at, reason)}
        />
      );
    case "cancellation":
      return (
        <ActionDrawer
          {...common}
          title={s.cancelled_at ? C.resumeSub : C.cancelSub}
          lead={s.cancelled_at ? undefined : C.cancelHint}
          danger={!s.cancelled_at}
          onSubmit={(reason) => platformSetCancellation(id, !s.cancelled_at, reason)}
        />
      );
    case "payment": {
      const value = paid.trim() ? parseAmount(paid) : agreed;
      return (
        <ActionDrawer
          {...common}
          title={P.recordTitle}
          lead={P.recordLead}
          reasonRequired={false}
          submitLabel={C.record}
          disabled={!(value > 0)}
          onSubmit={() =>
            platformRecordPayment({
              companyId: id,
              interval,
              amount: value,
              method,
              reference,
              paidOn,
              note,
              requestId,
            })
          }
        >
          <div className="field">
            <span className="flabel">Formule</span>
            <div className="segc" role="group" aria-label="Formule">
              {(["month", "year"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={k === interval}
                  onClick={() => setInterval(k)}
                >
                  {INTERVAL_LABEL[k]}
                </button>
              ))}
            </div>
          </div>
          <div className="row-2">
            <div className="field">
              <label htmlFor="payAmount">{P.amount}</label>
              <input
                id="payAmount"
                className="inp num"
                inputMode="decimal"
                placeholder={String(agreed)}
                value={paid}
                onChange={(e) => setPaid(e.target.value)}
              />
              <span className="hint">{P.amountHint(amount(agreed, s.currency))}</span>
            </div>
            <div className="field">
              <label htmlFor="payMethod">Moyen</label>
              <select
                id="payMethod"
                className="inp"
                value={method}
                onChange={(e) => setMethod(e.target.value as SubscriptionPaymentMethod)}
              >
                {(Object.keys(METHOD_LABEL) as SubscriptionPaymentMethod[]).map((m) => (
                  <option key={m} value={m}>
                    {METHOD_LABEL[m]}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="row-2">
            <div className="field">
              <label htmlFor="payRef">{P.reference}</label>
              <input
                id="payRef"
                className="inp"
                maxLength={120}
                value={reference}
                onChange={(e) => setReference(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="payDate">{P.paidOn}</label>
              <input
                id="payDate"
                className="inp"
                type="date"
                max={tunisToday()}
                value={paidOn}
                onChange={(e) => setPaidOn(e.target.value)}
              />
            </div>
          </div>
          <div className="field">
            <label htmlFor="payNote">{P.note}</label>
            <input
              id="payNote"
              className="inp"
              maxLength={1000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </ActionDrawer>
      );
    }
  }
}
