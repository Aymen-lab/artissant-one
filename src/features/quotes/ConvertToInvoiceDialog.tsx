import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { formatTND } from "@/shared/lib/format";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { CalendarIcon } from "lucide-react";

type ConvertToInvoiceDialogProps = {
  open: boolean;
  dueDate: Date;
  total: number;
  customerName?: string | null;
  converting: boolean;
  onOpenChange: (open: boolean) => void;
  onDueDateChange: (date: Date) => void;
  onConvert: () => void;
};

export function ConvertToInvoiceDialog({
  open,
  dueDate,
  total,
  customerName,
  converting,
  onOpenChange,
  onDueDateChange,
  onConvert,
}: ConvertToInvoiceDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Préparer la facture finale</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <p className="text-sm text-muted-foreground">
            Une facture de <span className="font-semibold text-foreground">{formatTND(total)}</span>{" "}
            sera créée au nom de{" "}
            <span className="font-semibold text-foreground">{customerName}</span>.
          </p>
          <div>
            <Label htmlFor="invoice-due-date">Date d'échéance</Label>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  id="invoice-due-date"
                  variant="outline"
                  className={cn(
                    "w-full justify-start text-start font-normal mt-1",
                    !dueDate && "text-muted-foreground",
                  )}
                >
                  <CalendarIcon className="me-2 size-4" />
                  {dueDate ? format(dueDate, "dd/MM/yyyy", { locale: fr }) : "Sélectionner"}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                  mode="single"
                  selected={dueDate}
                  onSelect={(d) => d && onDueDateChange(d)}
                  initialFocus
                  className={cn("p-3 pointer-events-auto")}
                />
              </PopoverContent>
            </Popover>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button onClick={onConvert} disabled={converting}>
            {converting ? "Préparation…" : "Préparer le brouillon"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
