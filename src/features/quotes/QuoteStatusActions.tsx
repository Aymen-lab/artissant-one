import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { formatTND } from "@/shared/lib/format";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  FileCheck,
  MessageCircle,
  Send,
  XCircle,
} from "lucide-react";
import type { QuoteStatus } from "./quote-status";

type ExistingInvoice = {
  id: string;
  invoice_number: string;
  status: string;
  balance: number;
} | null;

type QuoteStatusActionsProps = {
  status: QuoteStatus;
  hasPhone: boolean;
  existingInvoice: ExistingInvoice;
  updatingStatus: boolean;
  onSetStatus: (status: QuoteStatus) => void;
  onWhatsApp: (markAsSent?: boolean) => void;
  onReminderWhatsApp: () => void;
  onOpenConvert: () => void;
  onOpenDeposit?: () => void;
  onOpenDelivery?: () => void;
  onFocusWork?: () => void;
};

export function QuoteStatusActions({
  status,
  hasPhone,
  existingInvoice,
  updatingStatus,
  onSetStatus,
  onWhatsApp,
  onReminderWhatsApp,
  onOpenConvert,
  onOpenDeposit,
  onOpenDelivery,
  onFocusWork,
}: QuoteStatusActionsProps) {
  if (status === "rejected") {
    return (
      <div className="flex items-center gap-3 bg-destructive/5 border border-destructive/20 rounded-sm px-4 py-3 text-sm">
        <XCircle className="size-5 text-destructive shrink-0" />
        <div>
          <div className="font-semibold text-destructive">Devis refuse</div>
          <div className="text-muted-foreground text-xs mt-0.5">
            Ce devis a ete refuse. Vous pouvez le modifier et le renvoyer.
          </div>
        </div>
        <div className="ms-auto">
          <Button
            variant="outline"
            size="sm"
            onClick={() => onSetStatus("sent")}
            disabled={updatingStatus}
          >
            Rouvrir
          </Button>
        </div>
      </div>
    );
  }

  if (existingInvoice) {
    const isInvPaid = existingInvoice.status === "paid";
    return (
      <div
        className={`flex items-center gap-3 rounded-sm px-4 py-3 text-sm border ${
          isInvPaid ? "bg-success/5 border-success/20" : "bg-primary/5 border-primary/20"
        }`}
      >
        {isInvPaid ? (
          <CheckCircle2 className="size-5 text-success shrink-0" />
        ) : (
          <AlertCircle className="size-5 text-primary shrink-0" />
        )}
        <div>
          <div className={`font-semibold ${isInvPaid ? "text-success" : "text-primary"}`}>
            {isInvPaid ? "Facture payée" : "Facture créée - paiement en attente"}
          </div>
          <div className="text-muted-foreground text-xs mt-0.5">
            {existingInvoice.invoice_number}
            {!isInvPaid && ` - Reste : ${formatTND(existingInvoice.balance)}`}
          </div>
        </div>
        <div className="ms-auto flex gap-2">
          {!isInvPaid && hasPhone && (
            <Button size="sm" variant="outline" onClick={onReminderWhatsApp}>
              <MessageCircle className="size-4 me-1" />
              Rappel
            </Button>
          )}
          <Button size="sm" asChild>
            <Link to="/invoices/$id" params={{ id: existingInvoice.id }}>
              <Eye className="size-4 me-1" />
              Voir la facture
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  if (status === "accepted") {
    return (
      <div className="flex items-center gap-3 bg-success/5 border border-success/20 rounded-sm px-4 py-3 text-sm flex-wrap">
        <CheckCircle2 className="size-5 text-success shrink-0" />
        <div className="flex-1 min-w-64">
          <div className="font-semibold text-success">Devis accepté</div>
          <div className="text-muted-foreground text-xs mt-0.5">
            Enregistrez les acomptes recus, suivez l'avancement du travail, creez vos bons de
            livraison / pose ou facturez selon votre besoin.
          </div>
        </div>
        <div className="ms-auto flex gap-2 flex-wrap justify-end">
          {onOpenDeposit && (
            <Button onClick={onOpenDeposit} size="sm">
              Enregistrer un acompte
            </Button>
          )}
          {onFocusWork && (
            <Button onClick={onFocusWork} size="sm" variant="outline">
              Mettre a jour le travail
            </Button>
          )}
          {onOpenDelivery && (
            <Button onClick={onOpenDelivery} size="sm" variant="outline">
              Creer un bon de livraison / pose
            </Button>
          )}
          <Button onClick={onOpenConvert} size="sm" variant="outline">
            <FileCheck className="size-4 me-2" />
            Creer la facture
          </Button>
        </div>
      </div>
    );
  }

  if (status === "sent" || status === "follow_up") {
    return (
      <div className="flex items-center gap-3 bg-primary/5 border border-primary/20 rounded-sm px-4 py-3 text-sm flex-wrap">
        <Send className="size-5 text-primary shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="font-semibold text-primary">En attente de reponse</div>
          <div className="text-muted-foreground text-xs mt-0.5">
            Marquez le resultat des que le client repond.
          </div>
        </div>
        <div className="flex gap-2 flex-wrap">
          {hasPhone && (
            <Button size="sm" variant="outline" onClick={() => onWhatsApp()}>
              <MessageCircle className="size-4 me-1" />
              Rappeler
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            className="text-destructive hover:bg-destructive/10 border-destructive/30"
            onClick={() => onSetStatus("rejected")}
            disabled={updatingStatus}
          >
            <XCircle className="size-4 me-1" />
            Refuse
          </Button>
          <Button
            size="sm"
            className="bg-success hover:bg-success/90"
            onClick={() => onSetStatus("accepted")}
            disabled={updatingStatus}
          >
            <CheckCircle2 className="size-4 me-1" />
            Accepte
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3 bg-muted/50 border rounded-sm px-4 py-3 text-sm flex-wrap">
      <div className="size-5 rounded-full bg-muted-foreground/20 shrink-0" />
      <div className="flex-1 min-w-0">
        <div className="font-semibold">Brouillon</div>
        <div className="text-muted-foreground text-xs mt-0.5">
          Envoyez ce devis au client pour obtenir sa reponse.
        </div>
      </div>
      <div className="flex gap-2 flex-wrap">
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onWhatsApp(true)}
                  disabled={!hasPhone}
                  className={!hasPhone ? "opacity-50 cursor-not-allowed" : ""}
                >
                  <MessageCircle className="size-4 me-1" />
                  Envoyer via WhatsApp
                </Button>
              </span>
            </TooltipTrigger>
            {!hasPhone && (
              <TooltipContent>
                <p>Ajoutez un numéro WhatsApp ou téléphone au client d'abord</p>
              </TooltipContent>
            )}
          </Tooltip>
        </TooltipProvider>
        <Button
          size="sm"
          variant="outline"
          onClick={() => onSetStatus("sent")}
          disabled={updatingStatus}
        >
          <Send className="size-4 me-1" />
          Marquer comme envoye
        </Button>
      </div>
    </div>
  );
}
