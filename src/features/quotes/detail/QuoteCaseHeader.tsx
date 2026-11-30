import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { StateChip } from "@/components/ui/state-chip";
import { Amount } from "@/components/ui/money-card";
import { FULFILMENT_STATE, QUOTE_STATE, stateToken } from "@/shared/lib/state-tokens";
import {
  ArrowRight,
  Copy,
  Edit,
  GitBranch,
  MoreHorizontal,
  Printer,
  Archive,
  type LucideIcon,
} from "lucide-react";
import type { QuoteStatus } from "../quote-status";
import type { QuoteWorkStatus } from "../quote-workflow";
import type { QuoteCapabilities } from "../quote-capabilities";

// The quote workspace header. Title, back and document number live in the shell page header
// (T134); this sheet carries the states, the total and the one primary action (T135).
export function QuoteCaseHeader({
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
  quoteNumber: string;
  customerName: string;
  dateLabel: string;
  total: number;
  status: QuoteStatus;
  workStatus: QuoteWorkStatus | null;
  /** Text of the next step; equals the primary label whenever there is a primary. */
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
    <section
      aria-label="Synthèse du devis"
      className="screen-only rounded-sm border-[1.5px] border-ink bg-paper"
    >
      <div className="grid gap-4 p-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-start md:p-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <StateChip state={stateToken(QUOTE_STATE, status)} />
            {workStatus && <StateChip kind="Réalisation" state={FULFILMENT_STATE[workStatus]} />}
          </div>
          <p className="mt-2 truncate text-[13px] leading-[18px] text-muted-foreground">
            {customerName} · {dateLabel}
          </p>
        </div>
        <div className="md:text-end">
          <Amount value={total} className="text-[clamp(24px,7.5vw,30px)] leading-[34px]" />
          <div className="text-xs text-muted-foreground">Montant TTC du devis</div>
        </div>
      </div>

      <div className="flex flex-col gap-3 border-t border-line px-4 py-3 md:flex-row md:items-center md:justify-between md:px-5">
        <div className="flex min-w-0 items-center gap-2.5 text-sm">
          <ArrowRight className="rtl-flip size-4 shrink-0 text-teal" aria-hidden="true" />
          <div className="min-w-0">
            <div className="text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">
              Prochaine étape
            </div>
            <div className="font-semibold text-ink" data-testid="next-step">
              {nextAction}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 md:justify-end">
          {secondary && (
            <Button
              variant={secondary.tone === "destructive" ? "destructive" : "outline"}
              onClick={secondary.action}
            >
              {secondary.label}
            </Button>
          )}
          {primary && PrimaryIcon && (
            <Button
              data-testid="primary-action"
              onClick={primary.action}
              disabled={primary.disabled || busy}
              className="flex-1 md:flex-none"
            >
              <PrimaryIcon aria-hidden="true" />
              {primary.label}
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" aria-label="Autres actions sur le devis">
                <MoreHorizontal aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem disabled={!capabilities.canEditQuote} onClick={onEdit}>
                <Edit className="size-4" aria-hidden="true" />
                Modifier
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={!capabilities.canDuplicateQuote || busy}
                onClick={onDuplicate}
              >
                <Copy className="size-4" aria-hidden="true" />
                Dupliquer
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={!capabilities.canCreateAmendment || busy}
                onClick={onAmendment}
              >
                <GitBranch className="size-4" aria-hidden="true" />
                Avenant
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onPrint}>
                <Printer className="size-4" aria-hidden="true" />
                Imprimer / PDF
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={!capabilities.canArchiveQuote || busy}
                onClick={onArchive}
              >
                <Archive className="size-4" aria-hidden="true" />
                Archiver
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </section>
  );
}
