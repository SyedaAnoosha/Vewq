// TEST-060 (token side) and TEST-069 · magic-link tokens and the applicant-page rate limit.
import { describe, it, expect } from "vitest";
import { hashToken, isTokenShape, newToken } from "@/lib/magic-link";
import { rateLimited } from "@/lib/rate-limit";

describe("magic-link tokens", () => {
  it("are 43 base64url characters (32 random bytes) and never repeat", () => {
    const tokens = new Set(Array.from({ length: 1000 }, () => newToken()));
    expect(tokens.size).toBe(1000);
    for (const t of tokens) expect(isTokenShape(t)).toBe(true);
  });

  it("are stored as a SHA-256 hex hash, not as themselves", () => {
    const t = newToken();
    expect(hashToken(t)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(t)).not.toContain(t);
    expect(hashToken(t)).toBe(hashToken(t));
  });

  it("anything that is not exactly the token shape is refused before the database", () => {
    const t = newToken();
    for (const bad of ["", t.slice(1), `${t}A`, `${t.slice(0, 42)}/`, "../../calendar", "%00"]) {
      expect(isTokenShape(bad), bad).toBe(false);
    }
  });
});

describe("TEST-069 rate limit on the applicant pages", () => {
  it("allows `limit` hits per window, then refuses, per key", () => {
    const key = `test:${Math.random()}`;
    const now = 1_000_000;
    for (let i = 0; i < 60; i++) expect(rateLimited(key, 60, 60_000, now + i)).toBe(false);
    expect(rateLimited(key, 60, 60_000, now + 60)).toBe(true);
    expect(rateLimited(`other:${Math.random()}`, 60, 60_000, now + 60)).toBe(false);
  });

  it("opens again once the window has passed", () => {
    const key = `test:${Math.random()}`;
    for (let i = 0; i < 3; i++) rateLimited(key, 2, 1_000, 0);
    expect(rateLimited(key, 2, 1_000, 500)).toBe(true);
    expect(rateLimited(key, 2, 1_000, 2_000)).toBe(false);
  });
});
