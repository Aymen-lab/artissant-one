import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { createPortal } from "react-dom";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image as ImageIcon, Info, Pencil, Printer, Upload } from "lucide-react";
import { toast } from "sonner";

import { Segmented } from "@/components/ui/segmented";
import { useAuth } from "@/hooks/use-auth";
import { usePageHeader } from "@/shared/components/PageHeader";
import {
  DEFAULT_DOC_SETTINGS,
  fromCompany,
  type DocSettings,
  type DocTemplate,
} from "@/shared/documents/doc-settings";
import { useDocAssetUrl } from "@/shared/documents/use-doc-asset-url";
import { fetchInvoiceDetail } from "@/features/invoices/invoices.api";
import { invoiceDocModel } from "@/features/invoices/invoice-doc-model";
import { invoiceMoney, invoiceTotal } from "@/features/invoices/invoice-domain";
import { DocSheet, InvoiceDocument } from "@/features/invoices/InvoiceDocument";
import { fetchQuoteDetail } from "@/features/quotes/quotes.api";
import { QuoteDocument } from "@/features/quotes/QuoteDocument";
import {
  fetchCompany,
  fetchPreviewDocumentIds,
  updateDocumentSettings,
  uploadDocAsset,
  type DocumentSettingsUpdate,
} from "./settings.api";
import { SETTINGS_COPY } from "./settings.copy";

const C = SETTINGS_COPY.doc;
const SAVE_DELAY = 700;
const MAX_BYTES = 1024 * 1024;
const ACCEPTED = /^image\/(png|jpeg|svg\+xml)$/;

type AssetKind = "logo" | "stamp";
type PvKind = "f" | "q";

/** DocSettings key -> update_document_settings payload key (companies column). */
const COLUMN = {
  template: "doc_template",
  accent: "doc_accent",
  logoPath: "doc_logo_path",
  stampPath: "doc_stamp_path",
  rc: "doc_rc",
  bank: "doc_bank_name",
  rib: "doc_rib",
  preprinted: "doc_preprinted",
  mt: "doc_margin_top_mm",
  mb: "doc_margin_bottom_mm",
  words: "doc_amount_in_words",
} as const satisfies Record<keyof DocSettings, keyof DocumentSettingsUpdate>;

/** Prototype `mm()`: whole millimetres between 0 and 120, the default when unreadable. */
const clampMm = (v: string, d: number) => {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? Math.min(120, Math.max(0, n)) : d;
};

/**
 * Mise en page des documents (prototype docs.js `#/parametres/documents`): template, colour, logo,
 * stamp, pre-printed paper and legal mentions, saved live, with a preview on the latest real
 * invoice or quote. Owner/Admin edit; the other roles see the settings read-only.
 */
