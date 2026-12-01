import { useMemo, useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Package, Pencil, Plus, Power } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { StateChip } from "@/components/ui/state-chip";
import { usePageHeader } from "@/shared/components/PageHeader";
import { BTabs, Kebab, Kpi } from "@/shared/bplus";
import { dfmt, tnd, UNITS } from "@/shared/lib/format";
import { CUSTOMER_STATE } from "@/shared/lib/state-tokens";
import { createProduct, fetchProducts, setProductActive, updateProduct } from "./products.api";
import { PRODUCTS_COPY as C } from "./products.copy";
import { summarizeProducts } from "./products.helpers";
import { ProductFormDialog } from "./ProductFormDialog";
import type { Product, ProductDraft } from "./products.types";
import { validateProductDraft } from "./products.validation";

export type CatalogueFilter = "all" | "on" | "off";

const FILTERS: [CatalogueFilter, string, (p: Product) => boolean][] = [
  ["all", C.tabs.all, () => true],
  ["on", C.tabs.on, (p) => p.is_active],
  ["off", C.tabs.off, (p) => !p.is_active],
];

/** Catalogue (prototype finance.js `#/catalogue`), ported 1:1 on the real products table. */
export function ProductsPage() {
  const { profile, user, can } = useAuth();
  const canManage = can("products.manage");
  const companyId = profile?.company_id;
  const { f = "all" } = useSearch({ from: "/_app/settings/catalogue" });
  const nav = useNavigate();
  const qc = useQueryClient();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);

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

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["products", companyId] });
    void qc.invalidateQueries({ queryKey: ["active-products", companyId] });
  };

  const openForm = (product: Product | null) => {
    setEditing(product);
    setFormOpen(true);
  };

  const saveProduct = useMutation({
    mutationFn: async (draft: ProductDraft) => {
      const validation = validateProductDraft(draft);
      if (!validation.ok) throw new Error(validation.error);
      if (!companyId) throw new Error(C.noCompany);
      return editing
        ? updateProduct(editing.id, validation.data)
        : createProduct({ companyId, createdBy: user?.id, product: validation.data });
    },
    onSuccess: () => {
      toast(C.saved);
      setFormOpen(false);
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message || C.saveError),
  });

  const toggleProduct = useMutation({
    mutationFn: (product: Product) => setProductActive(product.id, !product.is_active),
    onSuccess: (product) => {
      toast(product.is_active ? C.activated : C.deactivated);
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message || C.toggleError),
  });

  usePageHeader({
    title: C.title,
    ownHead: true,
    crumbs: [{ label: C.settings, to: "/settings" }, { label: C.title }],
    actions: canManage
      ? [{ label: C.newProduct, icon: Plus, primary: true, onClick: () => openForm(null) }]
      : [],
  });

  const filter = FILTERS.find(([k]) => k === f) ?? FILTERS[0];
  const list = products.filter(filter[2]);

  return (
    <>
      <div className="head">
        <div>
          <h1>{C.title}</h1>
          <p className="sub">{C.sub}</p>
        </div>
      </div>
      <section className="kpis" aria-label={C.summary}>
        <Kpi label={C.kpi.active} value={summary.active} color="var(--in)" />
        <Kpi label={C.kpi.inactive} value={summary.inactive} color="var(--muted-foreground)" />
        <Kpi label={C.kpi.mainType} value={summary.mainType} color="var(--ink)" />
        <Kpi
          label={C.kpi.updated}
          value={summary.latest ? dfmt(summary.latest.updated_at) : "—"}
          color="var(--ink)"
        />
      </section>
      <BTabs
        label={C.title}
        items={FILTERS.map(([k, l, fn]) => [k, l, products.filter(fn).length])}
        value={filter[0]}
        onChange={(k) =>
          nav({ to: "/settings/catalogue", search: k === "all" ? {} : { f: k }, replace: true })
        }
      />
      <table className="tbl" style={{ marginTop: 6 }}>
        <thead>
          <tr>
            <th>{C.cols.product}</th>
            <th className="m-hide">{C.cols.type}</th>
            <th className="m-hide">{C.cols.unit}</th>
            <th className="r">{C.cols.price}</th>
            <th className="m-hide">{C.cols.status}</th>
            <th className="m-hide">
              <span className="sr">{C.cols.actions}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {isLoading ? (
            <tr>
              <td colSpan={6} className="empty">
                {C.loading}
              </td>
            </tr>
          ) : error ? (
            <tr>
              <td colSpan={6} className="empty" style={{ color: "var(--late)" }}>
                {C.loadError}
              </td>
            </tr>
          ) : list.length === 0 ? (
            <tr>
              <td colSpan={6} className="empty">
                {products.length ? C.emptyFilter : C.empty}
              </td>
            </tr>
          ) : (
            list.map((p) => {
              const unit = UNITS[p.unit] ?? p.unit;
              const toggleLabel = p.is_active ? C.deactivate : C.activate;
              return (
                <tr key={p.id}>
                  <td>
                    <div className="cust">
                      <span
                        className="logo"
                        style={{ background: "#F1F1F1", color: "var(--ink-2)" }}
                      >
                        <Package className="i" aria-hidden="true" />
                      </span>
                      <div>
                        {p.name}
                        <span className="m-only m-sub">
                          {p.product_type} · {unit}
                        </span>
                      </div>
                    </div>
                  </td>
                  <td className="m-hide">{p.product_type}</td>
                  <td className="m-hide">{unit}</td>
                  <td className="amt num">
                    {tnd(p.base_price)}
                    {canManage && (
                      <span className="m-only m-kebab">
                        <Kebab
                          items={[
                            { label: C.edit, icon: Pencil, onSelect: () => openForm(p) },
                            {
                              label: toggleLabel,
                              icon: Power,
                              onSelect: () => toggleProduct.mutate(p),
                            },
                          ]}
                        />
                      </span>
                    )}
                  </td>
                  <td className="m-hide">
                    <StateChip
                      state={{
                        ...(p.is_active ? CUSTOMER_STATE.active : CUSTOMER_STATE.inactive),
                        label: p.is_active ? C.activeState : C.inactiveState,
                        tone: p.is_active ? "collected" : "neutral",
                      }}
                    />
                  </td>
                  <td className="m-hide r">
                    {canManage && (
                      <>
                        <button type="button" className="btn btn-ghost" onClick={() => openForm(p)}>
                          {C.edit}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost"
                          disabled={toggleProduct.isPending}
                          onClick={() => toggleProduct.mutate(p)}
                        >
                          {toggleLabel}
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>

      <ProductFormDialog
        open={formOpen}
        product={editing}
        saving={saveProduct.isPending}
        onOpenChange={setFormOpen}
        onSave={(draft) => saveProduct.mutate(draft)}
      />
    </>
  );
}
