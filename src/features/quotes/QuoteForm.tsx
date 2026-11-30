import { useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Textarea } from "@/components/ui/textarea";
import { Segmented } from "@/components/ui/segmented";
import { advanceRequestAmount } from "@/features/payments/payment-states";
import { formatTND } from "@/shared/lib/format";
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
  // null = use the company default VAT (the RPC applies it and refuses when it is not configured).
  const [taxRate, setTaxRate] = useState<number | null>(initialValues?.taxRate ?? null);
  const [details, setDetails] = useState<QuoteDetails>(initialValues?.details ?? {});
  const setDetail = (key: keyof QuoteDetails, value: string) =>
    setDetails((d) => ({ ...d, [key]: value }));

  const { data: company } = useQuery({
    queryKey: ["company-quote-defaults", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("companies")
        .select("default_tax")
        .eq("id", companyId!)
        .single();
      if (error) throw error;
      return data;
    },
  });
  const companyTax = company?.default_tax == null ? null : Number(company.default_tax);
  const effectiveTax = taxRate ?? companyTax;
  const [lines, setLines] = useState<QuoteLineDraft[]>(
    initialValues?.lines?.length ? initialValues.lines : [emptyQuoteLine()],
  );
  const [busy, setBusy] = useState(false);

  const totals = useMemo(
    () =>
      calculateQuoteTotals({
        lines,
        discount,
        transport,
        installation,
        taxRate: effectiveTax ?? 0,
      }),
    [lines, discount, transport, installation, effectiveTax],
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
    const advanceMode = details.advance_request_mode ?? "none";
    const advanceValue = Number(details.advance_request_value ?? 0);
    if (advanceMode !== "none" && !(advanceValue > 0))
      return "Indiquez le montant de l'acompte demandé";
    if (advanceMode === "percent" && advanceValue > 100)
      return "Le pourcentage d'acompte ne peut pas dépasser 100 %";
    if (advanceMode === "fixed" && advanceValue > totals.total)
      return "L'acompte demandé dépasse le total TTC";
    if (effectiveTax == null)
      return "Saisissez le taux de TVA ou configurez la TVA par défaut dans Paramètres";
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
        details,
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
          <div className="sm:col-span-2">
            <Label htmlFor="quote-form-address">Adresse du chantier</Label>
            <Input
              id="quote-form-address"
              value={details.installation_address ?? ""}
              onChange={(e) => setDetail("installation_address", e.target.value)}
              placeholder="Par défaut : adresse du client"
            />
          </div>
          <div>
            <Label htmlFor="quote-form-site-contact">Contact sur place</Label>
            <Input
              id="quote-form-site-contact"
              value={details.site_contact_name ?? ""}
              onChange={(e) => setDetail("site_contact_name", e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="quote-form-site-phone">Téléphone sur place</Label>
            <Input
              id="quote-form-site-phone"
              type="tel"
              inputMode="tel"
              value={details.site_contact_phone ?? ""}
              onChange={(e) => setDetail("site_contact_phone", e.target.value)}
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
            defaultTaxRate={companyTax}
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

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Pour le client</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-[1fr_200px]">
          <div>
            <Label htmlFor="quote-form-customer-notes">Note imprimée sur le devis</Label>
            <Textarea
              id="quote-form-customer-notes"
              rows={2}
              value={details.customer_notes ?? ""}
              onChange={(e) => setDetail("customer_notes", e.target.value)}
              placeholder="Ex : délai de fabrication 3 semaines après acompte"
            />
          </div>
          <div className="grid gap-2 sm:col-span-2">
            <Label>Acompte demandé (optionnel)</Label>
            <Segmented
              label="Acompte demandé"
              value={details.advance_request_mode ?? "none"}
              onChange={(mode) =>
                setDetails((d) => ({
                  ...d,
                  advance_request_mode: mode,
                  advance_request_value: mode === "none" ? null : d.advance_request_value,
                }))
              }
              options={[
                { value: "none", label: "Aucun" },
                { value: "percent", label: "En %" },
                { value: "fixed", label: "Montant" },
              ]}
            />
            {(details.advance_request_mode ?? "none") !== "none" && (
              <div className="flex flex-wrap items-center gap-3">
                <Input
                  id="quote-form-advance-value"
                  aria-label={
                    details.advance_request_mode === "percent"
                      ? "Pourcentage d'acompte"
                      : "Montant d'acompte (TND)"
                  }
                  inputMode="decimal"
                  className="money w-36"
                  value={details.advance_request_value ?? ""}
                  onChange={(e) =>
                    setDetails((d) => ({
                      ...d,
                      advance_request_value:
                        e.target.value === "" ? null : Number(e.target.value.replace(",", ".")),
                    }))
                  }
                />
                <span className="text-sm text-muted-foreground">
                  {details.advance_request_mode === "percent" ? "% du TTC" : "TND"} ={" "}
                  <span className="font-medium text-foreground">
                    {formatTND(
                      advanceRequestAmount({
                        mode: details.advance_request_mode!,
                        value: Number(details.advance_request_value ?? 0),
                        totalTtc: totals.total,
                      }),
                    )}
                  </span>{" "}
                  demandés à la commande. Ce n'est pas un paiement.
                </span>
              </div>
            )}
          </div>
          <div>
            <Label htmlFor="quote-form-valid-until">Valable jusqu'au</Label>
            <Input
              id="quote-form-valid-until"
              type="date"
              value={details.valid_until ?? ""}
              onChange={(e) => setDetail("valid_until", e.target.value)}
            />
            <p className="mt-1 text-[13px] text-muted-foreground">Vide : validité par défaut.</p>
          </div>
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
