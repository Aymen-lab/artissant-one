import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight } from "lucide-react";
import { toast } from "sonner";
import { StateChip } from "@/components/ui/state-chip";
import { BDrawer } from "@/shared/components/BDrawer";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Kebab } from "@/shared/bplus";
import { CUSTOMER_STATE } from "@/shared/lib/state-tokens";
import { throwRpcError } from "@/shared/lib/rpc-errors";
import { SETTINGS_COPY as C } from "./settings.copy";

type TeamRole = "admin" | "sales";
type Member = {
  user_id: string;
  role: "owner" | TeamRole;
  email: string;
  full_name: string | null;
};
type Invitation = { id: string; email: string; role: TeamRole; created_at: string };

async function fetchMembers() {
  const { data, error } = await supabase.rpc("get_company_members");
  if (error) throwRpcError(error);
  return data as unknown as { members: Member[]; invitations: Invitation[] };
}

const roleChip = (role: Member["role"]) => ({ ...CUSTOMER_STATE.active, label: C.roles[role] });

/**
 * Prototype Paramètres "Équipe" card (owner only, T028): members, pending invitations, invite by
 * e-mail; removing a member asks for confirmation in a drawer (prototype ACT["remove-member"]).
 */
export function MembersCard() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ["company-members"],
    queryFn: fetchMembers,
  });
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<TeamRole>("sales");
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<Member | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);

  const run = async (call: () => PromiseLike<{ error: unknown }>, success: string) => {
    setBusy(true);
    try {
      const { error: rpcError } = await call();
      if (rpcError) throwRpcError(rpcError as Parameters<typeof throwRpcError>[0]);
      toast(success);
      void qc.invalidateQueries({ queryKey: ["company-members"] });
      return true;
    } catch (e: unknown) {
      toast.error(e instanceof Error && e.message ? e.message : C.failed);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const invite = async () => {
    const value = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(value)) {
      toast(C.inviteInvalid);
      emailRef.current?.focus();
      return;
    }
    const ok = await run(
      () => supabase.rpc("invite_member", { p_email: value, p_role: role }),
      C.invited,
    );
    if (ok) setEmail("");
  };

  const nameOf = (m: Member) => m.full_name || m.email.split("@")[0];

  return (
    <div className="mcard card-pad">
      <div className="card-h">
        <h2>{C.team}</h2>
      </div>
      <table className="tbl">
        <tbody>
          {isLoading ? (
            <tr>
              <td colSpan={3} className="empty">
                {C.loading}
              </td>
            </tr>
          ) : error ? (
            <tr>
              <td colSpan={3} className="empty" style={{ color: "var(--late)" }}>
                {C.teamError}
              </td>
            </tr>
          ) : (
            <>
              {data?.members.map((m) => {
                const name = nameOf(m);
                const editable = m.role !== "owner" && m.user_id !== user?.id;
                const other: TeamRole = m.role === "admin" ? "sales" : "admin";
                return (
                  <tr key={m.user_id}>
                    <td>
                      <div className="cust">
                        <span className="av">{name[0]?.toUpperCase()}</span>
                        <div>
                          {name}
                          <small style={{ overflowWrap: "anywhere" }}>{m.email}</small>
                          <span className="m-only m-sub">{C.roles[m.role]}</span>
                        </div>
                      </div>
                    </td>
                    <td className="m-hide">
                      <StateChip state={roleChip(m.role)} />
                    </td>
                    <td className="r">
                      {editable && (
                        <>
                          <button
                            type="button"
                            className="btn btn-ghost btn-danger"
                            disabled={busy}
                            onClick={() => setRemoving(m)}
                          >
                            {C.remove}
                          </button>
                          <Kebab
                            items={[
                              {
                                label: C.setRole(C.roles[other]),
                                icon: ArrowLeftRight,
                                onSelect: () =>
                                  void run(
                                    () =>
                                      supabase.rpc("set_member_role", {
                                        p_user_id: m.user_id,
                                        p_role: other,
                                      }),
                                    C.roleChanged,
                                  ),
                              },
                            ]}
                          />
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
              {data?.invitations.map((i) => (
                <tr key={i.id}>
                  <td>
                    <div className="cust">
                      <span className="av">{i.email[0]?.toUpperCase()}</span>
                      <div>
                        <span style={{ overflowWrap: "anywhere" }}>{i.email}</span>
                        <small>{C.invitation}</small>
                        <span className="m-only m-sub">{C.roles[i.role]}</span>
                      </div>
                    </div>
                  </td>
                  <td className="m-hide">
                    <StateChip state={roleChip(i.role)} />
                  </td>
                  <td className="r">
                    <button
                      type="button"
                      className="btn btn-ghost btn-danger"
                      disabled={busy}
                      onClick={() =>
                        void run(
                          () => supabase.rpc("revoke_invitation", { p_invitation_id: i.id }),
                          C.revoked,
                        )
                      }
                    >
                      {C.revoke}
                    </button>
                  </td>
                </tr>
              ))}
            </>
          )}
        </tbody>
      </table>
      <form
        className="row-3 invite"
        style={{ marginTop: 14, alignItems: "end" }}
        onSubmit={(e) => {
          e.preventDefault();
          void invite();
        }}
      >
        <div className="field">
          <label htmlFor="ie">{C.inviteEmail}</label>
          <input
            ref={emailRef}
            className="inp"
            id="ie"
            type="email"
            autoComplete="off"
            placeholder={C.invitePlaceholder}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="ir">{C.inviteRole}</label>
          <select
            className="inp"
            id="ir"
            value={role}
            onChange={(e) => setRole(e.target.value as TeamRole)}
          >
            <option value="sales">{C.roles.sales}</option>
            <option value="admin">{C.roles.admin}</option>
          </select>
        </div>
        <button type="submit" className="btn" style={{ height: 38 }} disabled={busy}>
          {C.invite}
        </button>
      </form>
      <p className="hint" style={{ margin: "8px 0 0" }}>
        {C.inviteHint}
      </p>

      <BDrawer
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={C.removeTitle(removing ? nameOf(removing) : "")}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setRemoving(null)}>
              {C.keep}
            </button>
            <button
              type="button"
              className="btn btn-danger"
              disabled={busy}
              onClick={async () => {
                const m = removing;
                if (!m) return;
                const ok = await run(
                  () => supabase.rpc("remove_member", { p_user_id: m.user_id }),
                  C.removed(nameOf(m)),
                );
                if (ok) setRemoving(null);
              }}
            >
              {C.removeConfirm}
            </button>
          </>
        }
      >
        {removing && (
          <p style={{ margin: 0 }}>
            {C.removeBody(nameOf(removing), removing.email, C.roles[removing.role])}
          </p>
        )}
      </BDrawer>
    </div>
  );
}
