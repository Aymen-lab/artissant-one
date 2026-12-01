import { useEffect, useRef, useState, type ComponentProps } from "react";
import { useQuery } from "@tanstack/react-query";
import { Package, Plus, Search, Trash2 } from "lucide-react";

import { BDrawer } from "@/shared/components/BDrawer";
import { tnd } from "@/shared/bplus";
import { UNITS } from "@/shared/lib/format";
import { fetchActiveProducts } from "@/features/products/products.api";
import { filterProducts } from "@/features/products/products.helpers";
import type { Product } from "@/features/products/products.types";
import { lineMm } from "./quote-calculations";
import { QUOTE_EDITOR_COPY } from "./quote-editor.copy";
import type { QuoteLineDraft } from "./quote.types";

const C = QUOTE_EDITOR_COPY.lines;

/** Decimal parse of the prototype (`num`): comma or point, empty is 0. */
export const parseDecimal = (v: string) => parseFloat(v.replace(/\s/g, "").replace(",", ".")) || 0;

/**
 * Text input bound to a number (prototype `.inp num` with inputmode): keeps what is typed ("12,5")
 * and only resyncs when the value changes from outside (undo, unit change).
 */
export function DecimalInput({
  value,
  onValue,
  blankZero,
  ...props
}: Omit<ComponentProps<"input">, "value" | "onChange"> & {
  value: number;
  onValue: (value: number) => void;
  /** Show an empty field for 0 (prices, dimensions). */
  blankZero?: boolean;
}) {
  const shown = (n: number) => (blankZero && !n ? "" : String(n));
  const [text, setText] = useState(() => shown(value));
  useEffect(() => {
    if (parseDecimal(text) !== (value || 0)) setText(shown(value));
    // Only react to outside changes of the number.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <input
      {...props}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        onValue(parseDecimal(e.target.value));
      }}
    />
  );
}

const needW = (l: QuoteLineDraft) => l.unit === "m2" || l.unit === "ml";
const needH = (l: QuoteLineDraft) => l.unit === "m2";
/** Width shown in the first mm field: the length for `ml` lines. */
const widthMm = (l: QuoteLineDraft) => (l.unit === "ml" ? lineMm(l, "length") : lineMm(l, "width"));

/** Units offered on a line: `forfait` only on old lines that already use it (D11.4). */
const unitsFor = (l: QuoteLineDraft) =>
  Object.entries(UNITS).filter(([k]) => k !== "forfait" || l.unit === "forfait");

/** First missing required value of a line (prototype save check), or null. */
export function lineError(l: QuoteLineDraft): string | null {
  if (needW(l) && !widthMm(l)) return C.errWidth;
  if (needH(l) && !lineMm(l, "height")) return C.errHeight;
  if (!(Number(l.quantity) > 0)) return C.errQuantity;
  if (!l.unit_price) return C.errPrice;
  if (!l.description.trim()) return C.errDescription;
  return null;
}

/** Patch for a unit change: dimensions the new unit does not use are cleared (prototype). */
function unitPatch(l: QuoteLineDraft, unit: string): Partial<QuoteLineDraft> {
  const w = needW(l) ? widthMm(l) || null : null;
  const h = needH(l) ? lineMm(l, "height") || null : null;
  if (unit === "m2") {
    return {
      unit,
      width_mm: w,
      height_mm: h,
      length_mm: null,
      width: (w ?? 0) / 1000,
      height: (h ?? 0) / 1000,
    };
  }
  if (unit === "ml") {
    return {
      unit,
      length_mm: w,
      width_mm: null,
      height_mm: null,
      width: (w ?? 0) / 1000,
      height: 0,
    };
  }
  return { unit, width_mm: null, height_mm: null, length_mm: null, width: 0, height: 0 };
}

