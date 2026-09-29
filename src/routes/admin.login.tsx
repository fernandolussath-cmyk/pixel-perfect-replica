import { createFileRoute, redirect } from "@tanstack/react-router";

// Compatibilidade com links antigos que apontavam para /admin/login.
export const Route = createFileRoute("/admin/login")({
  beforeLoad: () => {
    throw redirect({ to: "/admin-login" });
  },
});
