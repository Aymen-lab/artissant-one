import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Textarea } from "@/components/ui/textarea";
import { formatTND, PRODUCT_TYPES, UNITS } from "@/shared/lib/format";
import { format } from "date-fns";
import { Archive, Edit, Printer, ArrowLeft, Copy, GitBranch, FileText } from "lucide-react";
import { toast } from "sonner";
import { ConvertToInvoiceDialog } from "./ConvertToInvoiceDialog";
import { QuoteDocument } from "./QuoteDocument";
import { QuoteLifecycleStepper } from "./QuoteLifecycleStepper";
import { QuoteStatusActions } from "./QuoteStatusActions";
import {
  archiveQuote,
  createAmendmentQuote,
  createInvoiceFromQuote,
  duplicateQuote,
  fetchChildAmendments,
  fetchParentQuote,
} from "./quotes.api";
import type { QuoteStatus } from "./quote-status";
import type { QuoteRef, QuoteType } from "./quote.types";

// ─── Badge helpers ────────────────────────────────────────────────────────────

const QUOTE_TYPE_META: Record<QuoteType, { label: string; cls: string } | undefined> = {
  initial: undefined, // no badge for normal quotes
  amendment: {
    label: "Avenant",
    cls: "bg-warning/15 text-warning border-warning/30 border",
  },
  duplicate: {
    label: "Copie",
    cls: "bg-muted text-muted-foreground",
  },
};

const STATUS_META: Record<string, { label: string; cls: string }> = {
  draft: { label: "Brouillon", cls: "bg-muted text-muted-foreground" },
  sent: { label: "Envoyé", cls: "bg-primary/10 text-primary" },
  follow_up: { label: "Relance", cls: "bg-warning/15 text-warning" },
  accepted: { label: "Accepté", cls: "bg-success/15 text-success" },
  rejected: { label: "Refusé", cls: "bg-destructive/15 text-destructive" },
};

// ─── Main component ───────────────────────────────────────────────────────────

