import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const { data, error } = await supabase.auth.getUser();
    if (location.pathname === "/bazar-seguro") return { user: data.user ?? null };
    if (error || !data.user) {
      if (location.pathname === "/admin") throw redirect({ to: "/admin-login" });
      if (location.pathname === "/mototaxi-motorista" && typeof window !== "undefined") {
        try {
          window.sessionStorage.setItem("bazar-do-bie:mototaxi-return-path", "/mototaxi-motorista");
        } catch {
          // O acesso à autenticação continua disponível mesmo sem sessionStorage.
        }
      }
      throw redirect({ to: "/auth" });
    }
    return { user: data.user };
  },
  component: () => <Outlet />,
});
