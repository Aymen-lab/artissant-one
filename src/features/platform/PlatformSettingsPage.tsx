import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useAuth } from "@/hooks/use-auth";
import { tnDateTime } from "@/shared/lib/format";
import {
  fetchBetaAdmissions,
  fetchPlatformAdmins,
  fetchPlatformConfig,
  platformAddAdmission,
  platformGrantAdmin,
  platformRemoveAdmission,
  platformRevokeAdmin,
  platformUpdateSettings,
  type PlatformAdmin,
  type PlatformConfig,
  type RegistrationMode,
  type SubscriptionPaymentMethod,
  type TaxTreatment,
} from "@/features/subscription/subscription.api";
import { METHOD_LABEL, PLATFORM_COPY, taxLabel } from "@/features/subscription/subscription.copy";
import { ActionDrawer } from "./ActionDrawer";

const C = PLATFORM_COPY.settings;
const METHODS = Object.keys(METHOD_LABEL) as SubscriptionPaymentMethod[];
const TAX: Exclude<TaxTreatment, null>[] = ["included", "excluded", "not_subject"];

export function PlatformSettingsPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["platform", "config"],
    queryFn: fetchPlatformConfig,
  });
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
        <div className="grid-2">
          <SettingsForm key={data.settings.updated_at} config={data} />
          <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
            <BetaAccess />
            <Admins />
          </div>
        </div>
      )}
    </>
  );
}

