import { ApiError, BackendUnavailableError } from "./lovable-api";

/** The backend's own explanation for a refused request (stock, phone number, delivery area), else a plain fallback. */
export function failureMessage(error: unknown, fallback: string): string {
  if (error instanceof BackendUnavailableError) return "Sem ligação ao Bazar do Bié neste momento.";
  if (error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 401) {
    const body = error.body as { error?: unknown; message?: unknown } | null;
    const text = typeof body?.error === "string" ? body.error : typeof body?.message === "string" ? body.message : "";
    if (text && !/^(internal|bad request|invalid input)/i.test(text)) return text;
  }
  if (error instanceof ApiError && error.status === 401) return "A sessão terminou. Entre novamente.";
  return fallback;
}
