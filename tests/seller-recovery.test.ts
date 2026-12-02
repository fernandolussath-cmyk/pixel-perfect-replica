import { describe, expect, it } from "bun:test";
import { authorizeSellerRecovery, finishSellerRecovery, normalizeRecoveryPhone, RECOVERY_WINDOW_SECONDS, validRecoveryPassword, type RecoveryPort, type RecoveryGrant } from "../src/lib/seller-recovery";

const tokens = { accessToken: "test-access", refreshToken: "test-refresh" };
const userId = "seller-test-owner";
const updatedAt = "2026-12-02T16:42:00Z";
function fixture(overrides: Partial<RecoveryPort> = {}) {
  const calls: string[] = [];
  const port: RecoveryPort = {
    async verifyOtp(input) { calls.push(`otp:${input.type}:${input.token}`); return tokens; },
    async authenticate() { calls.push("authenticate"); return { userId, updatedAt }; },
    async ownPhones(id) { calls.push(`phones:${id}`); return { profilePhone: "+244 923 456 789", sellerPhone: "931243054", sellerExists: true }; },
    async updatePassword(input) { calls.push(`update:${Object.keys(input).join(",")}`); return true; },
    async signOut() { calls.push("signOut"); },
    ...overrides,
  };
  return { port, calls };
}

describe("seller recovery authorization", () => {
  it("normalizes local nine-digit, +244 and 244 Angolan phone numbers consistently", () => {
    expect(normalizeRecoveryPhone("923 456 789")).toBe("244923456789");
    expect(normalizeRecoveryPhone("+244 923 456 789")).toBe("244923456789");
    expect(normalizeRecoveryPhone("244923456789")).toBe("244923456789");
    expect(normalizeRecoveryPhone("00244 923 456 789")).toBe("244923456789");
    for (const value of ["", "92345678", "+351923456789", "9234567890", "abc923456789", "244823456789"]) expect(normalizeRecoveryPhone(value)).toBe("");
  });
  it("requires exactly six numeric recovery OTP digits", async () => {
    const { port, calls } = fixture();
    for (const code of ["12345", "1234567", "12345a"]) expect(await authorizeSellerRecovery(port, "seller@example.test", code, "923456789", 1000)).toBeNull();
    expect(calls).toEqual([]);
  });
  it("verifies recovery OTP before reading only the authenticated owner's phone", async () => {
    const { port, calls } = fixture();
    const grant = await authorizeSellerRecovery(port, "seller@example.test", "123456", "923456789", 1000);
    expect(calls).toEqual(["otp:recovery:123456", "authenticate", `phones:${userId}`]);
    expect(grant).toEqual({ ...tokens, userId, userUpdatedAt: updatedAt, phone: "244923456789", expiresAt: 601000 });
    expect(RECOVERY_WINDOW_SECONDS).toBe(600);
  });
  it("does not read phones for an invalid or expired email code", async () => {
    const { port, calls } = fixture({ async verifyOtp() { return null; } });
    expect(await authorizeSellerRecovery(port, "seller@example.test", "123456", "923456789")).toBeNull();
    expect(calls).toEqual(["signOut"]);
  });
  it("denies a phone mismatch and clears recovery without changing a password", async () => {
    const { port, calls } = fixture();
    expect(await authorizeSellerRecovery(port, "seller@example.test", "123456", "931243054")).toBeNull();
    expect(calls).toEqual(["otp:recovery:123456", "authenticate", `phones:${userId}`, "signOut"]);
  });
  it("requires a seller row and does not authorize a profile-only account", async () => {
    const { port, calls } = fixture({ async ownPhones() { return { profilePhone: "923456789", sellerPhone: null, sellerExists: false }; } });
    expect(await authorizeSellerRecovery(port, "seller@example.test", "123456", "923456789")).toBeNull();
    expect(calls.at(-1)).toBe("signOut");
  });
  it("uses the seller's registered phone only if the private profile phone is missing", async () => {
    const { port } = fixture({ async ownPhones() { return { profilePhone: "", sellerPhone: "923456789", sellerExists: true }; } });
    expect((await authorizeSellerRecovery(port, "seller@example.test", "123456", "923456789"))?.userId).toBe(userId);
  });
  it("fails closed and clears recovery when the owner-row read fails", async () => {
    const { port, calls } = fixture({ async ownPhones() { throw new Error("RLS read failed"); } });
    await expect(authorizeSellerRecovery(port, "seller@example.test", "123456", "923456789")).rejects.toThrow("RLS read failed");
    expect(calls.at(-1)).toBe("signOut");
  });
});

describe("recovered password changes", () => {
  const grant: RecoveryGrant = { ...tokens, userId, userUpdatedAt: updatedAt, phone: "244923456789", expiresAt: 601000 };
  it("requires at least eight characters and matching confirmation", async () => {
    expect(validRecoveryPassword("1234567", "1234567")).toBe(false);
    expect(validRecoveryPassword("12345678", "12345678")).toBe(true);
    expect(validRecoveryPassword("12345678", "12345679")).toBe(false);
    const { port, calls } = fixture();
    expect(await finishSellerRecovery(port, grant, "1234567", "1234567", 2000)).toBe(false);
    expect(calls).toEqual(["signOut"]);
  });
  it("rejects an expired recovery grant", async () => {
    const { port, calls } = fixture();
    expect(await finishSellerRecovery(port, grant, "12345678", "12345678", 601000)).toBe(false);
    expect(calls).toEqual(["signOut"]);
  });
  it("revalidates identity, registered phone and changes only password before sign-out", async () => {
    const { port, calls } = fixture();
    expect(await finishSellerRecovery(port, grant, "12345678", "12345678", 2000)).toBe(true);
    expect(calls).toEqual(["authenticate", `phones:${userId}`, "update:password", "signOut"]);
  });
  it("denies a changed registered phone at password submission", async () => {
    const { port, calls } = fixture({ async ownPhones() { return { profilePhone: "931243054", sellerPhone: "923456789", sellerExists: true }; } });
    expect(await finishSellerRecovery(port, grant, "12345678", "12345678", 2000)).toBe(false);
    expect(calls).toEqual(["authenticate", "signOut"]);
  });
  it("rejects a session for a different user", async () => {
    const { port, calls } = fixture({ async authenticate() { return { userId: "other-owner", updatedAt }; } });
    expect(await finishSellerRecovery(port, grant, "12345678", "12345678", 2000)).toBe(false);
    expect(calls).toEqual(["signOut"]);
  });
  it("clears recovery even when Auth rejects the new password", async () => {
    const { port, calls } = fixture({ async updatePassword() { return false; } });
    expect(await finishSellerRecovery(port, grant, "12345678", "12345678", 2000)).toBe(false);
    expect(calls.at(-1)).toBe("signOut");
  });
  it("rejects replay of a grant after Auth records a password change", async () => {
    const { port, calls } = fixture({ async authenticate() { return { userId, updatedAt: "2026-12-02T16:43:00Z" }; } });
    expect(await finishSellerRecovery(port, grant, "12345678", "12345678", 2000)).toBe(false);
    expect(calls).toEqual(["signOut"]);
  });
});