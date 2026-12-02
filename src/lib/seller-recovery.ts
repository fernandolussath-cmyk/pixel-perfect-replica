export const RECOVERY_WINDOW_SECONDS = 600;
export const RECOVERY_RESEND_SECONDS = 60;

export function normalizeRecoveryPhone(value: string): string {
  if (!/^[+\d\s().-]+$/.test(value)) return "";
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("00244")) digits = digits.slice(5);
  else if (digits.startsWith("244")) digits = digits.slice(3);
  return /^9\d{8}$/.test(digits) ? `244${digits}` : "";
}

export function validRecoveryPassword(password: string, confirmation: string): boolean {
  return password.length >= 8 && password === confirmation;
}

export interface RecoveryTokens { accessToken: string; refreshToken: string }
export interface RecoveryGrant extends RecoveryTokens { userId: string; userUpdatedAt: string; phone: string; expiresAt: number }
export interface RecoveryPort {
  verifyOtp(input: { email: string; token: string; type: "recovery" }): Promise<RecoveryTokens | null>;
  authenticate(tokens: RecoveryTokens): Promise<{ userId: string; updatedAt: string } | null>;
  ownPhones(userId: string): Promise<{ profilePhone: string | null; sellerPhone: string | null; sellerExists: boolean }>;
  updatePassword(input: { password: string }): Promise<boolean>;
  signOut(): Promise<void>;
}

async function phoneMatches(port: RecoveryPort, userId: string, phone: string): Promise<boolean> {
  const row = await port.ownPhones(userId);
  // The private profile is authoritative; the seller phone is a legacy fallback only.
  const registered = row.profilePhone?.trim() ? row.profilePhone : row.sellerPhone ?? "";
  return row.sellerExists && !!phone && normalizeRecoveryPhone(registered) === phone;
}

export async function authorizeSellerRecovery(port: RecoveryPort, email: string, code: string, submittedPhone: string, now = Date.now()): Promise<RecoveryGrant | null> {
  const phone = normalizeRecoveryPhone(submittedPhone);
  if (!phone || !/^\d{6}$/.test(code)) return null;
  let authorized = false;
  try {
    const tokens = await port.verifyOtp({ email, token: code, type: "recovery" });
    if (!tokens) return null;
    const identity = await port.authenticate(tokens);
    if (!identity || !identity.updatedAt || !(await phoneMatches(port, identity.userId, phone))) return null;
    authorized = true;
    return { ...tokens, userId: identity.userId, userUpdatedAt: identity.updatedAt, phone, expiresAt: now + RECOVERY_WINDOW_SECONDS * 1000 };
  } finally {
    if (!authorized) await port.signOut();
  }
}

export async function finishSellerRecovery(port: RecoveryPort, grant: RecoveryGrant, password: string, confirmation: string, now = Date.now()): Promise<boolean> {
  try {
    if (!validRecoveryPassword(password, confirmation) || grant.expiresAt <= now) return false;
    const identity = await port.authenticate(grant);
    // Auth changes updated_at when a password changes; an old sealed grant cannot be reused afterwards.
    if (!identity || identity.userId !== grant.userId || identity.updatedAt !== grant.userUpdatedAt || !(await phoneMatches(port, identity.userId, grant.phone))) return false;
    return await port.updatePassword({ password });
  } finally {
    await port.signOut();
  }
}