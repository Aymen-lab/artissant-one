import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { formatTND, UNITS } from "@/shared/lib/format";
import { Package, Search } from "lucide-react";
import { fetchActiveProducts } from "./products.api";
import { filterProducts } from "./products.helpers";
import type { Product } from "./products.types";

export function ProductSelectorDialog({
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
  const filtered = useMemo(() => filterProducts(products, search, "active"), [products, search]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Ajouter depuis le catalogue</DialogTitle>
        </DialogHeader>
        <div className="relative">
          <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Rechercher un produit..."
            className="ps-9"
          />
        </div>
        <div className="max-h-[460px] overflow-auto rounded-md border">
          {isLoading ? (
            <div className="space-y-2 p-3">
              <Skeleton className="h-16" />
              <Skeleton className="h-16" />
              <Skeleton className="h-16" />
            </div>
          ) : error ? (
            <div className="p-5 text-sm text-destructive">Impossible de charger les produits.</div>
          ) : filtered.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              Aucun produit actif ne correspond à votre recherche.
            </div>
          ) : (
            filtered.map((product) => (
              <div
                key={product.id}
                className="flex flex-col gap-3 border-b p-3 last:border-b-0 sm:flex-row sm:items-center"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <div className="grid size-10 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground">
                    <Package className="size-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{product.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {product.product_type} · {UNITS[product.unit] ?? product.unit}
                    </div>
                  </div>
                </div>
                <div className="font-semibold tabular-nums">{formatTND(product.base_price)}</div>
                <Button
                  size="sm"
                  onClick={() => {
                    onSelect(product);
                    onOpenChange(false);
                  }}
                >
                  Ajouter
                </Button>
              </div>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
