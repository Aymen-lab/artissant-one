import { createFileRoute } from "@tanstack/react-router";
import { ProductsPage } from "@/features/products/ProductsPage";
import { pageTitle } from "@/shared/lib/copy";

// D11.1 (F-01): the product catalogue lives under Paramètres › Catalogue.
export const Route = createFileRoute("/_app/settings/catalogue")({
  head: () => ({ meta: [{ title: pageTitle("Catalogue") }] }),
  component: ProductsPage,
});
