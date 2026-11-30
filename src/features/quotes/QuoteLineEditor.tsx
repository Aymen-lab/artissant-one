import {
  cloneElement,
  isValidElement,
  useEffect,
  useId,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { ProductSelectorDialog } from "@/features/products/ProductSelectorDialog";
import type { Product } from "@/features/products/products.types";
import { CATEGORIES, PRODUCT_TYPES, UNITS, formatTND } from "@/shared/lib/format";
import { ChevronDown, Copy, Pencil, Plus, Trash2 } from "lucide-react";
import { DimensionInput } from "@/components/ui/dimension-input";
import { getQuoteLineFormulaParts, lineMm, mmPatch } from "./quote-calculations";
import type { QuoteLineDraft } from "./quote.types";

type QuoteLineEditorProps = {
  companyId?: string | null;
  lines: QuoteLineDraft[];
  lineTotals: number[];
  onAddLine: () => void;
  onAddProductLine: (product: Product) => void;
  onDuplicateLine: (index: number) => void;
  onRemoveLine: (index: number) => void;
  onSetLine: (index: number, patch: Partial<QuoteLineDraft>) => void;
};

type QuoteLineCardProps = {
  line: QuoteLineDraft;
  index: number;
  total: number;
  isOpen: boolean;
  onOpenChange: (index: number | null) => void;
  onDuplicate: (index: number) => void;
  onRemove: (index: number) => void;
  onSetLine: (index: number, patch: Partial<QuoteLineDraft>) => void;
};

export function QuoteLineEditor({
  companyId,
  lines,
  lineTotals,
  onAddLine,
  onAddProductLine,
  onDuplicateLine,
  onRemoveLine,
  onSetLine,
}: QuoteLineEditorProps) {
  const [openIndex, setOpenIndex] = useState<number | null>(lines.length ? 0 : null);
  const [selectorOpen, setSelectorOpen] = useState(false);

  useEffect(() => {
    if (!lines.length) {
      setOpenIndex(null);
    } else if (openIndex !== null && openIndex >= lines.length) {
      setOpenIndex(lines.length - 1);
    }
  }, [lines.length, openIndex]);

  const handleAddLine = () => {
    setOpenIndex(lines.length);
    onAddLine();
  };

  const handleDuplicateLine = (index: number) => {
    setOpenIndex(index + 1);
    onDuplicateLine(index);
  };

  const handleRemoveLine = (index: number) => {
    setOpenIndex((current) => {
      if (lines.length <= 1) return null;
      if (current === index) return Math.min(index, lines.length - 2);
      if (current !== null && current > index) return current - 1;
      return current;
    });
    onRemoveLine(index);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="font-semibold text-base">Lignes du devis</div>
          <div className="text-sm text-muted-foreground">
            {lines.length} {lines.length > 1 ? "lignes" : "ligne"} configurée
          </div>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setSelectorOpen(true)}
            disabled={!companyId}
          >
            <Plus className="size-4" />
            Ajouter depuis le catalogue
          </Button>
          <Button size="sm" onClick={handleAddLine}>
            <Plus className="size-4" />
            Ajouter une ligne libre
          </Button>
        </div>
      </div>

      <div className="space-y-2">
        {lines.map((line, index) => (
          <QuoteLineCard
            key={index}
            line={line}
            index={index}
            total={lineTotals[index] ?? 0}
            isOpen={openIndex === index}
            onOpenChange={(nextIndex) =>
              setOpenIndex((current) => (current === nextIndex ? null : nextIndex))
            }
            onDuplicate={handleDuplicateLine}
            onRemove={handleRemoveLine}
            onSetLine={onSetLine}
          />
        ))}
      </div>
      <ProductSelectorDialog
        companyId={companyId}
        open={selectorOpen}
        onOpenChange={setSelectorOpen}
        onSelect={(product) => {
          setOpenIndex(lines.length);
          onAddProductLine(product);
        }}
      />
    </div>
  );
}

function QuoteLineCard({
  line,
  index,
  total,
  isOpen,
  onOpenChange,
  onDuplicate,
  onRemove,
  onSetLine,
}: QuoteLineCardProps) {
  return (
    <Card className={cn("overflow-hidden transition-colors", isOpen && "border-primary/40")}>
      <QuoteLineSummary
        line={line}
        index={index}
        total={total}
        isOpen={isOpen}
        onToggle={() => onOpenChange(index)}
      />

      {isOpen && (
        <div className="border-t bg-muted/20 p-4 space-y-4">
          <QuoteLineFields line={line} index={index} onSetLine={onSetLine} />
          <QuoteLineFormula line={line} total={total} />
          <QuoteLineActions
            index={index}
            onDone={() => onOpenChange(null)}
            onDuplicate={onDuplicate}
            onRemove={onRemove}
          />
        </div>
      )}
    </Card>
  );
}

function QuoteLineSummary({
  line,
  index,
  total,
  isOpen,
  onToggle,
}: {
  line: QuoteLineDraft;
  index: number;
  total: number;
  isOpen: boolean;
  onToggle: () => void;
}) {
  const description = line.description.trim() || "Aucune description";

  return (
    <div className="grid gap-3 p-4 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:items-center">
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={onToggle}
        className="flex min-w-0 items-start gap-3 text-start sm:col-span-2"
      >
        <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-md bg-muted text-sm font-semibold text-muted-foreground">
          {index + 1}
        </span>
        <span className="min-w-0 space-y-1">
          <span className="flex flex-wrap items-center gap-1.5">
            <Badge variant="secondary">{line.category}</Badge>
            <Badge variant="outline">{PRODUCT_TYPES[line.product_type] ?? line.product_type}</Badge>
            <Badge variant="outline">{UNITS[line.unit] ?? line.unit}</Badge>
          </span>
          <span className="block truncate text-sm text-muted-foreground">{description}</span>
        </span>
      </button>

      <div className="flex items-center justify-between gap-3 sm:justify-end">
        <span className="text-xs font-medium text-muted-foreground sm:hidden">Total ligne</span>
        <span className="text-base font-semibold tabular-nums text-foreground">
          {formatTND(total)}
        </span>
      </div>

      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={onToggle}
        className="w-full sm:w-auto"
      >
        <Pencil className="size-4" />
        Modifier
        <ChevronDown className={cn("size-4 transition-transform", isOpen && "rotate-180")} />
      </Button>
    </div>
  );
}

