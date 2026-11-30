import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { BRAND } from "@/shared/lib/copy";

export function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (mode: "in" | "up") => {
    setBusy(true);
    try {
      if (mode === "in") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        window.location.href = "/dashboard";
      } else {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: `${window.location.origin}/dashboard` },
        });
        if (error) throw error;
        // When email confirmation is enabled, no session is returned yet.
        // Avoid redirecting to /dashboard (which would bounce to /login).
        if (data.session) {
          toast.success("Compte créé.");
          window.location.href = "/dashboard";
        } else {
          toast.success("Compte créé. Vérifiez votre e-mail pour le confirmer.");
        }
      }
    } catch (e: any) {
      toast.error(e.message ?? "La connexion a échoué. Réessayez.");
    } finally {
      setBusy(false);
    }
  };

  const google = async () => {
    setBusy(true);
    const redirectTo =
      typeof window !== "undefined" ? `${window.location.origin}/dashboard` : undefined;

    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo },
    });

    if (error) {
      toast.error(error.message);
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      <div className="hidden flex-1 flex-col justify-between bg-graphite p-12 text-rail-text lg:flex">
        <div className="font-display text-[17px] font-semibold uppercase leading-5 tracking-[0.02em] text-paper">
          {BRAND}
        </div>
        <div>
          <p className="max-w-lg font-display text-[34px] font-semibold leading-[40px] text-paper">
            Devis, acomptes, factures et encaissements de l'atelier, mesurés au millimètre.
          </p>
          <p className="mt-4 max-w-md">
            Pour les ateliers de menuiserie aluminium et PVC : ce qui a été convenu, encaissé et
            reste dû, à tout moment.
          </p>
        </div>
        <p className="text-sm">© {BRAND}</p>
      </div>
      <main className="bg-construction grid flex-1 place-items-center p-4 sm:p-6">
        <div className="w-full max-w-md rounded-sm border-[1.5px] border-ink bg-paper p-5 sm:p-6">
          <div className="mb-4 font-display text-[17px] font-semibold uppercase tracking-[0.02em] lg:hidden">
            {BRAND}
          </div>
          <h1 className="text-[26px] leading-[30px]">Connexion</h1>
          <p className="mt-1 text-muted-foreground">Accédez à vos devis et factures.</p>
          <Tabs defaultValue="in" className="mt-4">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="in">Se connecter</TabsTrigger>
              <TabsTrigger value="up">Créer un compte</TabsTrigger>
            </TabsList>
            {(["in", "up"] as const).map((m) => (
              <TabsContent key={m} value={m} className="mt-4">
                <form
                  className="grid gap-3"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void submit(m);
                  }}
                >
                  <div className="grid gap-1.5">
                    <Label htmlFor={`login-${m}-email`}>E-mail</Label>
                    <Input
                      id={`login-${m}-email`}
                      type="email"
                      required
                      autoComplete="email"
                      inputMode="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor={`login-${m}-password`}>Mot de passe</Label>
                    <Input
                      id={`login-${m}-password`}
                      type="password"
                      required
                      autoComplete={m === "in" ? "current-password" : "new-password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </div>
                  <Button type="submit" className="w-full" disabled={busy}>
                    {m === "in" ? "Se connecter" : "Créer mon compte"}
                  </Button>
                </form>
              </TabsContent>
            ))}
          </Tabs>
          <div className="my-4 flex items-center gap-3" aria-hidden="true">
            <div className="h-px flex-1 bg-line" />
            <span className="text-xs text-muted-foreground">ou</span>
            <div className="h-px flex-1 bg-line" />
          </div>
          <Button variant="outline" className="w-full" disabled={busy} onClick={google}>
            Continuer avec Google
          </Button>
        </div>
      </main>
    </div>
  );
}
