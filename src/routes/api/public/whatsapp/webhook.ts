import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const MAX_WEBHOOK_BYTES = 4 * 1024 * 1024;

async function readLimitedBody(request: Request) {
  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (declaredLength > MAX_WEBHOOK_BYTES) throw new Error("PAYLOAD_TOO_LARGE");
  const reader = request.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_WEBHOOK_BYTES) {
      await reader.cancel();
      throw new Error("PAYLOAD_TOO_LARGE");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

async function hmacSha256Hex(secret: string, body: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function constantTimeHexEqual(expected: string, supplied: string) {
  if (!/^[a-f0-9]{64}$/i.test(supplied) || expected.length !== supplied.length) return false;
  let mismatch = 0;
  for (let index = 0; index < expected.length; index++) {
    mismatch |= expected.charCodeAt(index) ^ supplied.toLowerCase().charCodeAt(index);
  }
  return mismatch === 0;
}

export const Route = createFileRoute("/api/public/whatsapp/webhook")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const mode = url.searchParams.get("hub.mode");
        const token = url.searchParams.get("hub.verify_token");
        const challenge = url.searchParams.get("hub.challenge");
        const verifyToken = process.env["WHATSAPP_WEBHOOK_VERIFY_TOKEN"];
        if (!verifyToken) return new Response("Unavailable", { status: 503 });
        if (mode === "subscribe" && token === verifyToken && challenge) {
          return new Response(challenge, { status: 200, headers: { "content-type": "text/plain; charset=utf-8" } });
        }
        return new Response("Forbidden", { status: 403 });
      },
      POST: async ({ request }) => {
        const appSecret = process.env["WHATSAPP_APP_SECRET"];
        if (!appSecret) return new Response("Unavailable", { status: 503 });

        let rawBody: string;
        try {
          rawBody = await readLimitedBody(request);
        } catch (error) {
          return new Response(error instanceof Error && error.message === "PAYLOAD_TOO_LARGE" ? "Payload too large" : "Invalid body", {
            status: error instanceof Error && error.message === "PAYLOAD_TOO_LARGE" ? 413 : 400,
          });
        }

        const signatureHeader = request.headers.get("x-hub-signature-256") || "";
        const suppliedSignature = signatureHeader.startsWith("sha256=") ? signatureHeader.slice(7) : "";
        const expectedSignature = await hmacSha256Hex(appSecret, rawBody);
        if (!constantTimeHexEqual(expectedSignature, suppliedSignature)) {
          return new Response("Invalid signature", { status: 401 });
        }

        let payload: Record<string, unknown>;
        try {
          const parsed = JSON.parse(rawBody);
          payload = z.object({ entry: z.array(z.record(z.unknown())).min(1) }).passthrough().parse(parsed);
        } catch {
          return new Response("Invalid webhook payload", { status: 400 });
        }

        try {
          const bodyHash = await sha256Hex(rawBody);
          const entries = payload.entry as Array<Record<string, unknown>>;
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          let shouldResumeConfirmations = false;

          for (let entryIndex = 0; entryIndex < entries.length; entryIndex++) {
            const entry = entries[entryIndex];
            const changes = Array.isArray(entry.changes) ? entry.changes as Array<Record<string, unknown>> : [];
            for (let changeIndex = 0; changeIndex < changes.length; changeIndex++) {
              const change = changes[changeIndex];
              const value = change.value && typeof change.value === "object" ? change.value as Record<string, unknown> : {};
              const hasStatuses = Array.isArray(value.statuses) && value.statuses.length > 0;
              const field = typeof change.field === "string" ? change.field : "";
              const event = hasStatuses
                ? "whatsapp.status"
                : field === "message_template_status_update"
                  ? "whatsapp.template_status"
                  : "whatsapp.event";
              if (event === "whatsapp.template_status") shouldResumeConfirmations = true;

              const deliveryId = `${bodyHash}-${entryIndex}-${changeIndex}`;
              const eventPayload = {
                object: payload.object,
                entry: [{ ...entry, changes: [change] }],
              };
              const inserted = await supabaseAdmin.from("whatsapp_webhook_events").upsert({
                delivery_id: deliveryId,
                event,
                payload: eventPayload as any,
              }, { onConflict: "delivery_id", ignoreDuplicates: true });
              if (inserted.error) throw new Error(inserted.error.message);

              const row = await supabaseAdmin.from("whatsapp_webhook_events")
                .select("id,processed_at")
                .eq("delivery_id", deliveryId)
                .single();
              if (row.error) throw new Error(row.error.message);
              if (!row.data.processed_at) {
                const processed = await supabaseAdmin.rpc("process_whatsapp_webhook_event", { _id: row.data.id });
                if (processed.error) throw new Error(processed.error.message);
              }
            }
          }

          const { recoverWhatsAppCallbacks, sendPendingBuyerConfirmations } = await import("@/lib/whatsapp-buyer.server");
          await recoverWhatsAppCallbacks();
          if (shouldResumeConfirmations) {
            try { await sendPendingBuyerConfirmations(1); } catch { /* pending confirmations remain durable for retry */ }
          }
          return new Response("ok", { status: 200 });
        } catch (error) {
          console.error("WhatsApp callback storage/processing failed:", error instanceof Error ? error.message : "unknown");
          return new Response("Processing failed", { status: 503 });
        }
      },
    },
  },
});
