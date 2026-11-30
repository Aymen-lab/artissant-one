import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatTND, formatDate } from "@/shared/lib/format";
import { generateFollowupMessage } from "@/lib/ai.functions";
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  History,
  MessageCircle,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { createFollowUp } from "./follow-ups.api";
import type { FollowUpRow, Target } from "./follow-ups.types";

const STATUS_META: Record<string, { label: string; cls: string }> = {
  new: { label: "Nouveau", cls: "bg-muted text-muted-foreground" },
  waiting: { label: "En attente", cls: "bg-secondary text-secondary-foreground" },
  promise: { label: "Promesse", cls: "bg-warning/15 text-warning" },
  partial: { label: "Partiel", cls: "bg-accent/15 text-accent" },
  escalated: { label: "Escalade", cls: "bg-destructive/15 text-destructive" },
  closed: { label: "Cloture", cls: "bg-success/15 text-success" },
};

const PRIORITY_META: Record<string, { label: string; cls: string }> = {
  high: { label: "Haute", cls: "bg-destructive/15 text-destructive" },
  medium: { label: "Moyenne", cls: "bg-warning/15 text-warning" },
  low: { label: "Basse", cls: "bg-muted text-muted-foreground" },
};

type Props = {
  target: Target;
  history: FollowUpRow[];
  companyId: string;
  onClose: () => void;
  onSaved: () => void;
};