function SettingsForm({ config }: { config: PlatformConfig }) {
  const qc = useQueryClient();
  const s = config.settings;
  const [trialEnabled, setTrialEnabled] = useState(s.trial_enabled);
  const [trialDays, setTrialDays] = useState(String(s.trial_days));
  const [trialGrace, setTrialGrace] = useState(String(s.trial_grace_days));
  const [paidGrace, setPaidGrace] = useState(String(s.paid_grace_days));
  const [plan, setPlan] = useState(s.default_plan_id);
  const [reminders, setReminders] = useState(s.reminder_days.join(", "));
  const [methods, setMethods] = useState<SubscriptionPaymentMethod[]>(s.payment_methods);
  const [tax, setTax] = useState<string>(s.price_tax_treatment ?? "");
  const [instructions, setInstructions] = useState(s.payment_instructions ?? "");
  const [email, setEmail] = useState(s.support_email ?? "");
  const [phone, setPhone] = useState(s.support_phone ?? "");
  const [confirming, setConfirming] = useState(false);
  const days = reminders
    .split(/[,\s]+/)
    .filter(Boolean)
    .map(Number);
  const valid = days.every((d) => Number.isInteger(d) && d >= 0 && d <= 90) && methods.length > 0;
  return (
    <div className="mcard card-pad">
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) setConfirming(true);
        }}
      >
        <h2>{C.trial}</h2>
        <label className="check">
          <input
            type="checkbox"
            checked={trialEnabled}
            onChange={(e) => setTrialEnabled(e.target.checked)}
          />
          {C.trialEnabled}
        </label>
        <div className="row-3">
          <Num id="trialDays" label={C.trialDays} value={trialDays} onChange={setTrialDays} />
          <Num id="trialGrace" label={C.trialGrace} value={trialGrace} onChange={setTrialGrace} />
          <Num id="paidGrace" label={C.paidGrace} value={paidGrace} onChange={setPaidGrace} />
        </div>
        <div className="field">
          <label htmlFor="defPlan">{C.defaultPlan}</label>
          <select
            id="defPlan"
            className="inp"
            value={plan}
            onChange={(e) => setPlan(e.target.value)}
          >
            {config.plans
              .filter((p) => p.available || p.id === plan)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="reminders">{C.reminders}</label>
          <input
            id="reminders"
            className="inp num"
            value={reminders}
            onChange={(e) => setReminders(e.target.value)}
          />
          <span className="hint">{C.remindersHint}</span>
        </div>
        <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="flabel">{C.methods}</legend>
          {METHODS.map((m) => (
            <label key={m} className="check">
              <input
                type="checkbox"
                checked={methods.includes(m)}
                onChange={(e) =>
                  setMethods(e.target.checked ? [...methods, m] : methods.filter((x) => x !== m))
                }
              />
              {METHOD_LABEL[m]}
            </label>
          ))}
        </fieldset>
        <div className="field">
          <label htmlFor="tax">{C.tax}</label>
          <select id="tax" className="inp" value={tax} onChange={(e) => setTax(e.target.value)}>
            <option value="">{C.taxUnset}</option>
            {TAX.map((t) => (
              <option key={t} value={t}>
                {taxLabel(t)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="instructions">{C.instructions}</label>
          <textarea
            id="instructions"
            className="inp"
            rows={4}
            maxLength={2000}
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
          />
        </div>
        <div className="row-2">
          <div className="field">
            <label htmlFor="supEmail">{C.supportEmail}</label>
            <input
              id="supEmail"
              className="inp"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="supPhone">{C.supportPhone}</label>
            <input
              id="supPhone"
              className="inp"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>
        </div>
        <p className="hint" style={{ margin: 0 }}>
          {C.effect}
        </p>
        <button
          type="submit"
          className="btn btn-dark"
          disabled={!valid}
          style={{ justifySelf: "start" }}
        >
          {C.save}
        </button>
      </form>
      {confirming && (
        <ActionDrawer
          open
          onOpenChange={(o) => !o && setConfirming(false)}
          title={C.save}
          lead={C.effect}
          onDone={() => void qc.invalidateQueries({ queryKey: ["platform"] })}
          onSubmit={(reason) =>
            platformUpdateSettings(
              {
                trial_enabled: trialEnabled,
                trial_days: Number(trialDays),
                trial_grace_days: Number(trialGrace),
                paid_grace_days: Number(paidGrace),
                default_plan_id: plan,
                reminder_days: days,
                payment_methods: methods,
                price_tax_treatment: (tax || null) as TaxTreatment,
                payment_instructions: instructions,
                support_email: email,
                support_phone: phone,
              },
              reason,
            )
          }
        />
      )}
    </div>
  );
}

function Num({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        className="inp num"
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
      />
    </div>
  );
}

function BetaAccess() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["platform", "admissions"], queryFn: fetchBetaAdmissions });
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [mode, setMode] = useState<RegistrationMode | null>(null);
  const [confirmMode, setConfirmMode] = useState(false);
  const refresh = () => void qc.invalidateQueries({ queryKey: ["platform"] });
  const current = data?.registration_mode;
  return (
    <div className="mcard card-pad">
      <h2 style={{ marginBottom: 6 }}>{C.beta}</h2>
      <p className="muted" style={{ margin: "0 0 12px" }}>
        {C.betaSub}
      </p>
      {current && (
        <div className="field">
          <label htmlFor="registrationMode">{C.betaModeLabel}</label>
          <div style={{ display: "flex", gap: 8 }}>
            <select
              id="registrationMode"
              className="inp"
              value={mode ?? current}
              onChange={(e) => setMode(e.target.value as RegistrationMode)}
            >
              {(["invitation", "open"] as const).map((m) => (
                <option key={m} value={m}>
                  {C.betaMode[m]}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn"
              disabled={!mode || mode === current}
              onClick={() => setConfirmMode(true)}
            >
              {C.betaModeSave}
            </button>
          </div>
        </div>
      )}
      {confirmMode && mode && (
        <ActionDrawer
          open
          onOpenChange={(o) => !o && setConfirmMode(false)}
          title={C.betaModeSave}
          lead={`${C.betaModeLabel} : ${C.betaMode[mode]}`}
          onDone={() => {
            setMode(null);
            refresh();
          }}
          onSubmit={(reason) => platformUpdateSettings({ registration_mode: mode }, reason)}
        />
      )}
      <ul style={{ margin: "12px 0 0", padding: 0, listStyle: "none" }}>
        {data && data.admissions.length === 0 && <li className="muted">{C.betaEmpty}</li>}
        {(data?.admissions ?? []).map((a) => (
          <li
            key={a.email}
            style={{
              display: "flex",
              justifyContent: "space-between",
              gap: 8,
              padding: "8px 0",
              borderBottom: "1px solid var(--line)",
            }}
          >
            <div style={{ minWidth: 0, overflowWrap: "anywhere" }}>
              {a.email}
              <small className="muted" style={{ display: "block" }}>
                {a.used_at ? C.betaUsed(a.company_name) : C.betaPending}
                {a.note ? ` · ${a.note}` : ""}
              </small>
            </div>
            <button type="button" className="btn btn-ghost" onClick={() => setRemoving(a.email)}>
              {C.betaRemove}
            </button>
          </li>
        ))}
      </ul>
      <form
        className="form"
        style={{ marginTop: 14 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (email.trim()) setAdding(true);
        }}
      >
        <div className="field">
          <label htmlFor="betaEmail">{C.betaEmail}</label>
          <input
            id="betaEmail"
            className="inp"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="betaNote">{C.betaNote}</label>
          <input
            id="betaNote"
            className="inp"
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
        <button
          type="submit"
          className="btn"
          disabled={!email.trim()}
          style={{ justifySelf: "start" }}
        >
          {C.betaAdd}
        </button>
      </form>
      {adding && (
        <ActionDrawer
          open
          onOpenChange={(o) => !o && setAdding(false)}
          title={C.betaAdd}
          lead={email}
          onDone={() => {
            setEmail("");
            setNote("");
            refresh();
          }}
          onSubmit={(reason) => platformAddAdmission(email, note, reason)}
        />
      )}
      {removing && (
        <ActionDrawer
          open
          danger
          onOpenChange={(o) => !o && setRemoving(null)}
          title={C.betaRemove}
          lead={removing}
          onDone={refresh}
          onSubmit={(reason) => platformRemoveAdmission(removing, reason)}
        />
      )}
    </div>
  );
}

function Admins() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["platform", "admins"], queryFn: fetchPlatformAdmins });
  const [email, setEmail] = useState("");
  const [granting, setGranting] = useState(false);
  const [revoking, setRevoking] = useState<PlatformAdmin | null>(null);
  const refresh = () => void qc.invalidateQueries({ queryKey: ["platform", "admins"] });
  const grant = useMutation({ mutationFn: (reason: string) => platformGrantAdmin(email, reason) });
  return (
    <div className="mcard card-pad">
      <h2 style={{ marginBottom: 6 }}>{C.admins}</h2>
      <p className="muted" style={{ margin: "0 0 12px" }}>
        {C.adminsSub}
      </p>
      <ul style={{ margin: 0, padding: 0, listStyle: "none" }}>
        {(data ?? []).map((a) => (
          <li
            key={a.user_id}
            style={{
              display: "flex",
              justifyContent: "space-between",
              gap: 8,
              padding: "8px 0",
              borderBottom: "1px solid var(--line)",
            }}
          >
            <div style={{ minWidth: 0 }}>
              {a.email}
              <small className="muted" style={{ display: "block" }}>
                {tnDateTime(a.granted_at)} · {a.mfa ? C.mfaOk : C.mfaMissing}
              </small>
            </div>
            {a.user_id !== user?.id && (
              <button type="button" className="btn btn-ghost" onClick={() => setRevoking(a)}>
                {C.revoke}
              </button>
            )}
          </li>
        ))}
      </ul>
      <form
        className="field"
        style={{ marginTop: 14 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (email.trim()) setGranting(true);
        }}
      >
        <label htmlFor="adminEmail">{C.grantEmail}</label>
        <div style={{ display: "flex", gap: 8 }}>
          <input
            id="adminEmail"
            className="inp"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <button type="submit" className="btn" disabled={!email.trim()}>
            {C.grant}
          </button>
        </div>
      </form>
      {granting && (
        <ActionDrawer
          open
          onOpenChange={(o) => !o && setGranting(false)}
          title={C.grant}
          lead={email}
          onDone={() => {
            setEmail("");
            refresh();
          }}
          onSubmit={(reason) => grant.mutateAsync(reason)}
        />
      )}
      {revoking && (
        <ActionDrawer
          open
          danger
          onOpenChange={(o) => !o && setRevoking(null)}
          title={C.revoke}
          lead={revoking.email}
          onDone={refresh}
          onSubmit={(reason) => platformRevokeAdmin(revoking.user_id, reason)}
        />
      )}
    </div>
  );
}
