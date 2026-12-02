import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Info, Mail, Phone, ShieldAlert } from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/hooks/use-auth";
import { StateChip } from "@/components/ui/state-chip";
import { BDrawer } from "@/shared/components/BDrawer";
import { usePageHeader } from "@/shared/components/PageHeader";
import { SETTINGS_COPY } from "@/features/settings/settings.copy";
import { tnd, tnDate, todayIso } from "@/shared/lib/format";
import {
  SUBSCRIPTION_PAYMENT_STATE,
  SUBSCRIPTION_STATE,
  stateToken,
} from "@/shared/lib/state-tokens";
import {
  cancelSubscriptionPaymentRequest,
  fetchMySubscription,
  redeemSubscriptionPromotion,
  requestSubscriptionPayment,
  type BillingInterval,
  type MySubscription,
  type SubscriptionPaymentMethod,
} from "./subscription.api";
import {
  INTERVAL_LABEL,
  INTERVAL_PER,
  METHOD_LABEL,
  SUBSCRIPTION_COPY as C,
  noticeText,
  taxLabel,
} from "./subscription.copy";
import { SubscriptionNotice } from "./SubscriptionNotice";

const money = (v: number, currency: string) => `${tnd(v)} ${currency}`;

/** Paramètres > Abonnement: status, agreed terms, payment declaration and history (decision D15). */
export function SubscriptionPage() {
  const { profile } = useAuth();
  const cid = profile?.company_id;
  const qc = useQueryClient();
  const {
    data: s,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ["subscription", cid],
    enabled: !!cid,
    queryFn: fetchMySubscription,
  });
  const [declareOpen, setDeclareOpen] = useState(false);
  usePageHeader({
    title: C.title,
    ownHead: true,
    crumbs: [{ label: SETTINGS_COPY.title, to: "/settings" }, { label: C.title }],
    actions: [],
  });
  const refresh = () => void qc.invalidateQueries({ queryKey: ["subscription", cid] });

  const withdraw = useMutation({
    mutationFn: (id: string) => cancelSubscriptionPaymentRequest(id),
    onSuccess: () => {
      toast(C.withdrawn);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <>
      <div className="head">
        <div>
          <h1>{C.title}</h1>
          <p className="sub">{C.sub}</p>
        </div>
      </div>
      {isLoading || (!s && !error) ? (
        <p className="muted">{C.loading}</p>
      ) : error || !s ? (
        <div className="banner fault" role="alert">
          <Info className="i" aria-hidden="true" />
          <div className="grow">
            <b>{C.loadError}</b>
          </div>
          <button type="button" className="btn" onClick={() => refetch()}>
            {C.retry}
          </button>
        </div>
      ) : (
        <>
          {s.access === "full" && <SubscriptionNotice subscription={s} detailed />}
          <div className="grid-2">
            <div className="stack">
              <CurrentCard s={s} />
              {s.status !== "suspended" && s.status !== "complimentary" && (
                <OptionsCard
                  s={s}
                  onDeclare={() => setDeclareOpen(true)}
                  onWithdraw={(id) => withdraw.mutate(id)}
                  withdrawing={withdraw.isPending}
                  onChanged={refresh}
                />
              )}
              <HistoryCard s={s} />
            </div>
            <div className="stack">
              <InstructionsCard s={s} />
            </div>
          </div>
          {s.can_manage && (
            <DeclareDrawer
              key={declareOpen ? "open" : "closed"}
              open={declareOpen}
              onOpenChange={setDeclareOpen}
              s={s}
              onDone={refresh}
            />
          )}
        </>
      )}
    </>
  );
}

function CurrentCard({ s }: { s: MySubscription }) {
  const rows: [string, React.ReactNode][] = [
    [C.plan, s.plan?.name ?? "—"],
    [C.status, <StateChip key="st" state={stateToken(SUBSCRIPTION_STATE, s.status)} />],
  ];
  if (s.status === "trialing" && s.trial_ends_at)
    rows.push([C.trialEnds, `${tnDate(s.trial_ends_at)} · ${C.daysLeft(s.days_left ?? 0)}`]);
  if (s.paid_through) rows.push([C.paidThrough, tnDate(s.paid_through)]);
  if (s.status === "past_due" && s.grace_ends_at) rows.push([C.graceEnds, tnDate(s.grace_ends_at)]);
  if (s.status === "complimentary")
    rows.push([
      C.complimentaryUntil,
      s.complimentary_until ? tnDate(s.complimentary_until) : C.complimentaryOpen,
    ]);
  if (s.billing_interval) rows.push([C.interval, INTERVAL_LABEL[s.billing_interval]]);
  if (s.billing_interval)
    rows.push([
      C.agreedPrice,
      `${money(s.billing_interval === "year" ? s.agreed_annual_price : s.agreed_monthly_price, s.currency)} ${INTERVAL_PER[s.billing_interval]} · ${taxLabel(s.price_tax_treatment)}`,
    ]);
  if (s.promotion) rows.push([C.promotion, `${s.promotion.name} (${s.promotion.code})`]);
  return (
    <div className="mcard card-pad">
      <h2 style={{ marginBottom: 10 }}>{C.current}</h2>
      <dl className="dl">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {s.access === "read_only" && (
        <div className="banner warn" style={{ marginTop: 16 }}>
          <ShieldAlert className="i" aria-hidden="true" />
          <div className="grow">
            <b>{s.status === "suspended" ? C.suspendedTitle : C.readOnlyTitle}</b>
            {s.status === "suspended" ? C.suspendedBody : C.readOnlyBody}
          </div>
        </div>
      )}
    </div>
  );
}

function OptionsCard({
  s,
  onDeclare,
  onWithdraw,
  withdrawing,
  onChanged,
}: {
  s: MySubscription;
  onDeclare: () => void;
  onWithdraw: (id: string) => void;
  withdrawing: boolean;
  onChanged: () => void;
}) {
  const [code, setCode] = useState("");
  const redeem = useMutation({
    mutationFn: () => redeemSubscriptionPromotion(code),
    onSuccess: () => {
      toast(C.promoApplied);
      setCode("");
      onChanged();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const saving = s.agreed_monthly_price * 12 - s.agreed_annual_price;
  const p = s.pending_payment;
  return (
    <div className="mcard card-pad">
      <h2 style={{ marginBottom: 6 }}>{C.options}</h2>
      <p className="muted" style={{ margin: "0 0 14px" }}>
        {C.optionsSub}
      </p>
      <dl className="dl">
        <div>
          <dt>{INTERVAL_LABEL.month}</dt>
          <dd className="num">
            {money(s.agreed_monthly_price, s.currency)} {INTERVAL_PER.month}
          </dd>
        </div>
        <div>
          <dt>{INTERVAL_LABEL.year}</dt>
          <dd className="num">
            {money(s.agreed_annual_price, s.currency)} {INTERVAL_PER.year}
            {saving > 0 && (
              <small className="muted" style={{ display: "block" }}>
                {`soit ${money(saving, s.currency)} d'économie sur l'année`}
              </small>
            )}
          </dd>
        </div>
      </dl>
      <p className="hint" style={{ marginTop: 8 }}>
        {s.price_tax_treatment
          ? `Prix ${taxLabel(s.price_tax_treatment)}.`
          : "Le régime de TVA du prix sera précisé par Artissant-One."}
      </p>
      {p ? (
        <div className="banner info" style={{ marginTop: 14 }}>
          <Info className="i" aria-hidden="true" />
          <div className="grow">
            <b>{C.pendingTitle}</b>
            {C.pendingBody(money(p.amount, p.currency), METHOD_LABEL[p.method])}
          </div>
          {s.can_manage && (
            <button
              type="button"
              className="btn"
              disabled={withdrawing}
              onClick={() => onWithdraw(p.id)}
            >
              {C.withdraw}
            </button>
          )}
        </div>
      ) : s.can_manage ? (
        <div style={{ display: "flex", gap: 10, marginTop: 16, flexWrap: "wrap" }}>
          <button type="button" className="btn btn-dark" onClick={onDeclare}>
            {s.paid_through ? C.renew : C.activate}
          </button>
        </div>
      ) : (
        <p className="muted" style={{ marginTop: 14 }}>
          {C.managedBy}
        </p>
      )}
      {s.can_manage && !s.promotion && !p && (
        <form
          className="field"
          style={{ marginTop: 18 }}
          onSubmit={(e) => {
            e.preventDefault();
            if (code.trim()) redeem.mutate();
          }}
        >
          <label htmlFor="promo">{C.promoLabel}</label>
          <div style={{ display: "flex", gap: 8 }}>
            <input
              id="promo"
              className="inp"
              value={code}
              autoComplete="off"
              onChange={(e) => setCode(e.target.value.toUpperCase())}
            />
            <button type="submit" className="btn" disabled={!code.trim() || redeem.isPending}>
              {C.promoApply}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

function HistoryCard({ s }: { s: MySubscription }) {
  return (
    <div className="mcard card-pad">
      <h2 style={{ marginBottom: 6 }}>{C.history}</h2>
      <p className="muted" style={{ margin: "0 0 10px" }}>
        {C.receiptNote}
      </p>
      <table className="tbl">
        <thead>
          <tr>
            <th>{C.cols.date}</th>
            <th className="m-hide">{C.cols.period}</th>
            <th className="r">{C.cols.amount}</th>
            <th className="m-hide">{C.cols.method}</th>
            <th>{C.cols.state}</th>
          </tr>
        </thead>
        <tbody>
          {s.payments.length === 0 ? (
            <tr>
              <td colSpan={5} className="empty">
                {C.historyEmpty}
              </td>
            </tr>
          ) : (
            s.payments.map((p) => (
              <tr key={p.id}>
                <td className="doc">{tnDate(p.confirmed_at ?? p.requested_at)}</td>
                <td className="m-hide doc">
                  {p.period_start ? `${tnDate(p.period_start)} → ${tnDate(p.period_end)}` : "—"}
                </td>
                <td className="r num">{money(p.amount, p.currency)}</td>
                <td className="m-hide">{METHOD_LABEL[p.method]}</td>
                <td>
                  <StateChip state={stateToken(SUBSCRIPTION_PAYMENT_STATE, p.status)} />
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

function InstructionsCard({ s }: { s: MySubscription }) {
  return (
    <div className="mcard card-pad">
      <h2 style={{ marginBottom: 10 }}>{C.instructions}</h2>
      <p style={{ margin: 0, whiteSpace: "pre-line" }}>
        {s.payment_instructions ?? C.noInstructions}
      </p>
      {(s.support_email || s.support_phone) && (
        <>
          <h3 style={{ margin: "18px 0 8px", fontSize: 14 }}>{C.support}</h3>
          <div className="stack" style={{ gap: 8 }}>
            {s.support_email && (
              <a className="link" href={`mailto:${s.support_email}`}>
                <Mail className="i" aria-hidden="true" /> {s.support_email}
              </a>
            )}
            {s.support_phone && (
              <a className="link" href={`tel:${s.support_phone.replace(/\s/g, "")}`}>
                <Phone className="i" aria-hidden="true" /> {s.support_phone}
              </a>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function DeclareDrawer({
  open,
  onOpenChange,
  s,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  s: MySubscription;
  onDone: () => void;
}) {
  const [interval, setInterval] = useState<BillingInterval>(s.billing_interval ?? "year");
  const [method, setMethod] = useState<SubscriptionPaymentMethod>(
    s.payment_methods[0] ?? "bank_transfer",
  );
  const [reference, setReference] = useState("");
  const [paidOn, setPaidOn] = useState(todayIso());
  // One id per opened drawer: a retried submission is recognised by the server.
  const [requestId] = useState(() => crypto.randomUUID());
  const amount = interval === "year" ? s.agreed_annual_price : s.agreed_monthly_price;
  const submit = useMutation({
    mutationFn: () =>
      requestSubscriptionPayment({ interval, method, reference, paidOn, requestId }),
    onSuccess: () => {
      toast(C.declare.done);
      onOpenChange(false);
      onDone();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <BDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={C.declare.title}
      description={C.declare.lead}
      footer={
        <>
          <button type="button" className="btn" onClick={() => onOpenChange(false)}>
            {C.declare.cancel}
          </button>
          <button
            type="button"
            className="btn btn-dark"
            disabled={submit.isPending}
            onClick={() => submit.mutate()}
          >
            {C.declare.submit}
          </button>
        </>
      }
    >
      <div className="form">
        <div className="field">
          <span className="flabel">{C.declare.interval}</span>
          <div className="segc" role="group" aria-label={C.declare.interval}>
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
        <dl className="dl">
          <div>
            <dt>{C.declare.amount}</dt>
            <dd className="num">
              {money(amount, s.currency)} · {taxLabel(s.price_tax_treatment)}
            </dd>
          </div>
        </dl>
        <div className="field">
          <label htmlFor="subMethod">{C.declare.method}</label>
          <select
            id="subMethod"
            className="inp"
            value={method}
            onChange={(e) => setMethod(e.target.value as SubscriptionPaymentMethod)}
          >
            {s.payment_methods.map((m) => (
              <option key={m} value={m}>
                {METHOD_LABEL[m]}
              </option>
            ))}
          </select>
        </div>
        <div className="row-2">
          <div className="field">
            <label htmlFor="subRef">{C.declare.reference}</label>
            <input
              id="subRef"
              className="inp"
              value={reference}
              maxLength={120}
              onChange={(e) => setReference(e.target.value)}
            />
            <span className="hint">{C.declare.referenceHint}</span>
          </div>
          <div className="field">
            <label htmlFor="subDate">{C.declare.paidOn}</label>
            <input
              id="subDate"
              className="inp"
              type="date"
              value={paidOn}
              max={todayIso()}
              onChange={(e) => setPaidOn(e.target.value)}
            />
          </div>
        </div>
        {s.payment_instructions && (
          <p className="hint" style={{ whiteSpace: "pre-line", margin: 0 }}>
            {s.payment_instructions}
          </p>
        )}
      </div>
    </BDrawer>
  );
}

/** Settings card linking to the subscription page, with the current status. */
export function SubscriptionSettingsCard() {
  const { subscription: s } = useAuth();
  return (
    <div className="mcard card-pad">
      <h2 style={{ marginBottom: 6 }}>{C.settingsCard}</h2>
      <p className="muted" style={{ margin: "0 0 14px" }}>
        {s?.notice ? noticeText(s.notice) : C.settingsCardSub}
      </p>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <Link className="btn" to="/settings/subscription">
          {C.open}
        </Link>
        {s && <StateChip state={stateToken(SUBSCRIPTION_STATE, s.status)} />}
      </div>
    </div>
  );
}
