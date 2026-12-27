import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, Info } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { usePageHeader } from "@/shared/components/PageHeader";
import { fetchCompany, updateCompany, type Company } from "./settings.api";
import { MembersCard } from "./MembersCard";
import { PasswordCard } from "./PasswordCard";
import { SubscriptionSettingsCard } from "@/features/subscription/SubscriptionPage";
import { SETTINGS_COPY as C } from "./settings.copy";

type Form = {
  name: string;
  legal_name: string;
  phone: string;
  email: string;
  address: string;
  tax_id: string;
  default_tax: string;
  default_fodec_rate: string;
  default_quote_validity_days: string;
  payment_terms: string;
};

const toForm = (c: Company): Form => ({
  name: c.name ?? "",
  legal_name: c.legal_name ?? "",
  phone: c.phone ?? "",
  email: c.email ?? "",
  address: c.address ?? "",
  tax_id: c.tax_id ?? "",
  default_tax: c.default_tax == null ? "" : String(c.default_tax),
  default_fodec_rate: String(Number(c.default_fodec_rate ?? 0)),
  default_quote_validity_days: String(c.default_quote_validity_days ?? ""),
  payment_terms: c.payment_terms ?? "",
});

const num = (v: string) => (v.trim() === "" ? undefined : Number(v.replace(",", ".")));

