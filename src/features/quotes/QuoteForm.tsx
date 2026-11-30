import { useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { calculateQuoteTotals, emptyQuoteLine } from "./quote-calculations";
import type { Product } from "@/features/products/products.types";
import { productToQuoteLine } from "@/features/products/products.helpers";
import { createQuoteWithLines } from "./quotes.api";
import { QuoteLineEditor } from "./QuoteLineEditor";
import { QuoteTotalsCard } from "./QuoteTotalsCard";
import type {
  QuoteCustomerOption,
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
  onSubmit?: (values: QuoteFormValues) => Promise<{ id: string }>;
};

export function QuoteForm({
  mode = "create",
  companyId,
  userId,
  customers,
  initialValues,
  onSubmit,
}: QuoteFormProps) {
  const nav = useNavigate();
  const [customerId, setCustomerId] = useState(initialValues?.customerId ?? "");
  const [project, setProject] = useState(initialValues?.project ?? "");
  const [notes, setNotes] = useState(initialValues?.notes ?? "");
  const [conditions, setConditions] = useState(
    initialValues?.conditions ?? "Devis valable 30 jours. Acompte 50% à la commande.",
  );
  const [discount, setDiscount] = useState(initialValues?.discount ?? 0);
  const [transport, setTransport] = useState(initialValues?.transport ?? 0);
  const [installation, setInstallation] = useState(initialValues?.installation ?? 0);
  const [taxRate, setTaxRate] = useState(initialValues?.taxRate ?? 19);
  const [lines, setLines] = useState<QuoteLineDraft[]>(
    initialValues?.lines?.length ? initialValues.lines : [emptyQuoteLine()],
  );
  const [busy, setBusy] = useState(false);

  const totals = useMemo(
    () => calculateQuoteTotals({ lines, discount, transport, installation, taxRate }),
    [lines, discount, transport, installation, taxRate],
  );

  const setLine = (i: number, patch: Partial<QuoteLineDraft>) =>
    setLines((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  const duplicateLine = (i: number) =>
    setLines((ls) => [...ls.slice(0, i + 1), { ...ls[i] }, ...ls.slice(i + 1)]);
  const removeLine = (i: number) => setLines((ls) => ls.filter((_, idx) => idx !== i));
  const addProductLine = (product: Product) =>
    setLines((ls) => [...ls, productToQuoteLine(product)]);

  const validate = () => {
    if (!customerId) return "Sélectionnez un client";
    if (!lines.length) return "Ajoutez au moins une ligne";
    if (lines.some((line) => Number(line.quantity) <= 0))
      return "La quantité doit être supérieure à 0";
    if (lines.some((line) => Number(line.unit_price) < 0))
      return "Le prix unitaire doit être supérieur ou égal à 0";
    if (totals.total < 0) return "Le total ne peut pas être négatif";
    return null;
  };

  const save = async () => {
    const validationError = validate();
    if (validationError) return toast.error(validationError);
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
      };
      const quote = onSubmit
        ? await onSubmit(values)
        : await createQuoteWithLines({
            companyId,
            ...values,
            createdBy: userId,
          });
      toast.success(mode === "edit" ? "Devis modifié" : "Devis créé");
      nav({ to: "/quotes/$id", params: { id: quote.id } });
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5 max-w-5xl">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Informations</CardTitle>
        </CardHeader>
        <CardContent className="grid sm:grid-cols-2 gap-3">
          <div>
            <Label htmlFor="quote-form-client">Client *</Label>
            <Select value={customerId} onValueChange={setCustomerId}>
              <SelectTrigger id="quote-form-client">
                <SelectValue placeholder="Choisir un client" />
              </SelectTrigger>
              <SelectContent>
                {customers.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="quote-form-nom-du-projet">Nom du projet</Label>
            <Input
              id="quote-form-nom-du-projet"
              value={project}
              onChange={(e) => setProject(e.target.value)}
              placeholder="Ex: Villa Sidi Bou Saïd"
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-3 pt-6">
          <QuoteLineEditor
            companyId={companyId}
            lines={lines}
            lineTotals={totals.lineTotals}
            onAddLine={() => setLines([...lines, emptyQuoteLine()])}
            onAddProductLine={addProductLine}
            onDuplicateLine={duplicateLine}
            onRemoveLine={removeLine}
            onSetLine={setLine}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Totaux & conditions</CardTitle>
        </CardHeader>
        <CardContent>
          <QuoteTotalsCard
            discount={discount}
            transport={transport}
            installation={installation}
            taxRate={taxRate}
            notes={notes}
            conditions={conditions}
            totals={totals}
            onDiscountChange={setDiscount}
            onTransportChange={setTransport}
            onInstallationChange={setInstallation}
            onTaxRateChange={setTaxRate}
            onNotesChange={setNotes}
            onConditionsChange={setConditions}
          />
        </CardContent>
      </Card>

      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={() => nav({ to: "/quotes" })}>
          Annuler
        </Button>
        <Button onClick={save} disabled={busy}>
          {busy
            ? mode === "edit"
              ? "Enregistrement…"
              : "Création…"
            : mode === "edit"
              ? "Enregistrer les modifications"
              : "Créer le devis"}
        </Button>
      </div>
    </div>
  );
}
