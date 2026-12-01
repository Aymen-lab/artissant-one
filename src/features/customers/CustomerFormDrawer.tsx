import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Info } from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/hooks/use-auth";
import { numericInputProps } from "@/components/ui/input";
import { BDrawer } from "@/shared/components/BDrawer";
import { toastUndo } from "@/shared/lib/toast";
import { archiveCustomer, restoreCustomer, saveCustomer } from "./customers.api";
import { useCustomers } from "./customers.hooks";
import type {
  Customer,
  CustomerDuplicate,
  CustomerFormValues,
  CustomerType,
} from "./customers.types";
import { CUSTOMERS_COPY as C } from "./customers.copy";

export type CustomerFormDrawerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The customer to edit; undefined creates a new one. */
  customer?: Customer;
  /** Called with the saved customer. Without it, a new customer opens its page (prototype). */
  onSaved?: (customer: Customer) => void;
};

type Wa = "same" | "other" | "none";

type Form = {
  type: CustomerType | "";
  name: string;
  legal: string;
  taxId: string;
  phone: string;
  wa: Wa;
  waNumber: string;
  address: string;
  notes: string;
};

const digits = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");

function initial(c?: Customer): Form {
  if (!c) {
    return {
      type: "particulier",
      name: "",
      legal: "",
      taxId: "",
      phone: "",
      wa: "same",
      waNumber: "",
      address: "",
      notes: "",
    };
  }
  const wa: Wa = !c.whatsapp
    ? "none"
    : !c.phone || digits(c.whatsapp) === digits(c.phone)
      ? "same"
      : "other";
  return {
    type: c.customer_type ?? "",
    name: c.name ?? "",
    legal: c.legal_name ?? "",
    taxId: c.tax_id ?? "",
    phone: c.phone ?? "",
    wa,
    waNumber: wa === "other" ? (c.whatsapp ?? "") : "",
    address: c.address ?? "",
    notes: c.notes ?? "",
  };
}

function Seg<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
}) {
  return (
    <div className="segc" role="group" aria-label={label}>
      {options.map(([v, l]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>
          {l}
        </button>
      ))}
    </div>
  );
}

/**
 * Client form (prototype sales.js clientForm): create or edit a customer in the drawer, with the
 * duplicate warning and, when editing, the archive step. Writes go through the role-checked RPCs.
 */