/** Paramètres (prototype finance.js `#/parametres`): company profile, team, documents. */
export function SettingsPage() {
  const { profile, can } = useAuth();
  const cid = profile?.company_id;
  const canEdit = can("settings.company_basic");
  const qc = useQueryClient();
  usePageHeader({ title: C.title, ownHead: true, actions: [] });
  const {
    data: company,
    error,
    refetch,
    isRefetching,
  } = useQuery({
    queryKey: ["company", cid],
    enabled: !!cid,
    queryFn: () => fetchCompany(cid!),
  });
  const [f, setF] = useState<Form | null>(null);
  useEffect(() => {
    if (company) setF(toForm(company));
  }, [company]);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!f) return;
    setBusy(true);
    try {
      await updateCompany(cid!, {
        name: f.name,
        legal_name: f.legal_name.trim(),
        phone: f.phone,
        email: f.email,
        address: f.address,
        tax_id: f.tax_id.trim(),
        // Empty keeps the stored value: never save an invented 0 % VAT.
        default_tax: num(f.default_tax),
        default_fodec_rate: Number(f.default_fodec_rate),
        default_quote_validity_days: num(f.default_quote_validity_days),
        payment_terms: f.payment_terms,
      });
      toast(C.saved);
      void qc.invalidateQueries({ queryKey: ["company"] });
    } catch (e: unknown) {
      toast.error(e instanceof Error && e.message ? e.message : C.saveError);
    } finally {
      setBusy(false);
    }
  };

  const set = (key: keyof Form) => (e: { target: { value: string } }) =>
    setF((cur) => (cur ? { ...cur, [key]: e.target.value } : cur));
  const v = f ?? toForm({} as Company);
  const mark = { borderColor: "var(--pend-mark)" };
  const missing = !!company && (!company.legal_name || !company.tax_id);
  const disabled = !f || !canEdit;

  return (
    <>
      <div className="head">
        <div>
          <h1>{C.title}</h1>
          <p className="sub">{C.sub}</p>
        </div>
      </div>
      {error && (
        <div className="banner fault" role="alert">
          <Info className="i" aria-hidden="true" />
          <div className="grow">
            <b>{C.loadError}</b>
          </div>
          <button type="button" className="btn" onClick={() => refetch()} disabled={isRefetching}>
            {C.retry}
          </button>
        </div>
      )}
      {missing && (
        <div className="banner warn">
          <Info className="i" aria-hidden="true" />
          <div className="grow">
            <b>{C.incompleteTitle}</b>
            {C.incompleteBody}
          </div>
        </div>
      )}
      <div className="grid-2">
        <div className="stack">
          <div className="mcard card-pad">
            <h2 style={{ marginBottom: 14 }}>{C.profile}</h2>
            <form
              className="form"
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
            >
              <div className="row-2">
                <div className="field">
                  <label htmlFor="sn">{C.fields.name}</label>
                  <input
                    className="inp"
                    id="sn"
                    autoComplete="organization"
                    value={v.name}
                    onChange={set("name")}
                    disabled={disabled}
                  />
                </div>
                <div className="field">
                  <label htmlFor="sl">{C.fields.legal}</label>
                  <input
                    className="inp"
                    id="sl"
                    value={v.legal_name}
                    onChange={set("legal_name")}
                    style={company && !company.legal_name ? mark : undefined}
                    disabled={disabled}
                  />
                </div>
              </div>
              <div className="row-2">
                <div className="field">
                  <label htmlFor="sp">{C.fields.phone}</label>
                  <input
                    className="inp"
                    id="sp"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    value={v.phone}
                    onChange={set("phone")}
                    disabled={disabled}
                  />
                </div>
                <div className="field">
                  <label htmlFor="se">{C.fields.email}</label>
                  <input
                    className="inp"
                    id="se"
                    type="email"
                    autoComplete="email"
                    value={v.email}
                    onChange={set("email")}
                    disabled={disabled}
                  />
                </div>
              </div>
              <div className="field">
                <label htmlFor="sa">{C.fields.address}</label>
                <input
                  className="inp"
                  id="sa"
                  autoComplete="street-address"
                  value={v.address}
                  onChange={set("address")}
                  disabled={disabled}
                />
              </div>
              <div className="row-2">
                <div className="field">
                  <label htmlFor="sm">{C.fields.taxId}</label>
                  <input
                    className="inp"
                    id="sm"
                    placeholder={C.fields.taxIdPlaceholder}
                    value={v.tax_id}
                    onChange={set("tax_id")}
                    style={company && !company.tax_id ? mark : undefined}
                    disabled={disabled}
                  />
                </div>
                <div className="field">
                  <label htmlFor="sc">{C.fields.currency}</label>
                  <select className="inp" id="sc" disabled>
                    <option>{C.fields.currencyValue}</option>
                  </select>
                </div>
              </div>
              <div className="row-2">
                <div className="field">
                  <label htmlFor="sv">{C.fields.vat}</label>
                  <input
                    className="inp"
                    id="sv"
                    inputMode="decimal"
                    value={v.default_tax}
                    onChange={set("default_tax")}
                    disabled={disabled}
                  />
                </div>
                <div className="field">
                  <label htmlFor="sfodec">{C.fields.fodec}</label>
                  <select
                    className="inp"
                    id="sfodec"
                    value={v.default_fodec_rate}
                    onChange={set("default_fodec_rate")}
                    disabled={disabled}
                  >
                    <option value="0">0</option>
                    <option value="1">1</option>
                  </select>
                  <span className="hint">{C.fields.fodecHint}</span>
                </div>
              </div>
              <div className="row-2">
                <div className="field">
                  <label htmlFor="sd">{C.fields.validity}</label>
                  <input
                    className="inp"
                    id="sd"
                    inputMode="numeric"
                    value={v.default_quote_validity_days}
                    onChange={set("default_quote_validity_days")}
                    disabled={disabled}
                  />
                </div>
              </div>
              <div className="field">
                <label htmlFor="st">{C.fields.terms}</label>
                <textarea
                  className="inp"
                  id="st"
                  aria-describedby="st-hint"
                  value={v.payment_terms}
                  onChange={set("payment_terms")}
                  disabled={disabled}
                />
                <span className="hint" id="st-hint">
                  {C.fields.termsHint}
                </span>
              </div>
              {canEdit ? (
                <div>
                  <button type="submit" className="btn btn-dark" disabled={busy || disabled}>
                    {C.save}
                  </button>
                </div>
              ) : (
                <p className="muted" style={{ margin: 0 }}>
                  {C.readOnly}
                </p>
              )}
            </form>
          </div>
          {can("members.manage") && <MembersCard />}
          <PasswordCard />
        </div>
        <div className="stack">
          <SubscriptionSettingsCard />
          <div className="mcard card-pad">
            <h2 style={{ marginBottom: 6 }}>{C.documents}</h2>
            <p className="muted" style={{ margin: "0 0 14px" }}>
              {C.documentsSub}
            </p>
            <Link className="btn" to="/settings/documents">
              <FileText className="i" aria-hidden="true" />
              {C.documentsLink}
            </Link>
          </div>
        </div>
      </div>
    </>
  );
}