/** Patch for a mm edit: `ml` stores its length, `m2` keeps both mm values in step. */
function mmChange(l: QuoteLineDraft, dim: "w" | "h", mm: number): Partial<QuoteLineDraft> {
  const v = mm > 0 ? Math.round(mm) : null;
  if (dim === "w" && l.unit === "ml") return { length_mm: v, width: (v ?? 0) / 1000 };
  if (dim === "w")
    return { width_mm: v, width: (v ?? 0) / 1000, height_mm: lineMm(l, "height") || null };
  return { height_mm: v, height: (v ?? 0) / 1000, width_mm: lineMm(l, "width") || null };
}

type QuoteLineEditorProps = {
  companyId?: string | null;
  lines: QuoteLineDraft[];
  lineTotals: number[];
  /** Messages shown under each line after a save attempt. */
  errors: (string | null)[];
  missingLines: boolean;
  /** Increments when a line was added: focus the first field of the last line. */
  focusToken: number;
  onAddFree: () => void;
  onAddProduct: (product: Product) => void;
  onRemove: (index: number) => void;
  onSetLine: (index: number, patch: Partial<QuoteLineDraft>) => void;
};

/** "Lignes du devis" card (prototype quoteEditor drawLines + catalogue drawer). */
export function QuoteLineEditor({
  companyId,
  lines,
  lineTotals,
  errors,
  missingLines,
  focusToken,
  onAddFree,
  onAddProduct,
  onRemove,
  onSetLine,
}: QuoteLineEditorProps) {
  const [catalogueOpen, setCatalogueOpen] = useState(false);
  const body = useRef<HTMLTableSectionElement>(null);

  useEffect(() => {
    if (!focusToken) return;
    const timer = setTimeout(() => {
      const rows = body.current?.querySelectorAll("tr");
      rows?.[rows.length - 1]?.querySelector<HTMLInputElement>("input:not([disabled])")?.focus();
    }, 80);
    return () => clearTimeout(timer);
  }, [focusToken]);

  return (
    <div className="mcard card-pad">
      <div className="card-h">
        <h2>{C.title}</h2>
        <div className="head-actions">
          <button
            type="button"
            className="btn"
            disabled={!companyId}
            onClick={() => setCatalogueOpen(true)}
          >
            <Package className="i" aria-hidden="true" />
            {C.addCatalogue}
          </button>
          <button type="button" className="btn" onClick={onAddFree}>
            <Plus className="i" aria-hidden="true" />
            {C.addFree}
          </button>
        </div>
      </div>
      <table className="tbl editor">
        <tbody ref={body}>
          {lines.map((l, i) => (
            <LineRow
              key={i}
              line={l}
              index={i}
              total={lineTotals[i] ?? 0}
              error={errors[i] ?? null}
              onRemove={onRemove}
              onSetLine={onSetLine}
            />
          ))}
        </tbody>
      </table>
      <p className="muted" hidden={lines.length > 0} style={{ margin: "14px 0 0" }}>
        {C.empty}
      </p>
      <span
        className="err"
        hidden={!missingLines || lines.length > 0}
        style={{ color: "var(--late)", fontSize: 12.5 }}
      >
        {C.required}
      </span>
      <CatalogueDrawer
        companyId={companyId}
        open={catalogueOpen}
        onOpenChange={setCatalogueOpen}
        onSelect={(p) => {
          setCatalogueOpen(false);
          onAddProduct(p);
        }}
      />
    </div>
  );
}

