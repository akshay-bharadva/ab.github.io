import { describe, expect, it } from "vitest";
import { nextScreen, normalizeTotp, safeReturnPath, type AdminFacts } from "./flow";

const owner = { owner_account: true, owner_configured: true, aal: "aal1", is_owner: false };
const base: AdminFacts = { configured: true, signedIn: true, status: owner, verifiedFactors: 1 };

describe("nextScreen", () => {
  it("needs Supabase before anything else", () => {
    expect(nextScreen({ ...base, configured: false })).toBe("unconfigured");
  });
  it("asks for the password when signed out", () => {
    expect(nextScreen({ ...base, signedIn: false, status: undefined })).toBe("login");
  });
  it("asks for a code when the owner has an authenticator but only a password session", () => {
    expect(nextScreen(base)).toBe("mfa");
  });
  it("sends the owner to set up an authenticator when none is verified", () => {
    expect(nextScreen({ ...base, verifiedFactors: 0 })).toBe("mfa-setup");
  });
  it("opens the admin only when the database says owner (aal2)", () => {
    expect(nextScreen({ ...base, status: { ...owner, aal: "aal2", is_owner: true } })).toBe("ready");
    // aal2 alone is not enough: the database decides.
    expect(nextScreen({ ...base, status: { ...owner, aal: "aal2", is_owner: false } })).toBe("mfa");
  });
  it("tells another account it is not the owner, even with MFA", () => {
    expect(nextScreen({ ...base, status: { owner_account: false, owner_configured: true, aal: "aal2", is_owner: false } })).toBe(
      "not-owner",
    );
  });
  it("explains the missing setup step when no owner is registered", () => {
    expect(nextScreen({ ...base, status: { ...owner, owner_account: false, owner_configured: false } })).toBe("no-owner");
  });
});

describe("normalizeTotp", () => {
  it("accepts six digits, with spaces", () => {
    expect(normalizeTotp("123 456")).toBe("123456");
    expect(normalizeTotp(" 000000 ")).toBe("000000");
  });
  it("rejects anything else", () => {
    for (const bad of ["12345", "1234567", "12a456", ""]) expect(normalizeTotp(bad)).toBeNull();
  });
});

describe("safeReturnPath", () => {
  it("keeps admin paths", () => {
    expect(safeReturnPath("/admin/security/")).toBe("/admin/security/");
  });
  it("refuses anything that could leave the admin", () => {
    for (const bad of [null, "", "/blog/", "//evil.example/admin/", "https://evil.example/admin/", "/admin/\\evil"]) {
      expect(safeReturnPath(bad)).toBe("/admin/");
    }
  });
});
