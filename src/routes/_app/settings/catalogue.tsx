import { createFileRoute } from "@tanstack/react-router";
import { ProductsPage, type CatalogueFilter } from "@/features/products/ProductsPage";
import { pageTitle } from "@/shared/lib/copy";

const FILTERS: readonly CatalogueFilter[] = ["all", "on", "off"];

// D11.1 (F-01): the product catalogue lives under Paramètres › Catalogue (prototype `#/catalogue`);
// the tab stays in the URL.
export const Route = createFileRoute("/_app/settings/catalogue")({
  validateSearch: (search: Record<string, unknown>): { f?: CatalogueFilter } => ({
    f: FILTERS.includes(search.f as CatalogueFilter) ? (search.f as CatalogueFilter) : undefined,
  }),
  head: () => ({ meta: [{ title: pageTitle("Catalogue") }] }),
  component: ProductsPage,
});
