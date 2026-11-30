import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { useEffect, useState } from "react";
import { ChevronRight, Package, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, numericInputProps } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { InlineError, usePageHeader } from "@/shared/components";
import { toast } from "sonner";
import { fetchCompany, updateCompany } from "./settings.api";
import { MembersCard } from "./MembersCard";

export function SettingsPage() {
  const { profile, can } = useAuth();
  const cid = profile?.company_id;
  const canEditCompany = can("settings.company_basic");
  const qc = useQueryClient();
  usePageHeader({ title: "Paramètres" });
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
  const [f, setF] = useState<any>({});
  useEffect(() => {
    if (company) setF(company);
  }, [company]);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      await updateCompany(cid!, {
        name: f.name,
        phone: f.phone,
        address: f.address,
        email: f.email,
        tax_id: f.tax_id,
        currency: f.currency,
        // Empty keeps the stored value: never save an invented 0 % VAT.
        default_tax:
          f.default_tax === "" || f.default_tax == null ? undefined : Number(f.default_tax),
        payment_terms: f.payment_terms,
        legal_name: f.legal_name ?? "",
        default_quote_validity_days:
          f.default_quote_validity_days === "" || f.default_quote_validity_days == null
            ? undefined
            : Number(f.default_quote_validity_days),
      });
    } catch (error: any) {
      toast.error(error?.message ?? "Les paramètres n'ont pas pu être enregistrés.");
      setBusy(false);
      return;
    }
    setBusy(false);
    toast.success("Paramètres enregistrés.");
    qc.invalidateQueries({ queryKey: ["company"] });
  };

  return (
    <div className="grid max-w-3xl grid-cols-1 gap-5">
      <Card>
        <CardHeader>
          <CardTitle>Profil de l'entreprise</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            {error && (
              <InlineError
                className="sm:col-span-2"
                title="Les paramètres de l'entreprise n'ont pas pu être chargés."
                onRetry={() => refetch()}
                retrying={isRefetching}
              />
            )}
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="company-name">Nom</Label>
              <Input
                id="company-name"
                autoComplete="organization"
                value={f.name ?? ""}
                onChange={(e) => setF({ ...f, name: e.target.value })}
              />
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="company-legal-name">Raison sociale (sur les factures)</Label>
              <Input
                id="company-legal-name"
                value={f.legal_name ?? ""}
                placeholder="Par défaut : le nom"
                onChange={(e) => setF({ ...f, legal_name: e.target.value })}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="company-phone">Téléphone</Label>
              <Input
                id="company-phone"
                {...numericInputProps("phone")}
                value={f.phone ?? ""}
                onChange={(e) => setF({ ...f, phone: e.target.value })}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="company-email">E-mail</Label>
              <Input
                id="company-email"
                type="email"
                autoComplete="email"
                value={f.email ?? ""}
                onChange={(e) => setF({ ...f, email: e.target.value })}
              />
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="company-address">Adresse</Label>
              <Textarea
                id="company-address"
                rows={2}
                autoComplete="street-address"
                value={f.address ?? ""}
                onChange={(e) => setF({ ...f, address: e.target.value })}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="company-tax-id">Matricule fiscal</Label>
              <Input
                id="company-tax-id"
                value={f.tax_id ?? ""}
                onChange={(e) => setF({ ...f, tax_id: e.target.value })}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="company-currency">Devise</Label>
              <Input
                id="company-currency"
                value={f.currency ?? "TND"}
                onChange={(e) => setF({ ...f, currency: e.target.value })}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="company-tax">TVA par défaut (%)</Label>
              <Input
                id="company-tax"
                {...numericInputProps("percent")}
                value={f.default_tax ?? ""}
                placeholder="Ex : 19"
                onChange={(e) => setF({ ...f, default_tax: e.target.value })}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="company-validity">Validité des devis (jours)</Label>
              <Input
                id="company-validity"
                inputMode="numeric"
                value={f.default_quote_validity_days ?? ""}
                onChange={(e) => setF({ ...f, default_quote_validity_days: e.target.value })}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="company-terms">Conditions de paiement</Label>
              <Input
                id="company-terms"
                value={f.payment_terms ?? ""}
                onChange={(e) => setF({ ...f, payment_terms: e.target.value })}
              />
            </div>
            <div className="flex justify-end sm:col-span-2">
              <Button type="submit" disabled={busy || !canEditCompany}>
                Enregistrer le profil
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {can("members.manage") && <MembersCard />}

      {/* Desktop entry to the spaces the mobile "Plus" sheet also lists. */}
      <nav aria-label="Autres espaces" className="rounded-sm border border-line bg-paper">
        <ul>
          <li>
            <Link
              to="/settings/catalogue"
              className="flex min-h-[52px] items-center gap-3.5 px-4 py-2 hover:bg-row-hover"
            >
              <Package className="size-5 text-muted-foreground" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">Catalogue</span>
                <span className="block text-[13px] text-muted-foreground">
                  raccourcis pour les lignes de devis
                </span>
              </span>
              <ChevronRight className="rtl-flip size-4 text-muted-foreground" aria-hidden="true" />
            </Link>
          </li>
          <li className="border-t border-line">
            <Link
              to="/delivery-notes"
              className="flex min-h-[52px] items-center gap-3.5 px-4 py-2 hover:bg-row-hover"
            >
              <Truck className="size-5 text-muted-foreground" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">Documents</span>
                <span className="block text-[13px] text-muted-foreground">bons de livraison</span>
              </span>
              <ChevronRight className="rtl-flip size-4 text-muted-foreground" aria-hidden="true" />
            </Link>
          </li>
        </ul>
      </nav>
    </div>
  );
}
