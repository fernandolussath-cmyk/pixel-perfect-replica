import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const getMyAccountOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const userId = context.userId;

    const [profile, seller, passenger, driver, affiliate] = await Promise.all([
      supabaseAdmin.from("profiles").select("id,full_name,phone,municipality,address").eq("id", userId).maybeSingle(),
      supabaseAdmin.from("sellers").select("id,store_name,account_status,can_publish").eq("user_id", userId).maybeSingle(),
      (supabaseAdmin as any).from("mototaxi_passengers").select("id,bi_status").eq("user_id", userId).maybeSingle(),
      (supabaseAdmin as any).from("mototaxi_drivers").select("id,approval_status").eq("user_id", userId).maybeSingle(),
      (supabaseAdmin as any).from("affiliates").select("id,status,affiliate_type").eq("user_id", userId).maybeSingle(),
    ]);

    for (const result of [profile, seller, passenger, driver, affiliate]) {
      if (result.error) throw new Error(result.error.message);
    }

    let sellerHasProducts = false;
    if (seller.data?.id) {
      const products = await supabaseAdmin.from("products").select("id", { count: "exact", head: true }).eq("seller_id", seller.data.id);
      if (products.error) throw new Error(products.error.message);
      sellerHasProducts = (products.count ?? 0) > 0;
    }

    return {
      profile: profile.data,
      seller: seller.data ? { ...seller.data, configured: Boolean(seller.data.store_name?.trim()) || sellerHasProducts } : null,
      passenger: passenger.data,
      driver: driver.data,
      affiliate: affiliate.data,
    };
  });
