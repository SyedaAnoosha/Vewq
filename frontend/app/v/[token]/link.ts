import "server-only";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { hashToken, isTokenShape } from "@/lib/magic-link";
import { rateLimited } from "@/lib/rate-limit";
import { createServiceClient } from "@/lib/supabase/service";

/** Shape check, rate limit, then hash; every failure is the same 404. */
export async function linkHash(token: string): Promise<string> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
  if (rateLimited(`v:${ip}`, 60) || !isTokenShape(token)) notFound();
  return hashToken(token);
}

export const service = () => createServiceClient();
