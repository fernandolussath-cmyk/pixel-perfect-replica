type UploadDependencies = {
  send: () => Promise<Response>;
  fallback: () => Promise<void>;
};

// Only transport/service failures may use the authenticated Storage channel.
// An explicit authentication, permission or validation denial is never bypassed.
export async function sendProductImage(path: string, dependencies: UploadDependencies): Promise<string> {
  let response: Response | null = null;
  try {
    response = await dependencies.send();
  } catch {
    // A failed fetch says nothing about image size or the user's internet.
  }
  if (response) {
    const result: unknown = await response.json().catch(() => null);
    const body = result && typeof result === "object" ? result as Record<string, unknown> : {};
    if (response.ok && body["path"] === path) return path;
    const retryable = response.status === 404 || response.status >= 500 || (response.ok && result === null);
    if (!retryable) {
      throw new Error(typeof body["error"] === "string" ? body["error"] : `O envio da fotografia foi recusado (HTTP ${response.status}).`);
    }
  }
  try {
    await dependencies.fallback();
    return path;
  } catch (error) {
    const detail = error instanceof Error ? error.message : "erro desconhecido";
    throw new Error(`Não foi possível guardar a fotografia pelos dois canais de envio: ${detail}`);
  }
}

export function productImageEndpoint(origin: string): string {
  // Avoid cross-origin POST redirects that can strip the bearer header.
  return origin === "https://www.bazardobie.shop"
    ? "https://bazardobie.shop/api/public/product-image"
    : "/api/public/product-image";
}