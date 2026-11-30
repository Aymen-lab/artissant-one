import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, numericInputProps } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { buttonVariants } from "@/components/ui/button";
import { StateChip } from "@/components/ui/state-chip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Phone,
  Search,
  Trash2,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";
import { EmptyState, InlineError, ListSkeleton, usePageHeader } from "@/shared/components";
import {
  CUSTOMER_RISK_STATE,
  CUSTOMER_STATE,
  stateLabels,
  stateToken,
} from "@/shared/lib/state-tokens";
import { archiveCustomer, saveCustomer } from "./customers.api";
import { useCustomers } from "./customers.hooks";
import type { Customer as Cust, CustomerDuplicate } from "./customers.types";
import { Segmented } from "@/components/ui/segmented";
import { CUSTOMERS_COPY as C } from "./customers.copy";

const STATUS_LABEL = stateLabels(CUSTOMER_STATE);
const RISK_LABEL = { low: "Faible", medium: "Moyen", high: "Élevé" } as const;

export function CustomersPage() {
  const { profile } = useAuth();
  const cid = profile?.company_id;
  const qc = useQueryClient();
  const nav = useNavigate();
  const { q = "" } = useSearch({ from: "/_app/customers/" });
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Cust | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Cust | null>(null);
  const [archiveReason, setArchiveReason] = useState("");

  const openNew = () => {
    setEditing(null);
    setOpen(true);
  };
  usePageHeader({
    title: C.title,
    action: { label: C.newCustomer, icon: UserPlus, onClick: openNew },
  });

  const { data: list = [], error, isLoading, refetch, isRefetching } = useCustomers(cid);

  useEffect(() => {
    if (error) console.error("[customers] failed to load customers", error);
  }, [error]);

  const setQ = (value: string) =>
    nav({ to: "/customers", search: { q: value || undefined }, replace: true });

  const needle = q.toLowerCase();
  const filtered = list.filter(
    (c) => c.name.toLowerCase().includes(needle) || c.phone?.includes(q),
  );

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["customers"] });
    qc.invalidateQueries({ queryKey: ["dashboard", cid] });
    qc.invalidateQueries({ queryKey: ["dashboard-actions", cid] });
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await archiveCustomer(deleteTarget.id, archiveReason);
      toast.success(C.archived);
      refresh();
    } catch (error: any) {
      toast.error(error?.message || C.archiveFailed);
    }
    setDeleteTarget(null);
    setArchiveReason("");
  };

  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="relative sm:max-w-sm">
        <Search
          className="pointer-events-none absolute start-3 top-1/2 size-[18px] -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          type="search"
          aria-label={C.search}
          placeholder={C.search}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="ps-10"
        />
      </div>

      {isLoading ? (
        <ListSkeleton rows={6} />
      ) : error ? (
        <InlineError title={C.loadError} onRetry={() => refetch()} retrying={isRefetching} />
      ) : list.length === 0 ? (
        <EmptyState
          title={C.emptyTitle}
          description={C.emptyText}
          action={
            <Button onClick={openNew}>
              <UserPlus aria-hidden="true" />
              {C.newCustomer}
            </Button>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={C.noMatchTitle}
          description={C.noMatchText}
          action={
            <Button variant="outline" onClick={() => setQ("")}>
              {C.clearSearch}
            </Button>
          }
        />
      ) : (
        <section aria-label={C.listLabel} className="rounded-sm border border-line bg-paper">
          <ul>
            {filtered.map((c) => (
              <li
                key={c.id}
                className="relative flex items-center gap-3 border-t border-line px-3.5 py-3 first:border-t-0 hover:bg-row-hover md:px-4"
              >
                <span
                  aria-hidden="true"
                  className="grid size-9 shrink-0 place-items-center rounded-sm bg-ground font-display font-semibold text-ink"
                >
                  {c.name.charAt(0).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <Link
                    to="/customers/$id"
                    params={{ id: c.id }}
                    className="block truncate font-semibold text-ink after:absolute after:inset-0 hover:underline"
                  >
                    {c.name}
                  </Link>
                  <div className="truncate text-[13px] leading-[18px] text-muted-foreground">
                    {c.phone || c.whatsapp || "—"}
                    {c.address ? ` · ${c.address}` : ""}
                  </div>
                  <div className="mt-1 hidden flex-wrap gap-1.5 sm:flex">
                    <StateChip state={stateToken(CUSTOMER_STATE, c.status)} />
                    <StateChip state={stateToken(CUSTOMER_RISK_STATE, c.risk_level)} />
                  </div>
                </div>
                <div className="relative z-10 flex items-center gap-1">
                  {c.phone && (
                    <a
                      href={`tel:${c.phone}`}
                      aria-label={C.call(c.name)}
                      className={buttonVariants({
                        variant: "ghost",
                        size: "icon",
                        className: "text-ink",
                      })}
                    >
                      <Phone aria-hidden="true" />
                    </a>
                  )}
                  {c.whatsapp && (
                    <a
                      href={`https://wa.me/${c.whatsapp.replace(/\D/g, "")}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={C.whatsapp(c.name)}
                      className={buttonVariants({ variant: "ghost", size: "icon" })}
                    >
                      <MessageCircle aria-hidden="true" />
                    </a>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="hidden text-ink sm:inline-flex"
                    aria-label={C.edit(c.name)}
                    onClick={() => {
                      setEditing(c);
                      setOpen(true);
                    }}
                  >
                    <Pencil aria-hidden="true" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="hidden text-red hover:bg-red-soft hover:text-red sm:inline-flex"
                    aria-label={C.archive(c.name)}
                    onClick={() => setDeleteTarget(c)}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-ink sm:hidden"
                        aria-label={C.more(c.name)}
                      >
                        <MoreHorizontal aria-hidden="true" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        onClick={() => {
                          setEditing(c);
                          setOpen(true);
                        }}
                      >
                        <Pencil className="size-4" aria-hidden="true" />
                        {C.editShort}
                      </DropdownMenuItem>
                      <DropdownMenuItem className="text-red" onClick={() => setDeleteTarget(c)}>
                        <Trash2 className="size-4" aria-hidden="true" />
                        {C.archiveShort}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Dialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) setEditing(null);
        }}
      >
        <CustomerDialog
          cid={cid!}
          editing={editing}
          open={open}
          onSaved={() => {
            setOpen(false);
            setEditing(null);
            refresh();
          }}
        />
      </Dialog>

      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(o) => {
          if (!o) {
            setDeleteTarget(null);
            setArchiveReason("");
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{C.archiveTitle(deleteTarget?.name ?? "")}</AlertDialogTitle>
            <AlertDialogDescription>{C.archiveText}</AlertDialogDescription>
          </AlertDialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor="customer-archive-reason">{C.archiveReason}</Label>
            <Textarea
              id="customer-archive-reason"
              value={archiveReason}
              onChange={(e) => setArchiveReason(e.target.value)}
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>{C.cancel}</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className={buttonVariants({ variant: "danger" })}
            >
              {C.archiveConfirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

const BLANK = {
  name: "",
  phone: "",
  whatsapp: "",
  address: "",
  notes: "",
  status: "lead",
  risk_level: "low",
  customer_type: "particulier",
  legal_name: "",
  tax_id: "",
  email: "",
};

function CustomerDialog({
  cid,
  editing,
  open,
  onSaved,
}: {
  cid: string;
  editing: Cust | null;
  open: boolean;
  onSaved: () => void;
}) {
  const [f, setF] = useState<any>(BLANK);
  const [busy, setBusy] = useState(false);
  const [duplicates, setDuplicates] = useState<CustomerDuplicate[] | null>(null);

  useEffect(() => {
    if (open && editing) {
      setF({
        name: editing.name ?? "",
        phone: editing.phone ?? "",
        whatsapp: editing.whatsapp ?? "",
        address: editing.address ?? "",
        notes: editing.notes ?? "",
        status: editing.status ?? "lead",
        risk_level: editing.risk_level ?? "low",
        customer_type: editing.customer_type ?? "particulier",
        legal_name: editing.legal_name ?? "",
        tax_id: editing.tax_id ?? "",
        email: editing.email ?? "",
      });
    }
    if (!open) setF(BLANK);
    setDuplicates(null);
  }, [open, editing]);

  const save = async (allowDuplicate = false) => {
    if (!f.name.trim()) return toast.error(C.nameRequired);
    setBusy(true);
    try {
      const result = await saveCustomer({
        companyId: cid,
        values: f,
        editingId: editing?.id,
        allowDuplicate,
        onDuplicate: "return",
      });
      if (result.status === "duplicates") {
        setDuplicates(result.duplicates);
        setBusy(false);
        return;
      }
      toast.success(editing ? C.saved : C.added);
      onSaved();
    } catch (error: any) {
      toast.error(error?.message || C.saveFailed);
    }
    setBusy(false);
  };

  return (
    <DialogContent className="max-w-lg">
      <DialogHeader>
        <DialogTitle>{editing ? C.dialogEdit : C.dialogNew}</DialogTitle>
      </DialogHeader>
      <div className="grid gap-3">
        <Segmented
          label="Type de client"
          block
          value={f.customer_type ?? "particulier"}
          onChange={(v) => setF({ ...f, customer_type: v })}
          options={[
            { value: "particulier", label: "Particulier" },
            { value: "entreprise", label: "Entreprise" },
          ]}
        />
        <div className="grid gap-1.5">
          <Label htmlFor="customer-name">
            {f.customer_type === "entreprise" ? "Nom usuel *" : C.name}
          </Label>
          <Input
            id="customer-name"
            required
            autoComplete="name"
            value={f.name}
            onChange={(e) => setF({ ...f, name: e.target.value })}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="customer-phone">{C.phone}</Label>
            <Input
              id="customer-phone"
              {...numericInputProps("phone")}
              value={f.phone ?? ""}
              onChange={(e) => setF({ ...f, phone: e.target.value })}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="customer-whatsapp">{C.whatsappField}</Label>
            <Input
              id="customer-whatsapp"
              {...numericInputProps("phone")}
              value={f.whatsapp ?? ""}
              onChange={(e) => setF({ ...f, whatsapp: e.target.value })}
              placeholder="+216…"
            />
          </div>
        </div>
        {f.customer_type === "entreprise" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="customer-legal-name">Raison sociale</Label>
              <Input
                id="customer-legal-name"
                value={f.legal_name ?? ""}
                onChange={(e) => setF({ ...f, legal_name: e.target.value })}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="customer-tax-id">Matricule fiscal</Label>
              <Input
                id="customer-tax-id"
                value={f.tax_id ?? ""}
                onChange={(e) => setF({ ...f, tax_id: e.target.value })}
              />
            </div>
          </div>
        )}
        <div className="grid gap-1.5">
          <Label htmlFor="customer-address">{C.address}</Label>
          <Input
            id="customer-address"
            autoComplete="street-address"
            value={f.address ?? ""}
            onChange={(e) => setF({ ...f, address: e.target.value })}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="customer-status">{C.status}</Label>
            <Select value={f.status} onValueChange={(v) => setF({ ...f, status: v })}>
              <SelectTrigger id="customer-status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(STATUS_LABEL).map(([k, v]) => (
                  <SelectItem key={k} value={k}>
                    {v}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="customer-risk">{C.risk}</Label>
            <Select value={f.risk_level} onValueChange={(v) => setF({ ...f, risk_level: v })}>
              <SelectTrigger id="customer-risk">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(RISK_LABEL).map(([k, v]) => (
                  <SelectItem key={k} value={k}>
                    {v}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="customer-notes">{C.notes}</Label>
          <Textarea
            id="customer-notes"
            value={f.notes ?? ""}
            onChange={(e) => setF({ ...f, notes: e.target.value })}
            rows={3}
          />
        </div>
      </div>
      {duplicates && (
        <div
          role="alert"
          className="grid gap-2 rounded-sm border border-amber/50 bg-amber-soft p-3 text-sm"
        >
          <p className="font-medium text-amber-ink">Ce client existe peut-être déjà :</p>
          <ul className="grid gap-1">
            {duplicates.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {d.name}
                  <span className="text-muted-foreground">
                    {" "}
                    · même{" "}
                    {d.matched_on
                      .map((m) => (m === "phone" ? "téléphone" : "matricule"))
                      .join(" et ")}
                    {d.archived ? " · archivé" : ""}
                  </span>
                </span>
                <Link
                  to="/customers/$id"
                  params={{ id: d.id }}
                  className="text-sm font-medium text-primary hover:underline"
                >
                  Ouvrir
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      <DialogFooter>
        {duplicates ? (
          <Button variant="outline" onClick={() => save(true)} disabled={busy}>
            C'est un autre client, enregistrer
          </Button>
        ) : (
          <Button onClick={() => save()} disabled={busy}>
            {editing ? C.save : C.add}
          </Button>
        )}
      </DialogFooter>
    </DialogContent>
  );
}
