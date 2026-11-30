import { useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import { formatTND, UNITS } from "@/shared/lib/format";
import { Edit, MoreHorizontal, Package, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { createProduct, fetchProducts, setProductActive, updateProduct } from "./products.api";
import { filterProducts, summarizeProducts } from "./products.helpers";
import { ProductFormDialog } from "./ProductFormDialog";
import type { Product, ProductDraft, ProductFilter } from "./products.types";
import { validateProductDraft } from "./products.validation";

export function ProductsPage() {
  const { profile, user } = useAuth();
  const companyId = profile?.company_id;
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<ProductFilter>("all");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [toggleTarget, setToggleTarget] = useState<Product | null>(null);

  const {
    data: products = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: ["products", companyId],
    enabled: !!companyId,
    queryFn: () => fetchProducts(companyId!),
  });
  const summary = useMemo(() => summarizeProducts(products), [products]);
  const visibleProducts = useMemo(
    () => filterProducts(products, search, filter),
    [products, search, filter],
  );

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["products", companyId] });
    qc.invalidateQueries({ queryKey: ["active-products", companyId] });
  };

  const saveProduct = useMutation({
    mutationFn: async (draft: ProductDraft) => {
      const validation = validateProductDraft(draft);
      if (!validation.ok) throw new Error(validation.error);
      if (!companyId) throw new Error("Entreprise introuvable");
      return editing
        ? updateProduct(editing.id, validation.data)
        : createProduct({ companyId, createdBy: user?.id, product: validation.data });
    },
    onSuccess: () => {
      toast.success(editing ? "Produit mis à jour." : "Produit ajouté au catalogue.");
      setFormOpen(false);
      setEditing(null);
      invalidate();
    },
    onError: (err: any) => toast.error(err?.message ?? "Impossible d'enregistrer le produit"),
  });

  const toggleProduct = useMutation({
    mutationFn: (product: Product) => setProductActive(product.id, !product.is_active),
    onSuccess: (product) => {
      toast.success(product.is_active ? "Produit réactivé." : "Produit désactivé.");
      setToggleTarget(null);
      invalidate();
    },
    onError: (err: any) => toast.error(err?.message ?? "Impossible de modifier le statut"),
  });

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-3xl font-black tracking-tight">Produits</h1>
          <p className="mt-1 text-muted-foreground">
            Créez un catalogue simple pour réutiliser vos prestations dans les devis.
          </p>
        </div>
        <Button
          className="bg-accent text-accent-foreground hover:bg-accent/90"
          onClick={() => {
            setEditing(null);
            setFormOpen(true);
          }}
        >
          <Plus className="size-4" />
          Nouveau produit
        </Button>
      </div>

      <div className="grid gap-3 md:grid-cols-4">
        <SummaryCard label="Produits actifs" value={summary.active} detail="Prêts à être ajoutés" />
        <SummaryCard
          label="Produits inactifs"
          value={summary.inactive}
          detail="Masqués du sélecteur"
        />
        <SummaryCard label="Type principal" value={summary.mainType} detail="Catalogue" />
        <SummaryCard
          label="Dernière mise à jour"
          value={
            summary.latest ? new Date(summary.latest.updated_at).toLocaleDateString("fr-FR") : "-"
          }
          detail={summary.latest?.name ?? "Aucun produit"}
        />
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative min-w-[260px] flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Rechercher un produit..."
            className="h-11 rounded-[11px] bg-card pl-9"
          />
        </div>
        <div className="inline-flex rounded-[11px] bg-muted p-1">
          {[
            ["all", "Tous"],
            ["active", "Actifs"],
            ["inactive", "Inactifs"],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setFilter(value as ProductFilter)}
              className={cn(
                "rounded-md px-3 py-2 text-xs font-bold text-muted-foreground",
                filter === value && "bg-card text-foreground shadow-sm",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <Card className="overflow-hidden">
        <div className="hidden grid-cols-[minmax(260px,1.55fr)_150px_100px_150px_105px_120px] gap-4 border-b bg-muted/35 px-5 py-3 text-[10px] font-black uppercase tracking-[0.06em] text-muted-foreground lg:grid">
          <div>Produit</div>
          <div>Type de produit</div>
          <div>Unité</div>
          <div>Prix de base</div>
          <div>Statut</div>
          <div className="text-right">Actions</div>
        </div>
        {isLoading ? (
          <div className="space-y-2 p-4">
            <Skeleton className="h-16" />
            <Skeleton className="h-16" />
            <Skeleton className="h-16" />
          </div>
        ) : error ? (
          <div className="p-8 text-center text-sm text-destructive">
            Impossible de charger les produits.
          </div>
        ) : products.length === 0 ? (
          <EmptyState />
        ) : visibleProducts.length === 0 ? (
          <div className="p-10 text-center text-sm text-muted-foreground">
            Aucun produit ne correspond à votre recherche.
          </div>
        ) : (
          visibleProducts.map((product) => (
            <ProductRow
              key={product.id}
              product={product}
              onEdit={() => {
                setEditing(product);
                setFormOpen(true);
              }}
              onToggle={() => setToggleTarget(product)}
            />
          ))
        )}
      </Card>

      <ProductFormDialog
        open={formOpen}
        product={editing}
        saving={saveProduct.isPending}
        onOpenChange={(open) => {
          setFormOpen(open);
          if (!open) setEditing(null);
        }}
        onSave={(draft) => saveProduct.mutate(draft)}
      />

      <AlertDialog open={!!toggleTarget} onOpenChange={(open) => !open && setToggleTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {toggleTarget?.is_active ? "Désactiver ce produit ?" : "Réactiver ce produit ?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {toggleTarget?.is_active
                ? "Il ne sera plus proposé lors de l'ajout d'un produit à un devis. Les devis existants ne seront pas modifiés."
                : "Il sera à nouveau proposé lors de l'ajout d'un produit à un devis."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={toggleProduct.isPending}>Annuler</AlertDialogCancel>
            <AlertDialogAction
              disabled={toggleProduct.isPending || !toggleTarget}
              onClick={() => toggleTarget && toggleProduct.mutate(toggleTarget)}
            >
              Confirmer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function SummaryCard({
  label,
  value,
  detail,
}: {
  label: string;
  value: string | number;
  detail: string;
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="text-[11px] font-black uppercase text-muted-foreground">{label}</div>
        <div className="mt-1 truncate text-xl font-black">{value}</div>
        <div className="mt-1 truncate text-xs text-muted-foreground">{detail}</div>
      </CardContent>
    </Card>
  );
}

function ProductRow({
  product,
  onEdit,
  onToggle,
}: {
  product: Product;
  onEdit: () => void;
  onToggle: () => void;
}) {
  return (
    <div className="grid gap-3 border-b px-5 py-4 last:border-b-0 hover:bg-muted/20 lg:grid-cols-[minmax(260px,1.55fr)_150px_100px_150px_105px_120px] lg:items-center">
      <div className="flex min-w-0 items-center gap-3">
        <div className="grid size-10 shrink-0 place-items-center rounded-[11px] bg-muted text-muted-foreground">
          <Package className="size-4" />
        </div>
        <div className="min-w-0">
          <div className="truncate font-bold">{product.name}</div>
        </div>
      </div>
      <Cell label="Type">{product.product_type}</Cell>
      <Cell label="Unité">{UNITS[product.unit] ?? product.unit}</Cell>
      <Cell label="Prix">
        <span className="font-black tabular-nums">{formatTND(product.base_price)}</span>
      </Cell>
      <Cell label="Statut">
        <Badge
          className={
            product.is_active
              ? "border-success/30 bg-success/10 text-success"
              : "border-border bg-muted text-muted-foreground"
          }
        >
          {product.is_active ? "Actif" : "Inactif"}
        </Badge>
      </Cell>
      <div className="flex justify-start gap-2 lg:justify-end">
        <Button size="sm" variant="outline" onClick={onEdit}>
          <Edit className="size-4" />
          Modifier
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="icon" variant="outline" aria-label="Actions produit">
              <MoreHorizontal className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={onToggle}>
              {product.is_active ? "Désactiver" : "Activer"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}

function Cell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <span className="mr-2 text-[11px] font-semibold text-muted-foreground lg:hidden">
        {label}
      </span>
      {children}
    </div>
  );
}

function EmptyState() {
  return (
    <div className="p-12 text-center">
      <div className="mx-auto mb-3 grid size-12 place-items-center rounded-md bg-muted text-muted-foreground">
        <Package className="size-5" />
      </div>
      <div className="font-bold">Aucun produit dans le catalogue.</div>
      <div className="mt-1 text-sm text-muted-foreground">
        Ajoutez vos produits fréquents pour créer les devis plus rapidement.
      </div>
    </div>
  );
}
