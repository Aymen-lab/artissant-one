import { Link } from "@tanstack/react-router";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { LucideIcon } from "lucide-react";

export type KpiTileProps = {
  label: string;
  value: string | number;
  hint: string;
  icon: LucideIcon;
  to: "/quotes" | "/invoices";
  urgent?: boolean;
};

export function KpiTile({ label, value, hint, icon: Icon, to, urgent }: KpiTileProps) {
  return (
    <Link to={to} className="block group">
      <Card
        className={`border-border/60 transition-shadow cursor-pointer ${urgent ? "border-destructive/40" : ""}`}
      >
        <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
          <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
          <div
            className={`size-9 rounded-md grid place-items-center ${urgent ? "bg-destructive/10 text-destructive" : "bg-secondary text-primary"}`}
          >
            <Icon className="size-4" />
          </div>
        </CardHeader>
        <CardContent>
          <div
            className={`text-2xl font-display font-semibold ${urgent ? "text-destructive" : ""}`}
          >
            {value}
          </div>
          <p className="text-xs text-muted-foreground mt-1">{hint}</p>
        </CardContent>
      </Card>
    </Link>
  );
}