export function CustomerFormDrawer({
  open,
  onOpenChange,
  customer,
  onSaved,
}: CustomerFormDrawerProps) {
  const { profile, can } = useAuth();
  const cid = profile?.company_id;
  const qc = useQueryClient();
  const nav = useNavigate();
  const { pathname } = useLocation();
  const isNew = !customer;
  const { data: all = [] } = useCustomers(open && isNew ? cid : null);

  const [f, setF] = useState<Form>(() => initial(customer));
  const [nameErr, setNameErr] = useState(false);
  const [dupOk, setDupOk] = useState(false);
  const [serverDups, setServerDups] = useState<CustomerDuplicate[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"form" | "archive">("form");

  useEffect(() => {
    if (!open) return;
    setF(initial(customer));
    setNameErr(false);
    setDupOk(false);
    setServerDups(null);
    setMode("form");
    // Reset on each opening only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, customer?.id]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((s) => ({ ...s, [k]: v }));

  // Prototype: a new customer whose name looks like an existing one shows the warning while typing.
  const nameHit = useMemo(() => {
    const v = f.name.trim().toLowerCase();
    if (!isNew || v.length <= 3) return null;
    return all.find((x) => x.name.toLowerCase().includes(v)) ?? null;
  }, [all, f.name, isNew]);

  const dups: { id: string; name: string; detail?: string }[] = serverDups
    ? serverDups.map((d) => ({
        id: d.id,
        name: d.name,
        detail: C.sameField(d.matched_on) + (d.archived ? C.archivedMark : ""),
      }))
    : nameHit
      ? [{ id: nameHit.id, name: nameHit.name }]
      : [];

  const refresh = (id?: string) => {
    void qc.invalidateQueries({ queryKey: ["customers"] });
    if (id) void qc.invalidateQueries({ queryKey: ["customer", id] });
    void qc.invalidateQueries({ queryKey: ["dashboard", cid] });
    void qc.invalidateQueries({ queryKey: ["dashboard-actions", cid] });
  };

  const save = async () => {
    const name = f.name.trim();
    if (!name) {
      setNameErr(true);
      document.getElementById("cn")?.focus();
      return;
    }
    if (dups.length && !dupOk) {
      setDupOk(true);
      return;
    }
    if (!cid) return;
    const entreprise = f.type === "entreprise";
    const values: CustomerFormValues = {
      name,
      phone: f.phone.trim(),
      whatsapp: f.wa === "none" ? "" : f.wa === "other" ? f.waNumber.trim() : f.phone.trim(),
      address: f.address.trim(),
      notes: f.notes,
      ...(f.type ? { customer_type: f.type } : {}),
      ...(entreprise ? { legal_name: f.legal.trim(), tax_id: f.taxId.trim() } : {}),
    };
    setBusy(true);
    try {
      const result = await saveCustomer({
        companyId: cid,
        values,
        editingId: customer?.id,
        // The user saw the server's matches and confirmed it is another customer (FR-005).
        allowDuplicate: !!serverDups && dupOk,
        onDuplicate: "return",
      });
      if (result.status === "duplicates") {
        setServerDups(result.duplicates);
        setDupOk(true);
        return;
      }
      const saved: Customer = {
        status: "lead",
        risk_level: "low",
        ...customer,
        ...values,
        customer_type: values.customer_type ?? customer?.customer_type ?? null,
        legal_name: values.legal_name ?? customer?.legal_name ?? null,
        tax_id: values.tax_id ?? customer?.tax_id ?? null,
        id: result.id,
      };
      refresh(result.id);
      onOpenChange(false);
      toast(isNew ? C.added : C.saved);
      if (onSaved) onSaved(saved);
      else if (isNew) void nav({ to: "/customers/$id", params: { id: result.id } });
    } catch (e) {
      toast.error((e as Error)?.message || C.saveFailed);
    } finally {
      setBusy(false);
    }
  };

  const archive = async () => {
    if (!customer) return;
    setBusy(true);
    try {
      await archiveCustomer(customer.id);
      refresh(customer.id);
      onOpenChange(false);
      toastUndo(C.archived, () => {
        void restoreCustomer(customer.id)
          .then(() => {
            refresh(customer.id);
            toast(C.restored);
          })
          .catch((e: Error) => toast.error(e.message));
      });
      if (pathname !== "/customers") void nav({ to: "/customers" });
    } catch (e) {
      toast.error((e as Error)?.message || C.archiveFailed);
    } finally {
      setBusy(false);
    }
  };

  if (mode === "archive" && customer) {
    return (
      <BDrawer
        open={open}
        onOpenChange={onOpenChange}
        title={C.archiveTitle}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setMode("form")}>
              {C.cancel}
            </button>
            <button type="button" className="btn btn-dark" disabled={busy} onClick={archive}>
              {C.archive}
            </button>
          </>
        }
      >
        <p style={{ margin: 0 }}>{C.archiveText(customer.name)}</p>
      </BDrawer>
    );
  }

  return (
    <BDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={isNew ? C.dialogNew : C.dialogEdit}
      footer={
        <>
          {!isNew && can("customer.archive") && (
            <button
              type="button"
              className="btn btn-danger"
              style={{ marginInlineEnd: "auto" }}
              onClick={() => setMode("archive")}
            >
              {C.archive}
            </button>
          )}
          <button type="button" className="btn" onClick={() => onOpenChange(false)}>
            {C.cancel}
          </button>
          <button type="button" className="btn btn-dark" disabled={busy} onClick={save}>
            {dups.length && dupOk ? C.saveAnyway : isNew ? C.add : C.save}
          </button>
        </>
      }
    >
      <div className="form">
        <div className="field">
          <span className="flabel">{C.customerType}</span>
          <Seg<CustomerType | "">
            label={C.customerType}
            value={f.type}
            options={[
              ["particulier", C.type.particulier],
              ["entreprise", C.type.entreprise],
            ]}
            onChange={(v) => set("type", v)}
          />
          {!f.type && (
            <span className="hint" style={{ color: "var(--pend)" }}>
              {C.typeHint}
            </span>
          )}
        </div>
        <div className="field">
          <label htmlFor="cn">{C.name}</label>
          <input
            className="inp"
            id="cn"
            data-autofocus=""
            autoComplete="off"
            value={f.name}
            aria-invalid={nameErr || undefined}
            aria-describedby={nameErr ? "cnErr" : undefined}
            onChange={(e) => {
              set("name", e.target.value);
              setNameErr(false);
              if (!serverDups) setDupOk(false);
            }}
          />
          {nameErr && (
            <span className="err" id="cnErr">
              {C.nameRequired}
            </span>
          )}
        </div>
        {dups.length > 0 && (
          <div className="banner warn" style={{ margin: 0 }} role="status">
            <Info className="i" aria-hidden="true" />
            <div className="grow">
              <b>{C.duplicateTitle}</b>
              {dups.map((d, i) => (
                <span key={d.id}>
                  {i > 0 ? ", " : ""}
                  {d.name}
                  {d.detail}
                </span>
              ))}
            </div>
            <button
              type="button"
              className="btn"
              onClick={() => {
                onOpenChange(false);
                void nav({ to: "/customers/$id", params: { id: dups[0].id } });
              }}
            >
              {C.open}
            </button>
          </div>
        )}
        {f.type === "entreprise" && (
          <div className="row-2">
            <div className="field">
              <label htmlFor="cl">{C.legalName}</label>
              <input
                className="inp"
                id="cl"
                value={f.legal}
                onChange={(e) => set("legal", e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="cm">{C.taxId}</label>
              <input
                className="inp"
                id="cm"
                value={f.taxId}
                onChange={(e) => {
                  set("taxId", e.target.value);
                  setServerDups(null);
                  setDupOk(false);
                }}
              />
            </div>
          </div>
        )}
        <div className="row-2">
          <div className="field">
            <label htmlFor="cp">{C.phone}</label>
            <input
              className="inp"
              id="cp"
              {...numericInputProps("phone")}
              value={f.phone}
              onChange={(e) => {
                set("phone", e.target.value);
                setServerDups(null);
                setDupOk(false);
              }}
            />
          </div>
          <div className="field">
            <span className="flabel">{C.whatsappField}</span>
            <Seg<Wa>
              label={C.whatsappField}
              value={f.wa}
              options={[
                ["same", C.sameNumber],
                // Only for a stored WhatsApp number that differs from the phone, so it is kept.
                ...(f.wa === "other" || initial(customer).wa === "other"
                  ? ([["other", C.otherNumber]] as [Wa, string][])
                  : []),
                ["none", C.noWhatsapp],
              ]}
              onChange={(v) => set("wa", v)}
            />
          </div>
        </div>
        {f.wa === "other" && (
          <div className="field">
            <label htmlFor="cw">{C.whatsappNumber}</label>
            <input
              className="inp"
              id="cw"
              {...numericInputProps("phone")}
              value={f.waNumber}
              onChange={(e) => set("waNumber", e.target.value)}
            />
          </div>
        )}
        <div className="field">
          <label htmlFor="ca">{C.address}</label>
          <input
            className="inp"
            id="ca"
            autoComplete="street-address"
            value={f.address}
            onChange={(e) => set("address", e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="cno">{C.notes}</label>
          <textarea
            className="inp"
            id="cno"
            value={f.notes}
            onChange={(e) => set("notes", e.target.value)}
          />
        </div>
      </div>
    </BDrawer>
  );
}
