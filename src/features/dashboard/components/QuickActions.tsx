import { useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Plus, UserPlus, Users } from "lucide-react";

export function QuickActions() {
  const nav = useNavigate();
  return (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="outline" onClick={() => nav({ to: "/customers" })}>
        <UserPlus className="size-4 me-2" />
        Nouveau client
      </Button>
      <Button size="sm" onClick={() => nav({ to: "/quotes/new" })}>
        <Plus className="size-4 me-2" />
        Nouveau devis
      </Button>
      <Button size="sm" variant="outline" onClick={() => nav({ to: "/follow-ups" })}>
        <Users className="size-4 me-2" />
        Voir les relances
      </Button>
    </div>
  );
}
