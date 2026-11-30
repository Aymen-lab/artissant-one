import { Link } from "@tanstack/react-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatTND } from "@/shared/lib/format";
import {
  Archive,
  Copy,
  Edit,
  FileText,
  GitBranch,
  MoreHorizontal,
  Printer,
  type LucideIcon,
} from "lucide-react";
import type { QuoteStatus } from "../quote-status";
import type { QuoteWorkStatus } from "../quote-workflow";
import { QUOTE_WORK_STATUS_LABELS } from "../quote-workflow";
import type { QuoteCapabilities } from "../quote-capabilities";

const STATUS_META: Record<string, { label: string; cls: string }> = {
  draft: { label: "Brouillon", cls: "border-slate-300 bg-slate-100 text-slate-700" },
  sent: { label: "Envoyé", cls: "border-primary/20 bg-primary/10 text-primary" },
  follow_up: { label: "Relance", cls: "border-warning/30 bg-warning/15 text-warning" },
  accepted: { label: "Accepté", cls: "border-success/30 bg-success/15 text-success" },
  rejected: { label: "Refusé", cls: "border-destructive/30 bg-destructive/10 text-destructive" },
};

export function QuoteCaseHeader({
  backTo,
  backLabel,
  quoteNumber,
  title,
  customerName,
  dateLabel,
  total,
  status,
  workStatus,
  nextAction,
  primary,
  secondary,
  capabilities,
  onEdit,
  onDuplicate,
  onAmendment,
  onArchive,
  onPrint,
  busy,
}: {
  backTo: "/quotes" | "/work";
  backLabel: string;
  quoteNumber: string;
  title: string;
  customerName: string;
  dateLabel: string;
  total: number;
  status: QuoteStatus;
  workStatus: QuoteWorkStatus | null;
  nextAction: string;
  primary: { label: string; icon: LucideIcon; action?: () => void; disabled?: boolean } | null;
  secondary?: { label: string; action: () => void; tone?: "destructive" } | null;
  capabilities: QuoteCapabilities;
  onEdit: () => void;
  onDuplicate: () => void;
  onAmendment: () => void;
  onArchive: () => void;
  onPrint: () => void;
  busy: boolean;
}) {
  const PrimaryIcon = primary?.icon;

  return (
    <div className="screen-only space-y-3">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Link to={backTo} className="hover:text-foreground">
          ‹ {backLabel}
        </Link>
        <span>/</span>
        <span>{quoteNumber}</span>
      </div>

      <section className="overflow-hidden rounded-[17px] border bg-card shadow-[0_5px_18px_rgba(23,41,69,0.045)]">
        <div className="p-5 sm:p-[22px]">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-black tracking-tight">{title}</h1>
                <Badge className={STATUS_META[status]?.cls}>
                  {STATUS_META[status]?.label ?? status}
                </Badge>
                {workStatus && (
                  <Badge variant="secondary">{QUOTE_WORK_STATUS_LABELS[workStatus]}</Badge>
                )}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span>{customerName}</span>
                <span className="size-1 rounded-full bg-muted-foreground/40" />
                <span>{quoteNumber}</span>
                <span className="size-1 rounded-full bg-muted-foreground/40" />
                <span>{dateLabel}</span>
              </div>
            </div>
            <div className="lg:text-right">
              <div className="text-2xl font-black tracking-tight">{formatTND(total)}</div>
              <div className="mt-1 text-[11px] text-muted-foreground">Montant TTC du devis</div>
            </div>
          </div>

          <div className="mt-5 flex flex-col gap-3 border-t pt-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="hidden items-center gap-3 text-sm text-muted-foreground sm:flex">
              <div className="grid size-9 place-items-center rounded-[10px] bg-accent/15 text-accent">
                <FileText className="size-4" />
              </div>
              <div>
                <div className="text-[11px] font-extrabold uppercase">Prochaine étape</div>
                <div className="font-semibold text-foreground">{nextAction}</div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 lg:justify-end">
              {secondary && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={secondary.action}
                  className={
                    secondary.tone === "destructive"
                      ? "border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"
                      : undefined
                  }
                >
                  {secondary.label}
                </Button>
              )}
              {primary && PrimaryIcon && (
                <Button
                  onClick={primary.action}
                  disabled={primary.disabled || busy}
                  className="bg-accent text-accent-foreground hover:bg-accent/90"
                >
                  <PrimaryIcon className="mr-2 size-4" />
                  {primary.label}
                </Button>
              )}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="icon" aria-label="Plus d'actions">
                    <MoreHorizontal className="size-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem disabled={!capabilities.canEditQuote} onClick={onEdit}>
                    <Edit className="mr-2 size-4" />
                    Modifier
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={!capabilities.canDuplicateQuote || busy}
                    onClick={onDuplicate}
                  >
                    <Copy className="mr-2 size-4" />
                    Dupliquer
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={!capabilities.canCreateAmendment || busy}
                    onClick={onAmendment}
                  >
                    <GitBranch className="mr-2 size-4" />
                    Avenant
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={onPrint}>
                    <Printer className="mr-2 size-4" />
                    Imprimer / PDF
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={!capabilities.canArchiveQuote || busy}
                    onClick={onArchive}
                  >
                    <Archive className="mr-2 size-4" />
                    Archiver
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