export function WhatsAppRelanceComposer({ target, history, onClose, onSaved, companyId }: Props) {
  const [tone, setTone] = useState<"friendly" | "firm" | "final">(
    target.priority === "high" ? "firm" : "friendly",
  );
  const [lang, setLang] = useState<"fr" | "ar_tn" | "ar" | "en">("fr");
  const [msg, setMsg] = useState(target.latest?.message ?? "");
  const [status, setStatus] = useState<string>(target.latest?.status ?? "new");
  const [promisedDate, setPromisedDate] = useState<string>(target.latest?.promised_date ?? "");
  const [nextDate, setNextDate] = useState<string>(target.latest?.next_action_date ?? "");
  const [note, setNote] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const gen = async () => {
    setBusy(true);
    try {
      const r = await generateFollowupMessage({
        data: {
          tone,
          companyId,
          language: lang,
          kind: target.kind,
          customerName: target.customer?.name ?? "Client",
          invoiceNumber: target.ref,
          amount: target.amount,
          dueDate: target.date,
          daysOverdue: target.kind === "invoice" ? target.daysOverdue : null,
          partialPaid: target.partialPaid ?? null,
          history: history
            .slice(0, 5)
            .map((h) => ({ date: h.created_at.slice(0, 10), status: h.status, note: h.note })),
        },
      });
      setMsg(r.message);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  const persist = async (extra: { status?: string; sent_at?: string } = {}) => {
    if (!target.customer?.id) {
      toast.error("Client manquant");
      return false;
    }

    try {
      await createFollowUp({
        company_id: companyId,
        customer_id: target.customer.id,
        invoice_id: target.kind === "invoice" ? target.id : null,
        quote_id: target.kind === "quote" ? target.id : null,
        status: extra.status || status,
        language: lang || undefined,
        tone: tone || undefined,
        message: msg || undefined,
        note: note || null,
        promised_date: promisedDate || null,
        next_action_date: nextDate || null,
        sent_at: extra.sent_at,
      });
      onSaved();
      return true;
    } catch (err: any) {
      toast.error(err?.message || "Impossible d'enregistrer la relance");
      return false;
    }
  };

  const sendAndLog = async () => {
    if (!msg.trim()) return toast.error("Aucun message a envoyer");
    const phone = (target.customer?.whatsapp || target.customer?.phone || "").replace(/\D/g, "");
    if (!phone) return toast.error("Numero WhatsApp manquant");

    const ok = await persist({
      sent_at: new Date().toISOString(),
      status: status === "new" ? "waiting" : status,
    });
    if (!ok) return;
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`, "_blank");
    toast.success("Relance WhatsApp enregistree");
    onClose();
  };

  const saveOnly = async () => {
    const ok = await persist();
    if (ok) {
      toast.success("Suivi enregistre");
      onClose();
    }
  };

  return (
    <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          {target.kind === "invoice" ? (
            <AlertTriangle className="size-4 text-destructive" />
          ) : (
            <FileText className="size-4 text-accent" />
          )}
          {target.customer?.name} - {target.ref}
        </DialogTitle>
      </DialogHeader>

      <div className="grid gap-2 rounded-md bg-muted/40 p-3 text-sm sm:grid-cols-3">
        <div>
          <div className="text-xs text-muted-foreground">Montant</div>
          <div className="font-semibold">{formatTND(target.amount)}</div>
        </div>
        <div>
          <div className="text-xs text-muted-foreground">
            {target.kind === "invoice" ? "Retard" : "Envoye"}
          </div>
          <div className="font-semibold">{target.daysOverdue} j</div>
        </div>
        <div>
          <div className="text-xs text-muted-foreground">Priorite</div>
          <Badge className={PRIORITY_META[target.priority].cls}>
            {PRIORITY_META[target.priority].label}
          </Badge>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <Label>Ton</Label>
          <select
            value={tone}
            onChange={(e) => setTone(e.target.value as any)}
            className="h-10 w-full rounded-md border bg-background px-3 text-sm"
          >
            <option value="friendly">Amical</option>
            <option value="firm">Ferme</option>
            <option value="final">Dernier rappel</option>
          </select>
        </div>
        <div>
          <Label>Langue</Label>
          <select
            value={lang}
            onChange={(e) => setLang(e.target.value as any)}
            className="h-10 w-full rounded-md border bg-background px-3 text-sm"
          >
            <option value="fr">Francais</option>
            <option value="ar_tn">Derja</option>
            <option value="ar">Arabe</option>
            <option value="en">English</option>
          </select>
        </div>
      </div>

      <Button variant="outline" onClick={gen} disabled={busy}>
        <Sparkles className="me-2 size-4" />
        {busy ? "Generation..." : "Generer le message IA"}
      </Button>
      <textarea
        className="min-h-32 w-full rounded-md border bg-background p-3 text-sm"
        value={msg}
        onChange={(e) => setMsg(e.target.value)}
        placeholder="Le message apparaitra ici. Verifiez avant d'envoyer."
      />

      <div className="grid gap-2 sm:grid-cols-3">
        <div>
          <Label>Statut</Label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="h-10 w-full rounded-md border bg-background px-3 text-sm"
          >
            {Object.entries(STATUS_META).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label>Promesse de paiement</Label>
          <Input
            type="date"
            value={promisedDate}
            onChange={(e) => setPromisedDate(e.target.value)}
          />
        </div>
        <div>
          <Label>Prochaine relance</Label>
          <Input type="date" value={nextDate} onChange={(e) => setNextDate(e.target.value)} />
        </div>
      </div>
      <div>
        <Label>Note interne</Label>
        <Input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Ex: client demande facture en PDF"
        />
      </div>

      {!!history.length && (
        <div className="rounded-md border">
          <div className="flex items-center gap-1.5 border-b px-3 py-2 text-xs font-medium text-muted-foreground">
            <History className="size-3.5" />
            Historique ({history.length})
          </div>
          <div className="max-h-48 divide-y overflow-y-auto">
            {history.map((h) => (
              <div key={h.id} className="space-y-1 p-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-muted-foreground">{formatDate(h.created_at)}</span>
                  <Badge className={STATUS_META[h.status]?.cls}>
                    {STATUS_META[h.status]?.label}
                  </Badge>
                  {h.sent_at && (
                    <span className="inline-flex items-center gap-1 text-success">
                      <CheckCircle2 className="size-3" />
                      Envoye
                    </span>
                  )}
                  {h.promised_date && <span>Promesse: {formatDate(h.promised_date)}</span>}
                </div>
                {h.message && (
                  <div className="line-clamp-3 whitespace-pre-wrap text-foreground/80">
                    {h.message}
                  </div>
                )}
                {h.note && <div className="italic text-muted-foreground">{h.note}</div>}
              </div>
            ))}
          </div>
        </div>
      )}

      <DialogFooter className="flex-wrap gap-2">
        <Button variant="outline" onClick={saveOnly}>
          Enregistrer le suivi
        </Button>
        <Button onClick={sendAndLog} disabled={!msg}>
          <MessageCircle className="me-2 size-4" />
          Envoyer via WhatsApp
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