export function DocumentSettingsPage() {
  const { profile, can } = useAuth();
  const cid = profile?.company_id;
  const canEdit = can("settings.company_basic");
  const qc = useQueryClient();
  const [pvKind, setPvKind] = useState<PvKind>("f");
  const [printing, setPrinting] = useState(false);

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

  // Local copy edited live; the server copy is only read once (later refetches must not overwrite
  // what is being typed). `saved` mirrors the last state the database accepted.
  const [s, setS] = useState<DocSettings | null>(null);
  const saved = useRef<DocSettings>(DEFAULT_DOC_SETTINGS);
  const [mtRaw, setMtRaw] = useState("");
  const [mbRaw, setMbRaw] = useState("");
  useEffect(() => {
    if (!company || s) return;
    const init = fromCompany(company);
    saved.current = init;
    setS(init);
    setMtRaw(String(init.mt));
    setMbRaw(String(init.mb));
  }, [company, s]);

  const pending = useRef<Partial<DocSettings>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chain = useRef<Promise<boolean>>(Promise.resolve(true));
  const [saveError, setSaveError] = useState<string | null>(null);

  const flush = (okMessage: string = C.saved) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const patch = pending.current;
    pending.current = {};
    const keys = Object.keys(patch) as (keyof DocSettings)[];
    if (!keys.length) return chain.current;
    const payload: Record<string, unknown> = {};
    for (const k of keys) payload[COLUMN[k]] = patch[k];
    // Saves run one after the other so an older patch never lands after a newer one.
    chain.current = chain.current.then(async () => {
      try {
        await updateDocumentSettings(payload as DocumentSettingsUpdate);
        saved.current = { ...saved.current, ...patch };
        setSaveError(null);
        toast(okMessage);
        void qc.invalidateQueries({ queryKey: ["company"] });
        return true;
      } catch (e: unknown) {
        // Show what is really stored: the refused keys go back to their saved value.
        const back = Object.fromEntries(keys.map((k) => [k, saved.current[k]]));
        setS((cur) => (cur ? { ...cur, ...back } : cur));
        if ("mt" in back) setMtRaw(String(saved.current.mt));
        if ("mb" in back) setMbRaw(String(saved.current.mb));
        setSaveError(e instanceof Error && e.message ? e.message : C.saveError);
        return false;
      }
    });
    return chain.current;
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;
  // Leaving the page saves what is still waiting for the debounce.
  useEffect(() => () => void flushRef.current(), []);

  const update = (patch: Partial<DocSettings>, now?: { ok: string }) => {
    if (!canEdit) return Promise.resolve(false);
    setS((cur) => (cur ? { ...cur, ...patch } : cur));
    Object.assign(pending.current, patch);
    if (now) return flush(now.ok);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flushRef.current(), SAVE_DELAY);
    return Promise.resolve(true);
  };

  // ---- Logo and stamp ----
  const [assetErr, setAssetErr] = useState<Record<AssetKind, string | null>>({
    logo: null,
    stamp: null,
  });
  const [uploading, setUploading] = useState<AssetKind | null>(null);
  const onFile = (kind: AssetKind) => async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    setAssetErr((cur) => ({ ...cur, [kind]: null }));
    if (!file || !cid) return;
    const fail = (msg: string) => setAssetErr((cur) => ({ ...cur, [kind]: msg }));
    try {
      if (!ACCEPTED.test(file.type)) return fail(C.badType);
      if (file.size > MAX_BYTES) return fail(C.tooBig);
      setUploading(kind);
      let path: string;
      try {
        path = await uploadDocAsset(cid, kind, file);
      } catch {
        return fail(C.uploadFailed);
      }
      await update(kind === "logo" ? { logoPath: path } : { stampPath: path }, {
        ok: kind === "logo" ? C.logoImported : C.stampImported,
      });
    } finally {
      setUploading(null);
      input.value = "";
    }
  };
  const logoUrl = useDocAssetUrl(s?.logoPath);
  const stampUrl = useDocAssetUrl(s?.stampPath);

  // ---- Preview on real data ----
  const { data: ids } = useQuery({
    queryKey: ["doc-preview-ids", cid],
    enabled: !!cid,
    queryFn: () => fetchPreviewDocumentIds(cid!),
  });
  const invoicePv = useQuery({
    queryKey: ["invoice", ids?.invoiceId],
    enabled: !!cid && !!ids?.invoiceId && pvKind === "f",
    queryFn: () => fetchInvoiceDetail(ids!.invoiceId!, cid!),
  });
  const quotePv = useQuery({
    queryKey: ["quote", ids?.quoteId],
    enabled: !!cid && !!ids?.quoteId && pvKind === "q",
    queryFn: () => fetchQuoteDetail(ids!.quoteId!, cid!),
  });
  const invoiceModel = invoicePv.data
    ? invoiceDocModel(
        invoicePv.data,
        invoiceMoney({
          total: invoiceTotal(invoicePv.data.inv),
          payments: invoicePv.data.payments,
          deposits: invoicePv.data.deposits,
        }),
      )
    : null;
  const quoteDoc = quotePv.data;

  const doc = (heading: 1 | 2) =>
    !s
      ? null
      : pvKind === "f"
        ? invoiceModel && <InvoiceDocument model={invoiceModel} settings={s} heading={heading} />
        : quoteDoc && (
            <QuoteDocument
              quote={quoteDoc.q}
              lines={quoteDoc.lines}
              company={quoteDoc.company}
              settings={s}
              heading={heading}
            />
          );
  const ready = !!s && (pvKind === "f" ? !!invoiceModel : !!quoteDoc);

  usePageHeader({
    title: C.title,
    ownHead: true,
    crumbs: [{ label: SETTINGS_COPY.title, to: "/settings" }, { label: C.title }],
    actions: [
      {
        label: C.preview,
        icon: Printer,
        primary: true,
        disabled: !ready,
        onClick: () => setPrinting(true),
      },
    ],
  });

  // Prototype printDoc(): the A4 alone in #printArea, then the print dialog.
  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(false);
    window.addEventListener("afterprint", done);
    const t = setTimeout(() => window.print(), 50);
    return () => {
      clearTimeout(t);
      window.removeEventListener("afterprint", done);
    };
  }, [printing]);

  const v = s ?? DEFAULT_DOC_SETTINGS;
  const off = !s || !canEdit;
  const pvState =
    pvKind === "f"
      ? {
          loading: !ids || invoicePv.isLoading,
          failed: invoicePv.isError,
          none: ids && !ids.invoiceId,
        }
      : { loading: !ids || quotePv.isLoading, failed: quotePv.isError, none: ids && !ids.quoteId };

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
            <b>{SETTINGS_COPY.loadError}</b>
          </div>
          <button type="button" className="btn" onClick={() => refetch()} disabled={isRefetching}>
            {SETTINGS_COPY.retry}
          </button>
        </div>
      )}
      {saveError && (
        <div className="banner fault" role="alert">
          <Info className="i" aria-hidden="true" />
          <div className="grow">
            <b>{C.saveError}</b>
            {saveError !== C.saveError && saveError}
          </div>
        </div>
      )}
      {company && !canEdit && (
        <div className="banner">
          <Info className="i" aria-hidden="true" />
          <div className="grow">{C.readOnly}</div>
        </div>
      )}
      <div className="doc-set">
        <div className="stack">
          <div className="mcard card-pad">
            <h2 style={{ marginBottom: 14 }}>{C.model}</h2>
            <div className="form">
              <Segmented<DocTemplate>
                label={C.model}
                value={v.template}
                onChange={(template) => void update({ template })}
                options={(["classique", "moderne", "compact"] as const).map((t) => ({
                  value: t,
                  label: C.templates[t],
                  disabled: off,
                }))}
              />
              <div className="field">
                <span className="flabel">{C.color}</span>
                <div className="acc-row" role="group" aria-label={C.colorGroup}>
                  {C.accents.map(([c, l]) => (
                    <button
                      key={c}
                      type="button"
                      className="acc"
                      aria-label={l}
                      aria-pressed={c.toLowerCase() === v.accent.toLowerCase()}
                      style={{ background: c }}
                      disabled={off}
                      onClick={() => void update({ accent: c })}
                    />
                  ))}
                  <label className="acc acc-custom" title={C.otherColor}>
                    <input
                      type="color"
                      value={v.accent.toLowerCase()}
                      aria-label={C.otherColor}
                      disabled={off}
                      onChange={(e) => void update({ accent: e.target.value })}
                    />
                  </label>
                </div>
              </div>
            </div>
          </div>

          <div className="mcard card-pad">
            <h2 style={{ marginBottom: 14 }}>{C.assets}</h2>
            <div className="form">
              {(["logo", "stamp"] as const).map((kind) => {
                const url = kind === "logo" ? logoUrl : stampUrl;
                const path = kind === "logo" ? v.logoPath : v.stampPath;
                const errId = `${kind}Err`;
                return (
                  <div className="field" key={kind}>
                    <span className="flabel">{kind === "logo" ? C.logo : C.stamp}</span>
                    <div className="up-row">
                      <span className="thumb">
                        {url ? (
                          <img src={url} alt="" />
                        ) : kind === "logo" ? (
                          <ImageIcon className="i" aria-hidden="true" />
                        ) : (
                          <Pencil className="i" aria-hidden="true" />
                        )}
                      </span>
                      {canEdit && (
                        <>
                          <label className="btn" aria-disabled={uploading === kind || undefined}>
                            <Upload className="i" aria-hidden="true" />
                            {C.import}
                            <input
                              type="file"
                              accept={
                                kind === "logo"
                                  ? "image/png,image/jpeg,image/svg+xml"
                                  : "image/png,image/jpeg"
                              }
                              hidden
                              disabled={off || !!uploading}
                              aria-describedby={errId}
                              onChange={onFile(kind)}
                            />
                          </label>
                          {path && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-danger"
                              disabled={off || !!uploading}
                              onClick={() =>
                                void update(
                                  kind === "logo" ? { logoPath: null } : { stampPath: null },
                                )
                              }
                            >
                              {C.remove}
                            </button>
                          )}
                        </>
                      )}
                    </div>
                    <span className="hint">{kind === "logo" ? C.logoHint : C.stampHint}</span>
                    <span className="err" id={errId} role="alert" hidden={!assetErr[kind]}>
                      {assetErr[kind]}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mcard card-pad">
            <h2 style={{ marginBottom: 14 }}>{C.paper}</h2>
            <div className="form">
              <label className="check">
                <input
                  type="checkbox"
                  checked={v.preprinted}
                  disabled={off}
                  onChange={(e) => void update({ preprinted: e.target.checked })}
                />
                <span>
                  {C.preprinted}
                  <small className="muted" style={{ display: "block" }}>
                    {C.preprintedHint}
                  </small>
                </span>
              </label>
              <div className="row-2" hidden={!v.preprinted}>
                <div className="field">
                  <label htmlFor="mt">{C.marginTop}</label>
                  <input
                    className="inp"
                    id="mt"
                    inputMode="numeric"
                    value={mtRaw}
                    disabled={off}
                    onChange={(e) => {
                      setMtRaw(e.target.value);
                      void update({ mt: clampMm(e.target.value, DEFAULT_DOC_SETTINGS.mt) });
                    }}
                  />
                </div>
                <div className="field">
                  <label htmlFor="mb">{C.marginBottom}</label>
                  <input
                    className="inp"
                    id="mb"
                    inputMode="numeric"
                    value={mbRaw}
                    disabled={off}
                    onChange={(e) => {
                      setMbRaw(e.target.value);
                      void update({ mb: clampMm(e.target.value, DEFAULT_DOC_SETTINGS.mb) });
                    }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="mcard card-pad">
            <h2 style={{ marginBottom: 4 }}>{C.mentions}</h2>
            <p className="muted" style={{ margin: "0 0 14px", fontSize: 13 }}>
              {C.mentionsLead}
              <Link className="link" to="/settings">
                {C.mentionsLink}
              </Link>
              .
            </p>
            <div className="form">
              <div className="field">
                <label htmlFor="rc">{C.rc}</label>
                <input
                  className="inp"
                  id="rc"
                  value={v.rc ?? ""}
                  disabled={off}
                  onChange={(e) => void update({ rc: e.target.value })}
                />
              </div>
              <div className="row-2">
                <div className="field">
                  <label htmlFor="bank">{C.bank}</label>
                  <input
                    className="inp"
                    id="bank"
                    value={v.bank ?? ""}
                    disabled={off}
                    onChange={(e) => void update({ bank: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="rib">{C.rib}</label>
                  <input
                    className="inp"
                    id="rib"
                    value={v.rib ?? ""}
                    disabled={off}
                    onChange={(e) => void update({ rib: e.target.value })}
                  />
                </div>
              </div>
              <label className="check">
                <input
                  type="checkbox"
                  checked={v.words}
                  disabled={off}
                  onChange={(e) => void update({ words: e.target.checked })}
                />
                <span>{C.words}</span>
              </label>
            </div>
          </div>
        </div>

        <div className="doc-pv">
          <div className="pv-bar">
            <Segmented<PvKind>
              label={C.pvKind}
              value={pvKind}
              onChange={setPvKind}
              options={[
                { value: "f", label: C.pvInvoice },
                { value: "q", label: C.pvQuote },
              ]}
            />
            <span className="muted" style={{ fontSize: 12.5 }}>
              {C.pvNote}
            </span>
          </div>
          <div id="pv">
            {ready ? (
              <DocSheet>{doc(2)}</DocSheet>
            ) : (
              <p
                className="muted"
                style={{ margin: 0 }}
                role={pvState.failed ? "alert" : undefined}
              >
                {pvState.failed
                  ? C.pvError
                  : pvState.none
                    ? pvKind === "f"
                      ? C.pvNoInvoice
                      : C.pvNoQuote
                    : SETTINGS_COPY.loading}
              </p>
            )}
          </div>
        </div>
      </div>
      {printing && ready && createPortal(<div id="printArea">{doc(1)}</div>, document.body)}
    </>
  );
}
