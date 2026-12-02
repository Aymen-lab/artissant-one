import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus } from "lucide-react";

import type { Json } from "@/integrations/supabase/types";
import { tnDate } from "@/shared/lib/format";
import {
  fetchPlatformConfig,
  platformSavePlan,
  platformSavePromotion,
  type PlatformPlan,
  type PlatformPromotion,
} from "@/features/subscription/subscription.api";
import { PLATFORM_COPY } from "@/features/subscription/subscription.copy";
import { ActionDrawer } from "./ActionDrawer";
import { amount, endOfTunisDay, parseAmount } from "./platform.helpers";

const C = PLATFORM_COPY.offers;

type Editing =
  | { kind: "plan"; plan: PlatformPlan | null }
  | { kind: "promo"; promo: PlatformPromotion | null }
  | null;

export function OffersPage() {
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ["platform", "config"],
    queryFn: fetchPlatformConfig,
  });
  const [editing, setEditing] = useState<Editing>(null);
  const refresh = () => void qc.invalidateQueries({ queryKey: ["platform"] });
  const planName = (id: string | null) => data?.plans.find((p) => p.id === id)?.name ?? C.anyPlan;
  const benefit = (p: PlatformPromotion) =>
    [
      p.discount_percent != null && `-${p.discount_percent} %`,
      p.discount_amount != null && `-${amount(p.discount_amount)}`,
      p.trial_bonus_days != null && `+${p.trial_bonus_days} j d'essai`,
    ]
      .filter(Boolean)
      .join(" · ");

  return (
    <>
      <div className="head">
        <div>
          <h1>{C.title}</h1>
          <p className="sub">{C.sub}</p>
        </div>
      </div>
      {isLoading ? (
        <p className="muted">{PLATFORM_COPY.loading}</p>
      ) : error || !data ? (
        <p style={{ color: "var(--late)" }}>{PLATFORM_COPY.loadError}</p>
      ) : (
        <div className="stack" style={{ marginTop: 20 }}>
          <div className="mcard card-pad">
            <div className="card-h">
              <h2>{C.plans}</h2>
              <button
                type="button"
                className="btn"
                onClick={() => setEditing({ kind: "plan", plan: null })}
              >
                <Plus className="i" aria-hidden="true" />
                {C.newPlan}
              </button>
            </div>
            <table className="tbl">
              <thead>
                <tr>
                  <th>{C.cols.name}</th>
                  <th className="r">{C.cols.monthly}</th>
                  <th className="r m-hide">{C.cols.annual}</th>
                  <th className="m-hide">{C.cols.available}</th>
                  <th className="r m-hide">{C.cols.subscriptions}</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {data.plans.map((p) => (
                  <tr key={p.id}>
                    <td>
                      {p.name}
                      <small className="muted" style={{ display: "block" }}>
                        {p.code}
                      </small>
                    </td>
                    <td className="r num">{amount(p.monthly_price, p.currency)}</td>
                    <td className="r m-hide num">{amount(p.annual_price, p.currency)}</td>
                    <td className="m-hide">{p.available ? C.yes : C.no}</td>
                    <td className="r m-hide num">{p.subscriptions}</td>
                    <td className="r">
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        aria-label={`${C.editPlan} ${p.name}`}
                        onClick={() => setEditing({ kind: "plan", plan: p })}
                      >
                        <Pencil className="i" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mcard card-pad">
            <div className="card-h">
              <h2>{C.promotions}</h2>
              <button
                type="button"
                className="btn"
                onClick={() => setEditing({ kind: "promo", promo: null })}
              >
                <Plus className="i" aria-hidden="true" />
                {C.newPromo}
              </button>
            </div>
            <table className="tbl">
              <thead>
                <tr>
                  <th>{C.cols.code}</th>
                  <th>{C.cols.benefit}</th>
                  <th className="m-hide">{C.cols.validity}</th>
                  <th className="r m-hide">{C.cols.used}</th>
                  <th className="m-hide">{C.active}</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {data.promotions.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="empty">
                      {C.noPromos}
                    </td>
                  </tr>
                ) : (
                  data.promotions.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <b className="num">{p.code}</b>
                        <small className="muted" style={{ display: "block" }}>
                          {p.name} · {planName(p.plan_id)}
                        </small>
                      </td>
                      <td>{benefit(p)}</td>
                      <td className="m-hide doc">
                        {p.valid_from || p.valid_until
                          ? `${tnDate(p.valid_from)} → ${tnDate(p.valid_until)}`
                          : C.always}
                      </td>
                      <td className="r m-hide num">
                        {p.redemption_count} / {p.max_redemptions ?? C.unlimited}
                      </td>
                      <td className="m-hide">{p.active ? C.yes : C.no}</td>
                      <td className="r">
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          aria-label={`${C.editPromo} ${p.code}`}
                          onClick={() => setEditing({ kind: "promo", promo: p })}
                        >
                          <Pencil className="i" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {editing?.kind === "plan" && (
        <PlanDrawer
          key={editing.plan?.id ?? "new"}
          plan={editing.plan}
          onClose={() => setEditing(null)}
          onDone={refresh}
        />
      )}
      {editing?.kind === "promo" && data && (
        <PromoDrawer
          key={editing.promo?.id ?? "new"}
          promo={editing.promo}
          plans={data.plans}
          onClose={() => setEditing(null)}
          onDone={refresh}
        />
      )}
    </>
  );
}

function PlanDrawer({
  plan,
  onClose,
  onDone,
}: {
  plan: PlatformPlan | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [code, setCode] = useState(plan?.code ?? "");
  const [name, setName] = useState(plan?.name ?? "");
  const [description, setDescription] = useState(plan?.description ?? "");
  const [monthly, setMonthly] = useState(plan ? String(plan.monthly_price) : "");
  const [annual, setAnnual] = useState(plan ? String(plan.annual_price) : "");
  const [available, setAvailable] = useState(plan?.available ?? true);
  const [order, setOrder] = useState(String(plan?.sort_order ?? 0));
  const [entitlements, setEntitlements] = useState(JSON.stringify(plan?.entitlements ?? {}));
  const parsed = (() => {
    try {
      const v = JSON.parse(entitlements) as Json;
      return v && typeof v === "object" && !Array.isArray(v) ? v : null;
    } catch {
      return null;
    }
  })();
  const m = parseAmount(monthly);
  const a = parseAmount(annual);
  return (
    <ActionDrawer
      open
      onOpenChange={(o) => !o && onClose()}
      onDone={onDone}
      title={plan ? C.editPlan : C.newPlan}
      lead={PLATFORM_COPY.offers.sub}
      submitLabel={C.save}
      disabled={!name.trim() || !code.trim() || !(m >= 0) || !(a >= 0) || !parsed}
      onSubmit={(reason) =>
        platformSavePlan(
          {
            id: plan?.id ?? null,
            code,
            name,
            description,
            monthly_price: m,
            annual_price: a,
            available,
            sort_order: Number(order) || 0,
            entitlements: parsed ?? {},
          },
          reason,
        )
      }
    >
      <div className="row-2">
        <div className="field">
          <label htmlFor="planCode">{C.code}</label>
          <input
            id="planCode"
            className="inp"
            value={code}
            disabled={!!plan}
            onChange={(e) => setCode(e.target.value.toLowerCase())}
          />
          <span className="hint">{C.codeHintPlan}</span>
        </div>
        <div className="field">
          <label htmlFor="planName">{C.name}</label>
          <input
            id="planName"
            className="inp"
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
      </div>
      <div className="field">
        <label htmlFor="planDesc">{C.description}</label>
        <textarea
          id="planDesc"
          className="inp"
          rows={2}
          maxLength={500}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>
      <div className="row-2">
        <div className="field">
          <label htmlFor="planM">{C.monthly}</label>
          <input
            id="planM"
            className="inp num"
            inputMode="decimal"
            value={monthly}
            onChange={(e) => setMonthly(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="planA">{C.annual}</label>
          <input
            id="planA"
            className="inp num"
            inputMode="decimal"
            value={annual}
            onChange={(e) => setAnnual(e.target.value)}
          />
        </div>
      </div>
      <div className="row-2">
        <label className="check">
          <input
            type="checkbox"
            checked={available}
            onChange={(e) => setAvailable(e.target.checked)}
          />
          {C.available}
        </label>
        <div className="field">
          <label htmlFor="planOrder">{C.order}</label>
          <input
            id="planOrder"
            className="inp num"
            inputMode="numeric"
            value={order}
            onChange={(e) => setOrder(e.target.value)}
          />
        </div>
      </div>
      <div className="field">
        <label htmlFor="planEnt">{C.entitlements}</label>
        <input
          id="planEnt"
          className="inp num"
          value={entitlements}
          onChange={(e) => setEntitlements(e.target.value)}
        />
        {!parsed && <span className="err">{C.entitlementsError}</span>}
      </div>
    </ActionDrawer>
  );
}

const dateOnly = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis" }).format(new Date(iso)) : "";

function PromoDrawer({
  promo,
  plans,
  onClose,
  onDone,
}: {
  promo: PlatformPromotion | null;
  plans: PlatformPlan[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [code, setCode] = useState(promo?.code ?? "");
  const [name, setName] = useState(promo?.name ?? "");
  const [percent, setPercent] = useState(
    promo?.discount_percent != null ? String(promo.discount_percent) : "",
  );
  const [fixed, setFixed] = useState(
    promo?.discount_amount != null ? String(promo.discount_amount) : "",
  );
  const [trialDays, setTrialDays] = useState(
    promo?.trial_bonus_days != null ? String(promo.trial_bonus_days) : "",
  );
  const [planId, setPlanId] = useState(promo?.plan_id ?? "");
  const [from, setFrom] = useState(dateOnly(promo?.valid_from ?? null));
  const [until, setUntil] = useState(dateOnly(promo?.valid_until ?? null));
  const [max, setMax] = useState(
    promo?.max_redemptions != null ? String(promo.max_redemptions) : "",
  );
  const [active, setActive] = useState(promo?.active ?? true);
  const num = (v: string) => (v.trim() ? parseAmount(v) : null);
  return (
    <ActionDrawer
      open
      onOpenChange={(o) => !o && onClose()}
      onDone={onDone}
      title={promo ? C.editPromo : C.newPromo}
      submitLabel={C.save}
      disabled={!code.trim() || !name.trim()}
      onSubmit={(reason) =>
        platformSavePromotion(
          {
            id: promo?.id ?? null,
            code,
            name,
            discount_percent: num(percent),
            discount_amount: num(fixed),
            trial_bonus_days: trialDays.trim() ? Number(trialDays) : null,
            plan_id: planId || null,
            valid_from: from ? `${from}T00:00:00+01:00` : null,
            valid_until: until ? endOfTunisDay(until) : null,
            max_redemptions: max.trim() ? Number(max) : null,
            active,
          },
          reason,
        )
      }
    >
      <div className="row-2">
        <div className="field">
          <label htmlFor="promoCode">{C.code}</label>
          <input
            id="promoCode"
            className="inp num"
            value={code}
            disabled={!!promo && promo.redemption_count > 0}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
          />
          <span className="hint">{C.codeHintPromo}</span>
        </div>
        <div className="field">
          <label htmlFor="promoName">{C.name}</label>
          <input
            id="promoName"
            className="inp"
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
      </div>
      <div className="row-3">
        <div className="field">
          <label htmlFor="promoPct">{C.percent}</label>
          <input
            id="promoPct"
            className="inp num"
            inputMode="decimal"
            value={percent}
            onChange={(e) => setPercent(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="promoAmt">{C.amount}</label>
          <input
            id="promoAmt"
            className="inp num"
            inputMode="decimal"
            value={fixed}
            onChange={(e) => setFixed(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="promoDays">{C.trialDays}</label>
          <input
            id="promoDays"
            className="inp num"
            inputMode="numeric"
            value={trialDays}
            onChange={(e) => setTrialDays(e.target.value)}
          />
        </div>
      </div>
      <div className="field">
        <label htmlFor="promoPlan">{C.planOnly}</label>
        <select
          id="promoPlan"
          className="inp"
          value={planId}
          onChange={(e) => setPlanId(e.target.value)}
        >
          <option value="">{C.anyPlan}</option>
          {plans.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>
      <div className="row-2">
        <div className="field">
          <label htmlFor="promoFrom">{C.from}</label>
          <input
            id="promoFrom"
            className="inp"
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="promoUntil">{C.until}</label>
          <input
            id="promoUntil"
            className="inp"
            type="date"
            value={until}
            onChange={(e) => setUntil(e.target.value)}
          />
        </div>
      </div>
      <div className="row-2">
        <div className="field">
          <label htmlFor="promoMax">{C.max}</label>
          <input
            id="promoMax"
            className="inp num"
            inputMode="numeric"
            placeholder={C.unlimited}
            value={max}
            onChange={(e) => setMax(e.target.value)}
          />
        </div>
        <label className="check">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          {C.active}
        </label>
      </div>
    </ActionDrawer>
  );
}
