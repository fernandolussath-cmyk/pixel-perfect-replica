import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiHandlers, apiPost } from "@/lib/api-route";

const MAX_BYTES = 5 * 1024 * 1024;
const EXTENSION = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;
// Where each photo of the driver registration is kept, as on the website: the face and vehicle are public, the documents private.
const TARGET = {
  profile: { bucket: "mototaxi-public-photos", prefix: "motorista" },
  vehicle: { bucket: "mototaxi-public-photos", prefix: "veiculo" },
  license: { bucket: "taxi-private-documents", prefix: "license" },
  bi_front: { bucket: "taxi-private-documents", prefix: "bi_front" },
  bi_back: { bucket: "taxi-private-documents", prefix: "bi_back" },
} as const;

export const Route = createFileRoute("/api/public/driver-photo")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "uploadDriverPhoto",
        summary: "Store one photo of the driver registration in the caller's own folder and return its path for saveDriverProfile.",
        input: z.object({
          kind: z.enum(["profile", "vehicle", "license", "bi_front", "bi_back"]),
          contentType: z.enum(["image/jpeg", "image/png", "image/webp"]),
          base64: z.string().min(100).max(7_200_000),
        }),
        output: z.object({ path: z.string() }),
        handler: async ({ input, supabase, userId }) => {
          let bytes: Uint8Array;
          try {
            bytes = Uint8Array.from(atob(input.base64), (char) => char.charCodeAt(0));
          } catch {
            throw apiError(400, "A fotografia não pôde ser lida. Escolha outra.");
          }
          if (bytes.length === 0 || bytes.length > MAX_BYTES) throw apiError(400, "A fotografia deve ter no máximo 5 MB.");
          const target = TARGET[input.kind];
          const path = `${userId}/${target.prefix}-${crypto.randomUUID()}.${EXTENSION[input.contentType]}`;
          const { error } = await supabase.storage.from(target.bucket).upload(path, bytes, { contentType: input.contentType, upsert: false });
          if (error) {
            console.error("Driver photo upload failed:", error.message);
            throw apiError(400, "Não foi possível guardar a fotografia. Tente novamente.");
          }
          return { path };
        },
      }),
    ),
  },
});
