import "server-only";
import { createClient } from "@supabase/supabase-js";
import { serverEnv } from "@/lib/env";

/**
 * Privileged client for applicant magic-link calls ONLY. It may call the applicant_*
 * database functions, which act on the single viewing a link belongs to. Never use it
 * for staff pages: those always run as the signed-in user under RLS.
 */
export function createServiceClient() {
  return createClient(serverEnv.supabaseUrl, serverEnv.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
