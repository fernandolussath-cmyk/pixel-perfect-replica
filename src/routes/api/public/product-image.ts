import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/product-image")({
  server: {
    handlers: {
      OPTIONS: async ({ request }) => {
        const { handleProductImageUpload } = await import("@/lib/product-image-upload.server");
        return handleProductImageUpload(request);
      },
      POST: async ({ request }) => {
        const { handleProductImageUpload } = await import("@/lib/product-image-upload.server");
        return handleProductImageUpload(request);
      },
    },
  },
});