import "server-only";
import { createHash, randomBytes } from "node:crypto";

// A link token is 32 random bytes, base64url: 43 characters. Only its SHA-256 hash is
// stored in the database; the raw token exists only in the applicant's email.

export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Cheap shape check before touching the database. Anything else is "not found". */
export function isTokenShape(token: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
}
