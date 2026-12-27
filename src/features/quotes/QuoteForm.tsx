import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useBlocker, useNavigate } from "@tanstack/react-router";
import { Check, Plus, X } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { BDrawer } from "@/shared/components/BDrawer";
import { usePageHeader, type HeaderCrumb } from "@/shared/components/PageHeader";
import { todayIso } from "@/shared/lib/format";
import { rpcErrorMessage } from "@/shared/lib/rpc-errors";
import { toastUndo } from "@/shared/lib/toast";
import { advanceRequestAmount } from "@/features/payments/payment-states";
import { CustomerFormDrawer } from "@/features/customers/CustomerFormDrawer";
import { productToQuoteLine } from "@/features/products/products.helpers";
import type { Product } from "@/features/products/products.types";
import { calculateQuoteTotals, emptyQuoteLine, lineError } from "./quote-calculations";
import { QUOTE_EDITOR_COPY as C } from "./quote-editor.copy";
import { createQuoteWithLines } from "./quotes.api";
import { QuoteLineEditor } from "./QuoteLineEditor";
import { QuoteTotalsCard } from "./QuoteTotalsCard";
import type {
  AdvanceRequestMode,
  QuoteCustomerOption,
  QuoteDetails,
  QuoteFormInitialValues,
  QuoteFormValues,
  QuoteLineDraft,
} from "./quote.types";

type QuoteFormProps = {
  mode?: "create" | "edit";
  companyId?: string | null;
  userId?: string;
  customers: QuoteCustomerOption[];
  initialValues?: QuoteFormInitialValues;
  /** Customer preselected on a new quote (`?c=` from a customer page). */
  defaultCustomerId?: string;
  /** Page h1 ("Nouveau devis", "Modifier DEV-…", "Avenant DEV-…"). */
  heading: string;
  crumbs: HeaderCrumb[];
  /** Where "Annuler" leads. */
  cancelTo: { to: string; params?: Record<string, string> };
  /** Quote opened after saving (the root quote for an amendment). */
  doneQuoteId?: string;
  /** Read-only editor (sent, accepted, archived or invoiced quote) with its banner. */
  locked?: boolean;
  /** Avenant: the customer is the one of the original quote and cannot change (I4). */
  customerLocked?: boolean;
  banner?: ReactNode;
  onSubmit?: (values: QuoteFormValues) => Promise<{ id: string }>;
};

