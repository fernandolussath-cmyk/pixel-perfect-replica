import { createFileRoute } from "@tanstack/react-router";

// Keep the old path for already-open tabs; both paths verify bearer and seller.
export const Route = createFileRoute("/api/private/product-image")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleProductImageUpload } = await import("@/lib/product-image-upload.server");
        return handleProductImageUpload(request);
      },
    },
  },
});