function QuoteLineFields({
  line,
  index,
  onSetLine,
}: {
  line: QuoteLineDraft;
  index: number;
  onSetLine: (index: number, patch: Partial<QuoteLineDraft>) => void;
}) {
  const isArea = line.unit === "m2";
  const isPiece = line.unit === "piece";

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-3">
        <Field label="Catégorie">
          <Select
            value={line.category}
            onValueChange={(value) => onSetLine(index, { category: value })}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CATEGORIES.map((category) => (
                <SelectItem key={category} value={category}>
                  {category}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <Field label="Type de produit">
          <Select
            value={line.product_type}
            onValueChange={(value) => onSetLine(index, { product_type: value })}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(PRODUCT_TYPES).map(([key, value]) => (
                <SelectItem key={key} value={key}>
                  {value}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <Field label="Unité de mesure">
          <Select value={line.unit} onValueChange={(value) => onSetLine(index, { unit: value })}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(UNITS).map(([key, value]) => (
                <SelectItem key={key} value={key}>
                  {value}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>

      <Field label="Description / référence">
        <Input
          placeholder="Ex: Alu blanc RAL 9016, double vitrage 4/16/4..."
          value={line.description}
          onChange={(event) => onSetLine(index, { description: event.target.value })}
        />
      </Field>

      {isArea && (
        <DimensionInput
          id={`line-${index}-dim`}
          width={mmText(lineMm(line, "width"))}
          height={mmText(lineMm(line, "height"))}
          onWidthChange={(value) => onSetLine(index, mmPatch(line, "width", value))}
          onHeightChange={(value) => onSetLine(index, mmPatch(line, "height", value))}
        />
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {!isArea && !isPiece && (
          <Field label="Longueur (mm)">
            <Input
              inputMode="numeric"
              value={mmText(lineMm(line, "length"))}
              placeholder="0"
              onChange={(event) => onSetLine(index, mmPatch(line, "length", event.target.value))}
            />
          </Field>
        )}

        <Field label="Quantité">
          <NumberInput
            step="1"
            min={1}
            value={line.quantity}
            onChange={(value) => onSetLine(index, { quantity: value })}
          />
        </Field>

        <Field label={`Prix unitaire (TND / ${UNITS[line.unit] ?? line.unit})`}>
          <NumberInput
            step="0.001"
            min={0}
            value={line.unit_price}
            placeholder="0.000"
            onChange={(value) => onSetLine(index, { unit_price: value })}
          />
        </Field>
      </div>
    </div>
  );
}

function QuoteLineFormula({ line, total }: { line: QuoteLineDraft; total: number }) {
  const parts = getQuoteLineFormulaParts(line);

  return (
    <div className="rounded-md border bg-background p-3">
      <div className="mb-2 text-xs font-medium text-muted-foreground">Calcul ligne</div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {parts.map((part, index) => (
          <div key={`${part.label}-${index}`} className="flex items-center gap-2">
            {index > 0 && <span className="text-muted-foreground">x</span>}
            <span className="rounded-md bg-muted px-2 py-1">
              <span className="me-1 text-xs text-muted-foreground">{part.label}</span>
              <span className="font-medium tabular-nums">
                {formatFormulaValue(part.value)} {part.suffix}
              </span>
            </span>
          </div>
        ))}
        <span className="text-muted-foreground">=</span>
        <span className="rounded-md bg-primary/10 px-2 py-1 font-semibold tabular-nums text-primary">
          {formatTND(total)}
        </span>
      </div>
    </div>
  );
}

function QuoteLineActions({
  index,
  onDone,
  onDuplicate,
  onRemove,
}: {
  index: number;
  onDone: () => void;
  onDuplicate: (index: number) => void;
  onRemove: (index: number) => void;
}) {
  return (
    <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="button" variant="secondary" size="sm" onClick={() => onDuplicate(index)}>
          <Copy className="size-4" />
          Dupliquer
        </Button>
        <Button type="button" variant="destructive" size="sm" onClick={() => onRemove(index)}>
          <Trash2 className="size-4" />
          Supprimer
        </Button>
      </div>
      <Button type="button" size="sm" onClick={onDone}>
        Terminer la ligne
      </Button>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  const child = isValidElement<{ id?: string }>(children)
    ? cloneElement(children, { id: children.props.id ?? id })
    : children;
  const htmlFor = isValidElement<{ id?: string }>(children) ? (children.props.id ?? id) : undefined;
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {child}
    </div>
  );
}

function NumberInput({
  value,
  onChange,
  ...props
}: Omit<ComponentProps<typeof Input>, "value" | "onChange" | "type"> & {
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <Input
      id="quote-line-editor-field"
      {...props}
      type="number"
      value={value || ""}
      onChange={(event) => onChange(Number(event.target.value))}
    />
  );
}

function formatFormulaValue(value: number) {
  return Number(value || 0).toLocaleString("fr-FR", {
    maximumFractionDigits: 3,
  });
}

function mmText(value: number) {
  return value > 0 ? String(value) : "";
}