/** Quote editor (prototype sales.js "/devis/nouveau" and "/devis/:id/modifier"). */
export function QuoteForm({
  mode = "create",
  companyId,
  userId,
  customers,
  initialValues,
  defaultCustomerId,
  heading,
  crumbs,
  cancelTo,
  doneQuoteId,
  locked = false,
  customerLocked = false,
  banner,
  onSubmit,
}: QuoteFormProps) {
  const nav = useNavigate();
  const { can } = useAuth();
  const isNew = mode === "create";

  const [customerId, setCustomerId] = useState(
    initialValues?.customerId ?? defaultCustomerId ?? "",
  );
  const [project, setProject] = useState(initialValues?.project ?? "");
  const [notes, setNotes] = useState(initialValues?.notes ?? "");
  const [conditions, setConditions] = useState(initialValues?.conditions ?? "");
  const [discount, setDiscount] = useState(initialValues?.discount ?? 0);
  const [transport, setTransport] = useState(initialValues?.transport ?? 0);
  const [installation, setInstallation] = useState(initialValues?.installation ?? 0);
  const [taxRate, setTaxRate] = useState<number | null>(initialValues?.taxRate ?? null);
  const [details, setDetails] = useState<QuoteDetails>(initialValues?.details ?? {});
  const [lines, setLines] = useState<QuoteLineDraft[]>(initialValues?.lines ?? []);
  const [extraCustomers, setExtraCustomers] = useState<QuoteCustomerOption[]>([]);
  const [customerDrawer, setCustomerDrawer] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [focusToken, setFocusToken] = useState(0);

  // Prototype window.leaveGuard: any edit marks the draft dirty until it is saved.
  const dirty = useRef(false);
  const touch = () => {
    dirty.current = true;
  };
  const blocker = useBlocker({
    shouldBlockFn: () => dirty.current,
    enableBeforeUnload: () => dirty.current,
    withResolver: true,
  });

  const { data: company } = useQuery({
    queryKey: ["company-quote-defaults", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("companies")
        .select("default_tax, default_fodec_rate, default_quote_validity_days, payment_terms")
        .eq("id", companyId!)
        .single();
      if (error) throw error;
      return data;
    },
  });

  // New quote: start from the company defaults (VAT, terms, validity), as the prototype does.
  const prefilled = useRef(false);
  useEffect(() => {
    if (!isNew || !company || prefilled.current) return;
    prefilled.current = true;
    if (company.default_tax != null) setTaxRate((t) => t ?? Number(company.default_tax));
    if (company.payment_terms) setConditions((c) => c || company.payment_terms || "");
    setDetails((d) => {
      // New quotes ask for a 50 % advance by default (the backend default since the deadlines change).
      const advance = d.advance_request_mode
        ? {}
        : { advance_request_mode: "percent" as const, advance_request_value: 50 };
      // FODEC: the company default (D18); 0 when not configured.
      const fodec =
        d.fodec_rate == null ? { fodec_rate: Number(company.default_fodec_rate ?? 0) } : {};
      if (d.valid_until) return { ...d, ...advance, ...fodec };
      const until = new Date(`${todayIso()}T12:00:00`);
      until.setDate(until.getDate() + Number(company.default_quote_validity_days || 30));
      return { ...d, ...advance, ...fodec, valid_until: until.toISOString().slice(0, 10) };
    });
  }, [company, isNew]);

  const fodecRate = Number(details.fodec_rate ?? 0);
  const totals = useMemo(
    () =>
      calculateQuoteTotals({
        lines,
        discount,
        transport,
        installation,
        taxRate: taxRate ?? 0,
        fodecRate,
      }),
    [lines, discount, transport, installation, taxRate, fodecRate],
  );

  const advanceMode: AdvanceRequestMode = details.advance_request_mode ?? "none";
  const advanceValue = Number(details.advance_request_value ?? 0);
  const advanceAmount = advanceRequestAmount({
    mode: advanceMode,
    value: advanceValue,
    totalTtc: totals.total,
  });
  const advanceTooHigh = advanceAmount > 0 && advanceAmount >= totals.total;

  const lineErrors = lines.map(lineError);
  const shownLineErrors = submitted ? lineErrors : [];
  const allCustomers = [
    ...customers,
    ...extraCustomers.filter((x) => !customers.some((c) => c.id === x.id)),
  ];

  const setDetail = (key: keyof QuoteDetails, value: string) => {
    touch();
    setDetails((d) => ({ ...d, [key]: value }));
  };
  const setLine = (i: number, patch: Partial<QuoteLineDraft>) => {
    touch();
    setLines((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  };
  const addFree = () => {
    touch();
    setLines((ls) => {
      const prev = ls[ls.length - 1];
      const unit = prev && prev.unit !== "forfait" ? prev.unit : "m2";
      return [...ls, { ...emptyQuoteLine(), category: "Autre", unit }];
    });
    setFocusToken((t) => t + 1);
  };
  const addProduct = (p: Product) => {
    touch();
    // Dimensions start empty: the user measures, the catalogue never guesses (prototype).
    const line = productToQuoteLine(p);
    setLines((ls) => [...ls, { ...line, unit: line.unit === "forfait" ? "piece" : line.unit }]);
    setFocusToken((t) => t + 1);
  };
  const removeLine = (i: number) => {
    touch();
    const gone = lines[i];
    setLines((ls) => ls.filter((_, idx) => idx !== i));
    toastUndo(C.lines.removed, () => setLines((ls) => [...ls.slice(0, i), gone, ...ls.slice(i)]));
  };
  const setAdvanceMode = (m: AdvanceRequestMode) => {
    touch();
    setDetails((d) => ({
      ...d,
      advance_request_mode: m,
      advance_request_value:
        m === "none" ? null : d.advance_request_value || (m === "percent" ? 50 : 0),
    }));
  };

  const focusFirstError = () =>
    setTimeout(() => {
      const err = document.querySelector("#main .err:not([hidden])");
      const target =
        err?.closest(".field, td")?.querySelector<HTMLElement>("input, select") ??
        document.querySelector<HTMLElement>("#fc");
      target?.focus();
    }, 0);

  const save = async () => {
    if (locked || busy) return;
    setSubmitted(true);
    const bad = !customerId || !lines.length || lineErrors.some(Boolean) || advanceTooHigh;
    if (bad) {
      toast(C.checkFields);
      focusFirstError();
      return;
    }
    const other =
      totals.total < 0
        ? C.totals.negativeTotal
        : advanceMode !== "none" && !(advanceValue > 0)
          ? C.totals.advanceMissing
          : advanceMode === "percent" && advanceValue > 100
            ? C.totals.advancePctMax
            : taxRate == null && company?.default_tax == null
              ? C.totals.vatMissing
              : null;
    if (other) return void toast.error(other);
    if (!companyId) return;
    setBusy(true);
    try {
      const values: QuoteFormValues = {
        customerId,
        project,
        notes,
        conditions,
        discount,
        transport,
        installation,
        taxRate,
        lines,
        totals,
        details,
      };
      const quote = onSubmit
        ? await onSubmit(values)
        : await createQuoteWithLines({ companyId, ...values, createdBy: userId });
      dirty.current = false;
      toast(isNew ? C.created : C.saved);
      nav({ to: "/quotes/$id", params: { id: doneQuoteId ?? quote.id } });
    } catch (e) {
      toast.error(rpcErrorMessage(e, e instanceof Error ? e.message : C.saveFailed));
    } finally {
      setBusy(false);
    }
  };

  usePageHeader({
    title: heading,
    ownHead: true,
    crumbs,
    actions: [
      { label: C.cancel, icon: X, to: cancelTo.to, params: cancelTo.params },
      {
        label: busy ? (isNew ? C.creating : C.saving) : isNew ? C.create : C.save,
        icon: Check,
        primary: true,
        disabled: locked || busy || !can("quote.draft"),
        onClick: () => void save(),
      },
    ],
  });

  const I = C.info;
  const N = C.notes;
  return (
    <>
      <h1>{heading}</h1>
      {banner}
      <div className="grid-2" style={{ gridTemplateColumns: "minmax(0,1fr) 320px" }}>
        <div className="stack" inert={locked} style={locked ? { opacity: 0.6 } : undefined}>
          <div className="mcard card-pad">
            <h2 style={{ marginBottom: 14 }}>{I.title}</h2>
            <div className="form">
              <div className="field">
                <label htmlFor="fc">{I.customer}</label>
                <div style={{ display: "flex", gap: 8 }}>
                  <select
                    className="inp"
                    id="fc"
                    value={customerId}
                    disabled={customerLocked}
                    aria-invalid={submitted && !customerId ? true : undefined}
                    onChange={(e) => {
                      touch();
                      setCustomerId(e.target.value);
                    }}
                  >
                    <option value="">{I.chooseCustomer}</option>
                    {allCustomers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  {can("customer.create") && !customerLocked && (
                    <button
                      type="button"
                      className="btn fc-new"
                      style={{ flex: "none" }}
                      aria-label={I.newCustomer}
                      onClick={() => setCustomerDrawer(true)}
                    >
                      <Plus className="i" aria-hidden="true" />
                      <span>{I.newCustomer}</span>
                    </button>
                  )}
                </div>
                <span className="err" hidden={!submitted || !!customerId}>
                  {I.customerRequired}
                </span>
              </div>
              <div className="row-2">
                <div className="field">
                  <label htmlFor="fp">{I.project}</label>
                  <input
                    className="inp"
                    id="fp"
                    value={project}
                    placeholder={I.projectPlaceholder}
                    onChange={(e) => {
                      touch();
                      setProject(e.target.value);
                    }}
                  />
                </div>
                <div className="field">
                  <label htmlFor="fs">{I.site}</label>
                  <input
                    className="inp"
                    id="fs"
                    value={details.installation_address ?? ""}
                    onChange={(e) => setDetail("installation_address", e.target.value)}
                  />
                </div>
              </div>
              <div className="row-2">
                <div className="field">
                  <label htmlFor="fct">{I.contact}</label>
                  <input
                    className="inp"
                    id="fct"
                    value={details.site_contact_name ?? ""}
                    onChange={(e) => setDetail("site_contact_name", e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="fph">{I.phone}</label>
                  <input
                    className="inp"
                    id="fph"
                    inputMode="tel"
                    value={details.site_contact_phone ?? ""}
                    onChange={(e) => setDetail("site_contact_phone", e.target.value)}
                  />
                </div>
              </div>
            </div>
          </div>

          <QuoteLineEditor
            companyId={companyId}
            lines={lines}
            lineTotals={totals.lineTotals}
            errors={shownLineErrors}
            missingLines={submitted}
            fodec={fodecRate > 0}
            focusToken={focusToken}
            onAddFree={addFree}
            onAddProduct={addProduct}
            onRemove={removeLine}
            onSetLine={setLine}
          />

          <div className="mcard card-pad">
            <h2 style={{ marginBottom: 14 }}>{N.title}</h2>
            <div className="form">
              <div className="field">
                <label htmlFor="fnote">{N.printed}</label>
                <textarea
                  className="inp"
                  id="fnote"
                  value={details.customer_notes ?? ""}
                  onChange={(e) => setDetail("customer_notes", e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="fterms">{N.terms}</label>
                <textarea
                  className="inp"
                  id="fterms"
                  value={conditions}
                  onChange={(e) => {
                    touch();
                    setConditions(e.target.value);
                  }}
                />
              </div>
              <div className="field">
                <label htmlFor="fint">{N.internal}</label>
                <textarea
                  className="inp"
                  id="fint"
                  placeholder={N.internalPlaceholder}
                  value={notes}
                  onChange={(e) => {
                    touch();
                    setNotes(e.target.value);
                  }}
                />
              </div>
            </div>
          </div>
        </div>

        <QuoteTotalsCard
          discount={discount}
          transport={transport}
          installation={installation}
          taxRate={taxRate}
          fodecRate={fodecRate}
          totals={totals}
          advanceMode={advanceMode}
          advanceValue={advanceValue}
          advanceAmount={advanceAmount}
          advanceTooHigh={submitted && advanceTooHigh}
          validUntil={details.valid_until ?? ""}
          locked={locked}
          onDiscountChange={(v) => {
            touch();
            setDiscount(v);
          }}
          onTransportChange={(v) => {
            touch();
            setTransport(v);
          }}
          onInstallationChange={(v) => {
            touch();
            setInstallation(v);
          }}
          onTaxRateChange={(v) => {
            touch();
            setTaxRate(v);
          }}
          onFodecRateChange={(v) => {
            touch();
            setDetails((d) => ({ ...d, fodec_rate: v }));
          }}
          onAdvanceModeChange={setAdvanceMode}
          onAdvanceValueChange={(v) => {
            touch();
            setDetails((d) => ({ ...d, advance_request_value: v }));
          }}
          onValidUntilChange={(v) => setDetail("valid_until", v)}
        />
      </div>

      <CustomerFormDrawer
        open={customerDrawer}
        onOpenChange={setCustomerDrawer}
        onSaved={(c: QuoteCustomerOption) => {
          touch();
          setExtraCustomers((xs) => [...xs, { id: c.id, name: c.name }]);
          setCustomerId(c.id);
        }}
      />

      <BDrawer
        open={blocker.status === "blocked"}
        onOpenChange={(open) => !open && blocker.reset?.()}
        title={C.leave.title}
        footer={
          <>
            <button type="button" className="btn" onClick={() => blocker.reset?.()}>
              {C.leave.stay}
            </button>
            <button type="button" className="btn btn-danger" onClick={() => blocker.proceed?.()}>
              {C.leave.leave}
            </button>
          </>
        }
      >
        <p style={{ margin: 0 }}>{C.leave.text}</p>
      </BDrawer>
    </>
  );
}
