import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Segmented } from "@/components/ui/segmented";
import { ConfirmDialog } from "@/shared/components/ConfirmDialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { throwRpcError } from "@/shared/lib/rpc-errors";

type TeamRole = "admin" | "sales";
type Member = {
  user_id: string;
  role: "owner" | TeamRole;
  email: string;
  full_name: string | null;
};
type Invitation = { id: string; email: string; role: TeamRole; created_at: string };

const ROLE_LABEL = { owner: "Propriétaire", admin: "Administrateur", sales: "Commercial" } as const;
const ROLE_HELP: Record<TeamRole, string> = {
  admin: "Tout sauf la gestion de l'équipe.",
  sales: "Clients et devis. Pas de paiements, factures ni paramètres.",
};

async function fetchMembers() {
  const { data, error } = await supabase.rpc("get_company_members");
  if (error) throwRpcError(error);
  return data as unknown as { members: Member[]; invitations: Invitation[] };
}

/** Owner-only team management (T028): invite by e-mail, change role, remove, revoke. */
export function MembersCard() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["company-members"], queryFn: fetchMembers });
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<TeamRole>("sales");
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<Member | null>(null);

  const run = async (call: () => PromiseLike<{ error: any }>, success: string) => {
    setBusy(true);
    try {
      const { error } = await call();
      if (error) throwRpcError(error);
      toast.success(success);
      qc.invalidateQueries({ queryKey: ["company-members"] });
      return true;
    } catch (e: any) {
      toast.error(e?.message ?? "L'opération a échoué");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const invite = async () => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return toast.error("Adresse e-mail invalide");
    const ok = await run(
      () => supabase.rpc("invite_member", { p_email: email.trim().toLowerCase(), p_role: role }),
      "Invitation enregistrée",
    );
    if (ok) setEmail("");
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Équipe</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-5">
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Chargement…</p>
        ) : (
          <ul className="divide-y divide-line rounded-sm border border-line">
            {data?.members.map((m) => (
              <li key={m.user_id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                <div className="min-w-0">
                  <div className="truncate font-medium">{m.full_name || m.email}</div>
                  {m.full_name && (
                    <div className="truncate text-sm text-muted-foreground">{m.email}</div>
                  )}
                </div>
                {m.role === "owner" || m.user_id === user?.id ? (
                  <span className="text-sm text-muted-foreground">{ROLE_LABEL[m.role]}</span>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <Segmented
                      label={`Rôle de ${m.email}`}
                      value={m.role}
                      options={[
                        { value: "admin", label: "Admin" },
                        { value: "sales", label: "Commercial" },
                      ]}
                      onChange={(next) =>
                        next !== m.role &&
                        run(
                          () =>
                            supabase.rpc("set_member_role", { p_user_id: m.user_id, p_role: next }),
                          "Rôle modifié",
                        )
                      }
                    />
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => setRemoving(m)}
                    >
                      Retirer
                    </Button>
                  </div>
                )}
              </li>
            ))}
            {data?.invitations.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                <div className="min-w-0">
                  <div className="truncate font-medium">{i.email}</div>
                  <div className="text-sm text-muted-foreground">
                    Invité · {ROLE_LABEL[i.role]} · en attente de création du compte
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() =>
                    run(
                      () => supabase.rpc("revoke_invitation", { p_invitation_id: i.id }),
                      "Invitation retirée",
                    )
                  }
                >
                  Retirer l'invitation
                </Button>
              </li>
            ))}
          </ul>
        )}

        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void invite();
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="invite-email">Inviter par e-mail</Label>
            <Input
              id="invite-email"
              type="email"
              autoComplete="off"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="prenom@exemple.tn"
            />
          </div>
          <div className="grid gap-1.5">
            <Segmented
              label="Rôle de l'invité"
              value={role}
              onChange={setRole}
              options={[
                { value: "sales", label: "Commercial" },
                { value: "admin", label: "Administrateur" },
              ]}
            />
            <p className="text-[13px] text-muted-foreground">{ROLE_HELP[role]}</p>
          </div>
          <p className="text-[13px] text-muted-foreground">
            La personne crée ensuite son compte avec cette adresse : elle rejoint l'entreprise à sa
            première connexion.
          </p>
          <div>
            <Button type="submit" disabled={busy || !email.trim()}>
              Inviter
            </Button>
          </div>
        </form>
      </CardContent>
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={`Retirer ${removing?.email ?? ""} ?`}
        description="Son accès est coupé immédiatement. Les documents qu'il a créés restent dans l'historique."
        confirmLabel="Retirer"
        destructive
        onConfirm={() => {
          const m = removing;
          setRemoving(null);
          if (m)
            run(() => supabase.rpc("remove_member", { p_user_id: m.user_id }), "Membre retiré");
        }}
      />
    </Card>
  );
}
