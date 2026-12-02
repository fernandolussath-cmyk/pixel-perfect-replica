import { createServerFn } from "@tanstack/react-start";
import { getRequest, setResponseHeader, useSession } from "@tanstack/react-start/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { authorizeSellerRecovery, finishSellerRecovery, normalizeRecoveryPhone, RECOVERY_WINDOW_SECONDS, validRecoveryPassword, type RecoveryGrant, type RecoveryPort } from "./seller-recovery";

function recoverySession(secret: string | undefined) {
  if (!secret) throw new Error("A recuperação está temporariamente indisponível.");
  setResponseHeader("Cache-Control", "no-store");
  return useSession<{ grant?: RecoveryGrant }>({
    name: "bazar-seller-recovery", password: secret, maxAge: RECOVERY_WINDOW_SECONDS, sessionHeader: false,
    cookie: { httpOnly: true, secure: new URL(getRequest().url).protocol === "https:", sameSite: "strict", path: "/" },
  });
}

function recoveryClient(url: string | undefined, key: string | undefined) {
  if (!url || !key) throw new Error("A recuperação está temporariamente indisponível.");
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => {
      const headers = new Headers(init?.headers);
      if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
      headers.set("apikey", key);
      return fetch(input, { ...init, headers });
    } },
  });
}

function recoveryPort(client: SupabaseClient<Database>): RecoveryPort {
  return {
    async verifyOtp(input) {
      const { data, error } = await client.auth.verifyOtp(input);
      return !error && data.session ? { accessToken: data.session.access_token, refreshToken: data.session.refresh_token } : null;
    },
    async authenticate(tokens) {
      const { error } = await client.auth.setSession({ access_token: tokens.accessToken, refresh_token: tokens.refreshToken });
      if (error) return null;
      const { data, error: userError } = await client.auth.getUser();
      return userError || !data.user ? null : { userId: data.user.id, updatedAt: data.user.updated_at ?? "" };
    },
    async ownPhones(userId) {
      const [profile, seller] = await Promise.all([
        client.from("profiles").select("phone").eq("id", userId).maybeSingle(),
        client.from("sellers").select("phone").eq("user_id", userId).maybeSingle(),
      ]);
      if (profile.error || seller.error) throw new Error("Recovery denied");
      return { profilePhone: profile.data?.phone ?? null, sellerPhone: seller.data?.phone ?? null, sellerExists: !!seller.data };
    },
    async updatePassword(input) {
      const { error } = await client.auth.updateUser(input);
      return !error;
    },
    async signOut() {
      // Revoke recovery refresh tokens; never persist this client into the ordinary app session.
      await client.auth.signOut({ scope: "global" });
    },
  };
}

export const verifySellerRecovery = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({
    email: z.string().trim().email().max(254), code: z.string().regex(/^\d{6}$/),
    phone: z.string().max(40).refine((value) => !!normalizeRecoveryPhone(value)),
  }).parse(input))
  .handler(async ({ data }) => {
    const session = await recoverySession(process.env['SELLER_RECOVERY_SESSION_SECRET']);
    await session.clear();
    const port = recoveryPort(recoveryClient(process.env['SUPABASE_URL'], process.env['SUPABASE_PUBLISHABLE_KEY']));
    try {
      const grant = await authorizeSellerRecovery(port, data.email, data.code, data.phone);
      if (!grant) return { ok: false };
      await session.update({ grant });
      return { ok: true };
    } catch {
      await port.signOut();
      await session.clear();
      return { ok: false };
    }
  });

export const changeRecoveredSellerPassword = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ password: z.string().min(8).max(128), confirmation: z.string().max(128) })
    .refine((value) => validRecoveryPassword(value.password, value.confirmation)).parse(input))
  .handler(async ({ data }) => {
    const session = await recoverySession(process.env['SELLER_RECOVERY_SESSION_SECRET']);
    const grant = session.data.grant;
    if (!grant) return { ok: false };
    const port = recoveryPort(recoveryClient(process.env['SUPABASE_URL'], process.env['SUPABASE_PUBLISHABLE_KEY']));
    try {
      return { ok: await finishSellerRecovery(port, grant, data.password, data.confirmation) };
    } catch {
      return { ok: false };
    } finally {
      await session.clear();
    }
  });

export const cancelSellerRecovery = createServerFn({ method: "POST" }).handler(async () => {
  const session = await recoverySession(process.env['SELLER_RECOVERY_SESSION_SECRET']);
  const grant = session.data.grant;
  try {
    if (grant) {
      const port = recoveryPort(recoveryClient(process.env['SUPABASE_URL'], process.env['SUPABASE_PUBLISHABLE_KEY']));
      await port.authenticate(grant);
      await port.signOut();
    }
  } finally {
    await session.clear();
  }
  return { ok: true };
});