export function QuoteDetailPage({ id }: { id: string }) {
  const { profile } = useAuth();
  const cid = profile?.company_id;
  const qc = useQueryClient();
  const nav = useNavigate();
  const [convertOpen, setConvertOpen] = useState(false);
  const defaultDue = new Date();
  defaultDue.setDate(defaultDue.getDate() + 30);
  const [dueDate, setDueDate] = useState<Date>(defaultDue);
  const [converting, setConverting] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [creatingAmendment, setCreatingAmendment] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [archiveReason, setArchiveReason] = useState("");
  const [archiving, setArchiving] = useState(false);

  // ── Main quote data ──
  const { data } = useQuery({
    queryKey: ["quote", id],
    enabled: !!cid,
    queryFn: async () => {
      const [{ data: q }, { data: lines }, { data: company }, { data: existingInvoice }] =
        await Promise.all([
          supabase.from("quotes").select("*, customers(*)").eq("id", id).single(),
          supabase.from("quote_lines").select("*").eq("quote_id", id).order("position"),
          supabase.from("companies").select("*").eq("id", cid!).single(),
          supabase
            .from("invoices")
            .select("id, invoice_number, status, balance, paid, cancelled_at")
            .eq("quote_id", id)
            .maybeSingle(),
        ]);
      return { q, lines: lines ?? [], company, existingInvoice };
    },
  });

  // ── Parent quote (if this is an amendment/duplicate) ──
  const parentQuoteId = data?.q?.parent_quote_id as string | null | undefined;
  const { data: parentQuote } = useQuery<QuoteRef | null>({
    queryKey: ["quote-parent", parentQuoteId],
    enabled: !!parentQuoteId,
    queryFn: () => fetchParentQuote(parentQuoteId!),
  });

  // ── Child amendments (if this is an initial quote) ──
  const quoteType = (data?.q?.quote_type ?? "initial") as QuoteType;
  const isInitial = quoteType === "initial";
  const { data: childAmendments = [] } = useQuery<QuoteRef[]>({
    queryKey: ["quote-amendments", id],
    enabled: isInitial, // only load for initial quotes
    queryFn: () => fetchChildAmendments(id),
  });

  if (!data?.q) return <div className="text-muted-foreground p-4">Chargement…</div>;
  const { q, lines, company, existingInvoice } = data;
  const status = q.status as QuoteStatus;
  const hasPhone = !!(q.customers?.whatsapp || q.customers?.phone);
  const isRejected = status === "rejected";
  const isArchived = !!q.archived_at;
  const canArchive = !isArchived && !existingInvoice;
  const editBlockedReason = isArchived
    ? "Ce devis est archive."
    : existingInvoice
      ? "Ce devis est déjà facturé."
      : status === "accepted"
        ? "Ce devis est accepté. Créez la facture ou rouvrez le devis avant modification."
        : null;

  const getStep = (): number => {
    if (existingInvoice?.status === "paid") return 4;
    if (existingInvoice) return 3;
    if (status === "accepted") return 2;
    if (status === "sent" || status === "follow_up") return 1;
    return 0;
  };
  const currentStep = getStep();

  // ── Actions ──

  const setStatus = async (newStatus: QuoteStatus) => {
    if (isArchived) return;
    setUpdatingStatus(true);
    const { error } = await supabase.from("quotes").update({ status: newStatus }).eq("id", id);
    setUpdatingStatus(false);
    if (error) {
      toast.error(error.message);
    } else {
      toast.success("Statut mis à jour");
      qc.invalidateQueries({ queryKey: ["quote", id] });
      qc.invalidateQueries({ queryKey: ["quotes"] });
      qc.invalidateQueries({ queryKey: ["dashboard-actions", cid] });
    }
  };

  const sendWhatsApp = (markAsSent = false) => {
    if (!hasPhone || isArchived) return;
    const linesTxt = lines
      .map(
        (l: any) =>
          `• ${PRODUCT_TYPES[l.product_type] ?? l.product_type} — ${l.description ?? ""} (${l.quantity} ${UNITS[l.unit] ?? l.unit}) = ${formatTND(l.total)}`,
      )
      .join("\n");
    const msg =
      `*Devis ${q.quote_number}*\n${company?.name ?? ""}\n\n` +
      `Bonjour ${q.customers?.name},\n\n` +
      `Voici votre devis pour ${q.project_name || "votre projet"} :\n\n` +
      `${linesTxt}\n\n` +
      `*Total : ${formatTND(q.total)}*\n\nMerci pour votre confiance.`;
    const phone = (q.customers?.whatsapp || q.customers?.phone || "").replace(/\D/g, "");
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`, "_blank");
    if (markAsSent && status === "draft") {
      setStatus("sent");
    }
  };

  const sendReminderWhatsApp = () => {
    if (!hasPhone || !existingInvoice || isArchived) return;
    const msg =
      `Bonjour ${q.customers?.name},\n\n` +
      `Nous vous rappelons que la facture *${existingInvoice?.invoice_number ?? ""}* ` +
      `d'un montant de *${formatTND(existingInvoice?.balance ?? 0)}* reste à payer.\n\n` +
      `Merci de régulariser votre situation.\n${company?.name ?? ""}`;
    const phone = (q.customers?.whatsapp || q.customers?.phone || "").replace(/\D/g, "");
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`, "_blank");
  };

  const convertToInvoice = async () => {
    if (isArchived) return;
    setConverting(true);
    try {
      const newInv = await createInvoiceFromQuote({
        quoteId: q.id,
        dueDate: format(dueDate, "yyyy-MM-dd"),
      });

      toast.success("Facture créée");
      setConvertOpen(false);
      qc.invalidateQueries({ queryKey: ["invoices"] });
      qc.invalidateQueries({ queryKey: ["quote", id] });
      qc.invalidateQueries({ queryKey: ["dashboard-actions", cid] });
      nav({ to: "/invoices/$id", params: { id: newInv.id } });
    } catch (e: any) {
      toast.error(e.message ?? "Impossible de créer la facture");
    } finally {
      setConverting(false);
    }
  };

  const handleCreateAmendment = async () => {
    if (!cid || isArchived) return;
    setCreatingAmendment(true);
    try {
      const newId = await createAmendmentQuote({
        originalQuoteId: id,
        companyId: cid,
        createdBy: profile?.id,
      });
      toast.success("Avenant créé");
      qc.invalidateQueries({ queryKey: ["quotes"] });
      qc.invalidateQueries({ queryKey: ["quote-amendments", id] });
      nav({ to: "/quotes/$id/edit", params: { id: newId } });
    } catch (e: any) {
      toast.error(e.message ?? "Impossible de créer l'avenant");
    } finally {
      setCreatingAmendment(false);
    }
  };

  const handleDuplicate = async () => {
    if (!cid) return;
    setDuplicating(true);
    try {
      const newId = await duplicateQuote({
        originalQuoteId: id,
        companyId: cid,
        createdBy: profile?.id,
      });
      toast.success("Devis dupliqué");
      qc.invalidateQueries({ queryKey: ["quotes"] });
      nav({ to: "/quotes/$id/edit", params: { id: newId } });
    } catch (e: any) {
      toast.error(e.message ?? "Impossible de dupliquer le devis");
    } finally {
      setDuplicating(false);
    }
  };

  const handleArchive = async () => {
    setArchiving(true);
    try {
      await archiveQuote(id, archiveReason);
      toast.success("Devis archive");
      setArchiveOpen(false);
      setArchiveReason("");
      qc.invalidateQueries({ queryKey: ["quote", id] });
      qc.invalidateQueries({ queryKey: ["quote-edit", id] });
      qc.invalidateQueries({ queryKey: ["quotes"] });
      qc.invalidateQueries({ queryKey: ["dashboard-actions", cid] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats", cid] });
    } catch (e: any) {
      toast.error(e.message ?? "Impossible d'archiver le devis");
    } finally {
      setArchiving(false);
    }
  };

  const typeMeta = QUOTE_TYPE_META[quoteType];

  return (
    <div className="space-y-5 max-w-4xl">
      {/* ── Top bar ── */}
      <div className="flex items-center justify-between gap-3 no-print flex-wrap">
        <Link
          to="/quotes"
          className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4 mr-1" />
          Devis
        </Link>
        <div className="flex gap-2 flex-wrap">
          {editBlockedReason ? (
            <div className="flex flex-col items-end gap-1">
              <Button variant="outline" size="sm" disabled title={editBlockedReason}>
                <Edit className="size-4 mr-2" />
                Modifier
              </Button>
              <span className="max-w-56 text-right text-[11px] text-muted-foreground">
                {editBlockedReason}
              </span>
            </div>
          ) : (
            <Button
              variant="outline"
              size="sm"
              onClick={() => nav({ to: "/quotes/$id/edit", params: { id: q.id } })}
            >
              <Edit className="size-4 mr-2" />
              Modifier
            </Button>
          )}
          {/* Duplicate button — always available */}
          {!isArchived && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setArchiveOpen(true)}
              disabled={!canArchive || archiving}
              title={canArchive ? "Archiver ce devis" : "Un devis facture ne peut pas etre archive"}
            >
              <Archive className="size-4 mr-2" />
              Archiver le devis
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={handleDuplicate}
            disabled={duplicating}
            title="Créer une copie indépendante de ce devis"
          >
            <Copy className="size-4 mr-2" />
            {duplicating ? "Copie…" : "Dupliquer"}
          </Button>
          {/* Amendment button — only for initial quotes */}
          {isInitial && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleCreateAmendment}
              disabled={creatingAmendment || isArchived}
              title="Créer un avenant lié à ce devis"
            >
              <GitBranch className="size-4 mr-2" />
              {creatingAmendment ? "Création…" : "Avenant"}
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="size-4 mr-2" />
            Imprimer / PDF
          </Button>
        </div>
      </div>

      {/* ── Amendment/duplicate type badge + parent link ── */}
      {(typeMeta || parentQuote) && (
        <div className="no-print flex items-center gap-3 flex-wrap text-sm">
          {typeMeta && <Badge className={typeMeta.cls}>{typeMeta.label}</Badge>}
          {parentQuote && (
            <span className="text-muted-foreground">
              {quoteType === "amendment" ? "Avenant du devis " : "Copie du devis "}
              <Link
                to="/quotes/$id"
                params={{ id: parentQuote.id }}
                className="text-primary hover:underline font-medium"
              >
                {parentQuote.quote_number}
              </Link>
            </span>
          )}
        </div>
      )}

      {/* ── Lifecycle stepper ── */}
      {isArchived && (
        <Card className="no-print border-muted bg-muted/30">
          <CardContent className="p-4 text-sm">
            <div className="font-semibold">Devis archive</div>
            <div className="text-muted-foreground mt-1">
              Ce devis reste conserve avec son numero, mais il est masque des vues courantes.
              {q.archive_reason ? ` Motif : ${q.archive_reason}` : ""}
            </div>
          </CardContent>
        </Card>
      )}

      {!isArchived && (
        <Card className="no-print">
          <CardContent className="p-5">
            <QuoteLifecycleStepper currentStep={currentStep} rejected={isRejected} />
          </CardContent>
        </Card>
      )}

      {/* ── Status actions ── */}
      {!isArchived && (
        <div className="no-print">
          <QuoteStatusActions
            status={status}
            hasPhone={hasPhone}
            existingInvoice={existingInvoice as any}
            updatingStatus={updatingStatus}
            onSetStatus={setStatus}
            onWhatsApp={sendWhatsApp}
            onReminderWhatsApp={sendReminderWhatsApp}
            onOpenConvert={() => {
              const d = new Date();
              d.setDate(d.getDate() + 30);
              setDueDate(d);
              setConvertOpen(true);
            }}
          />
        </div>
      )}

      {/* ── Convert to invoice dialog ── */}
      <ConvertToInvoiceDialog
        open={convertOpen}
        dueDate={dueDate}
        total={Number(q.total)}
        customerName={q.customers?.name}
        converting={converting}
        onOpenChange={setConvertOpen}
        onDueDateChange={setDueDate}
        onConvert={convertToInvoice}
      />

      {/* ── Quote document (printable) ── */}
      <AlertDialog open={archiveOpen} onOpenChange={setArchiveOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Archiver le devis</AlertDialogTitle>
            <AlertDialogDescription>
              Le devis sera conserve avec son numero et masque des listes courantes.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Textarea
            value={archiveReason}
            onChange={(e) => setArchiveReason(e.target.value)}
            placeholder="Motif optionnel"
          />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={archiving}>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={handleArchive} disabled={archiving}>
              {archiving ? "Archivage..." : "Archiver le devis"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <QuoteDocument quote={q} lines={lines} company={company} status={status} />

      {/* ── Child amendments section (only for initial quotes with children) ── */}
      {isInitial && childAmendments.length > 0 && (
        <Card className="no-print">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <GitBranch className="size-4 text-warning" />
              Avenants / Devis complémentaires ({childAmendments.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y">
              {childAmendments.map((child) => {
                const sm = STATUS_META[child.status] ?? {
                  label: child.status,
                  cls: "bg-muted text-muted-foreground",
                };
                return (
                  <Link
                    key={child.id}
                    to="/quotes/$id"
                    params={{ id: child.id }}
                    className="flex items-center gap-3 px-4 py-3 hover:bg-muted/30"
                  >
                    <FileText className="size-4 text-warning shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-medium">{child.quote_number}</span>
                        <Badge className="bg-warning/15 text-warning border-warning/30 border text-[10px]">
                          Avenant
                        </Badge>
                        <Badge className={`${sm.cls} text-[10px]`}>{sm.label}</Badge>
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {new Date(child.created_at).toLocaleDateString("fr-FR")}
                      </div>
                    </div>
                    <div className="text-sm font-semibold shrink-0">{formatTND(child.total)}</div>
                  </Link>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