function LineRow({
  line: l,
  index: i,
  total,
  error,
  onRemove,
  onSetLine,
}: {
  line: QuoteLineDraft;
  index: number;
  total: number;
  error: string | null;
  onRemove: (index: number) => void;
  onSetLine: (index: number, patch: Partial<QuoteLineDraft>) => void;
}) {
  const lbl = (t: string) => <span className="lbl">{t}</span>;
  const w = needW(l);
  const h = needH(l);
  return (
    <tr data-i={i}>
      <td className="unit-td">
        {lbl(C.unit)}
        <div className="segc unit" role="group" aria-label={C.unit}>
          {unitsFor(l).map(([k, v]) => (
            <button
              key={k}
              type="button"
              aria-pressed={k === l.unit}
              onClick={() => k !== l.unit && onSetLine(i, unitPatch(l, k))}
            >
              {v}
            </button>
          ))}
        </div>
      </td>
      <td>
        {lbl(C.width)}
        <DecimalInput
          className="inp num"
          value={w ? widthMm(l) : 0}
          onValue={(v) => onSetLine(i, mmChange(l, "w", v))}
          blankZero
          disabled={!w}
          inputMode="numeric"
          aria-label={C.widthAria}
          placeholder={w ? "mm" : "—"}
        />
      </td>
      <td>
        {lbl(C.height)}
        <DecimalInput
          className="inp num"
          value={h ? lineMm(l, "height") : 0}
          onValue={(v) => onSetLine(i, mmChange(l, "h", v))}
          blankZero
          disabled={!h}
          inputMode="numeric"
          aria-label={C.heightAria}
          placeholder={h ? "mm" : "—"}
        />
      </td>
      <td>
        {lbl(C.quantity)}
        <DecimalInput
          className="inp num"
          value={Number(l.quantity) || 0}
          onValue={(v) => onSetLine(i, { quantity: v })}
          inputMode="decimal"
          aria-label={C.quantity}
        />
      </td>
      <td>
        {lbl(C.price)}
        <DecimalInput
          className="inp num"
          value={Number(l.unit_price) || 0}
          onValue={(v) => onSetLine(i, { unit_price: v })}
          blankZero
          inputMode="decimal"
          aria-label={C.price}
        />
      </td>
      <td className="amt num" data-tot="">
        {tnd(total)}
      </td>
      <td style={{ alignSelf: "end" }}>
        <button
          type="button"
          className="btn btn-ghost btn-icon"
          aria-label={C.remove}
          onClick={() => onRemove(i)}
        >
          <Trash2 className="i" aria-hidden="true" />
        </button>
      </td>
      <td className="desc">
        {lbl(C.description)}
        <input
          className="inp"
          value={l.description}
          onChange={(e) => onSetLine(i, { description: e.target.value })}
          aria-label={C.descriptionAria}
          aria-invalid={error ? true : undefined}
          placeholder={C.descriptionPlaceholder}
        />
        <span className="err" hidden={!error}>
          {error}
        </span>
      </td>
    </tr>
  );
}

const CC = QUOTE_EDITOR_COPY.catalogue;

/** Prototype "#addCat" drawer: search and pick an active catalogue product. */
function CatalogueDrawer({
  companyId,
  open,
  onOpenChange,
  onSelect,
}: {
  companyId?: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (product: Product) => void;
}) {
  const [search, setSearch] = useState("");
  const {
    data: products = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: ["active-products", companyId],
    enabled: open && !!companyId,
    queryFn: () => fetchActiveProducts(companyId!),
  });
  const list = filterProducts(products, search, "active");

  useEffect(() => {
    if (open) setSearch("");
  }, [open]);

  return (
    <BDrawer open={open} onOpenChange={onOpenChange} title={CC.title}>
      <div className="search" style={{ height: 44, marginBottom: 10 }}>
        <Search className="i" aria-hidden="true" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={CC.search}
          aria-label={CC.search}
          data-autofocus=""
        />
      </div>
      <div>
        {isLoading ? (
          <p className="muted" role="status">
            {CC.loading}
          </p>
        ) : error ? (
          <p style={{ color: "var(--late)" }}>{CC.error}</p>
        ) : list.length === 0 ? (
          <p className="muted">{CC.empty}</p>
        ) : (
          list.map((p) => (
            <button
              key={p.id}
              type="button"
              className="btn"
              style={{
                width: "100%",
                justifyContent: "space-between",
                height: "auto",
                minHeight: 48,
                marginBottom: 6,
                textAlign: "start",
              }}
              onClick={() => onSelect(p)}
            >
              <span>
                {p.name}
                <small className="muted" style={{ display: "block" }}>
                  {p.product_type} · {UNITS[p.unit] ?? p.unit}
                </small>
              </span>
              <span className="num">{tnd(p.base_price)}</span>
            </button>
          ))
        )}
      </div>
    </BDrawer>
  );
}
