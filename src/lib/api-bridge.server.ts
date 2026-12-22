import { apiError } from "@/lib/api-route";

/**
 * Runs a website server function for a phone operation, so both keep one set of rules.
 * The function's auth middleware reads the same request the phone sent; its refusals reach the phone as 4xx text.
 */
export async function fromSite<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    if (/^Unauthorized/i.test(error.message)) throw apiError(401, "Sign-in required");
    if (error.name === "ZodError") {
      const issues = (error as unknown as { issues?: { message?: string }[] }).issues;
      throw apiError(400, issues?.[0]?.message || "Dados inválidos.");
    }
    if (error.message && error.message.length <= 400) throw apiError(400, error.message);
    throw error;
  }
}

export function publicStorageUrl(bucket: string, path: string | null | undefined): string | null {
  if (!path) return null;
  const base = String(process.env["SUPABASE_URL"] ?? "").replace(/\/$/, "");
  return `${base}/storage/v1/object/public/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`;
}
