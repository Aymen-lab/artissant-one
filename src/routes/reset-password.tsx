import { createFileRoute } from "@tanstack/react-router";
import { ResetPasswordPage } from "@/features/auth/ResetPasswordPage";
import { AUTH_COPY } from "@/features/auth/auth.copy";
import { pageTitle } from "@/shared/lib/copy";

export const Route = createFileRoute("/reset-password")({
  head: () => ({ meta: [{ title: pageTitle(AUTH_COPY.reset.pageTitle) }] }),
  component: ResetPasswordPage,
});
