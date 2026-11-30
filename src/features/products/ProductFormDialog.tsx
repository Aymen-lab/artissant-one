import { cloneElement, isValidElement, useEffect, useId, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { UNITS } from "@/shared/lib/format";
import type { Product, ProductDraft, ProductUnit } from "./products.types";
import { PRODUCT_UNITS } from "./products.types";
import { ProductTypeCombobox } from "./ProductTypeCombobox";

const EMPTY_PRODUCT: ProductDraft = {
  name: "",
  product_type: "",
  unit: "m2",
  base_price: 0,
  is_active: true,
};

export function ProductFormDialog({
  open,
  product,
  saving,
  onOpenChange,
  onSave,
}: {
  open: boolean;
  product?: Product | null;
  saving: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (product: ProductDraft) => void;
}) {
  const [draft, setDraft] = useState<ProductDraft>(EMPTY_PRODUCT);

  useEffect(() => {
    if (!open) return;
    setDraft(
      product
        ? {
            name: product.name,
            product_type: product.product_type,
            unit: product.unit,
            base_price: Number(product.base_price || 0),
            is_active: product.is_active,
          }
        : EMPTY_PRODUCT,
    );
  }, [open, product]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{product ? "Modifier le produit" : "Nouveau produit"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Désignation *" className="sm:col-span-2">
            <Input
              value={draft.name}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              placeholder="Fenêtre aluminium double vitrage"
            />
          </Field>
          <Field label="Type de produit *">
            <ProductTypeCombobox
              value={draft.product_type}
              onChange={(product_type) => setDraft({ ...draft, product_type })}
            />
          </Field>
          <Field label="Unité de vente *">
            <Select
              value={draft.unit}
              onValueChange={(unit: ProductUnit) => setDraft({ ...draft, unit })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PRODUCT_UNITS.map((unit) => (
                  <SelectItem key={unit} value={unit}>
                    {UNITS[unit] ?? unit}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Prix de base">
            <Input
              type="number"
              min={0}
              step="0.001"
              value={draft.base_price || ""}
              onChange={(event) => setDraft({ ...draft, base_price: Number(event.target.value) })}
            />
          </Field>
          <div className="flex items-center justify-between rounded-md border p-3 sm:col-span-2">
            <div>
              <Label htmlFor="product-form-produit-actif">Produit actif</Label>
              <div className="text-xs text-muted-foreground">
                Visible dans le sélecteur de devis
              </div>
            </div>
            <Switch
              id="product-form-produit-actif"
              checked={draft.is_active}
              onCheckedChange={(is_active) => setDraft({ ...draft, is_active })}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Annuler
          </Button>
          <Button onClick={() => onSave(draft)} disabled={saving}>
            Enregistrer le produit
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Field({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  const id = useId();
  const child = isValidElement<{ id?: string }>(children)
    ? cloneElement(children, { id: children.props.id ?? id })
    : children;
  const htmlFor = isValidElement<{ id?: string }>(children) ? (children.props.id ?? id) : undefined;
  return (
    <div className={cn("grid gap-1.5", className)}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {child}
    </div>
  );
}
