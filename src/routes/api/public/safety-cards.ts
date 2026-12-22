import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { fromSite } from "@/lib/api-bridge.server";
import { apiGet, apiHandlers } from "@/lib/api-route";
import { getMySafetyCards } from "@/lib/safety-card.functions";

const SITE = "https://bazardobie.shop";

export const Route = createFileRoute("/api/public/safety-cards")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMySafetyCards",
        summary: "The signed-in user's Bazar Seguro cards, each with the link its QR code carries.",
        output: z.object({
          cards: z.array(
            z.object({
              publicCode: z.string(),
              status: z.string(),
              name: z.string(),
              category: z.string(),
              municipality: z.string(),
              issuedAt: z.string().nullable(),
              expiresAt: z.string().nullable(),
              vehicleText: z.string(),
              verifyUrl: z.string(),
            }),
          ),
        }),
        handler: async () => {
          const cards = await fromSite(() => getMySafetyCards());
          const base = (process.env["LOVABLE_SITE_URL"] || SITE).replace(/\/+$/, "");
          return {
            cards: cards.map((card) => ({
              publicCode: card.public_code ?? "",
              status: card.status,
              name: card.name ?? "",
              category: card.category ?? "",
              municipality: card.municipality ?? "",
              issuedAt: card.issued_at ?? null,
              expiresAt: card.expires_at ?? null,
              vehicleText: [card.vehicle_make, card.vehicle_model, card.vehicle_color, card.vehicle_plate].filter(Boolean).join(" · "),
              verifyUrl: `${base}/bazar-seguro/verificar/${card.token}`,
            })),
          };
        },
      }),
    ),
  },
});
