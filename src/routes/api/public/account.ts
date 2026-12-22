import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiDelete, apiGet, apiHandlers } from "@/lib/api-route";

const SITE = "https://bazardobie.shop";

export const Route = createFileRoute("/api/public/account")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getSiteLinks",
        summary: "Website pages the app opens for areas that are not in the app yet.",
        public: true,
        output: z.object({
          mototaxi: z.string(),
          sell: z.string(),
          safety: z.string(),
          tracking: z.string(),
        }),
        handler: async () => {
          const base = (process.env["LOVABLE_SITE_URL"] || SITE).replace(/\/+$/, "");
          return {
            mototaxi: `${base}/mototaxi`,
            sell: `${base}/painel`,
            safety: `${base}/bazar-seguro`,
            tracking: `${base}/acompanhar-encomenda`,
          };
        },
      }),
      apiDelete({
        name: "deleteMyAccount",
        summary: "Delete the signed-in account, or record the request when the account still runs a shop or driver profile.",
        output: z.object({ outcome: z.enum(["deleted", "requested"]) }),
        handler: async ({ userId }) => {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const [seller, driver, roles] = await Promise.all([
            supabaseAdmin.from("sellers").select("id").eq("user_id", userId).limit(1),
            supabaseAdmin.from("mototaxi_drivers").select("id").eq("user_id", userId).limit(1),
            supabaseAdmin.from("user_roles").select("role").eq("user_id", userId).eq("role", "admin").limit(1),
          ]);
          const hasBusinessRecords = Boolean(seller.data?.length || driver.data?.length || roles.data?.length);

          const requestRemoval = async () => {
            // Shops and drivers keep sales and commission records, so the administration closes those accounts.
            const { error } = await supabaseAdmin.from("notifications").insert({
              type: "account_deletion_request",
              message: "Pedido de eliminação de conta feito no aplicativo.",
              metadata: { user_id: userId, requested_at: new Date().toISOString() },
            });
            if (error) throw error;
            return { outcome: "requested" as const };
          };

          if (hasBusinessRecords) return requestRemoval();

          // Orders stay with the seller's records, without the link to the deleted account.
          await supabaseAdmin.from("product_reservations").update({ buyer_user_id: null }).eq("buyer_user_id", userId);
          const { error } = await supabaseAdmin.auth.admin.deleteUser(userId);
          if (error) {
            console.error("Account deletion failed:", error.message);
            return requestRemoval();
          }
          return { outcome: "deleted" as const };
        },
      }),
    ),
  },
});
