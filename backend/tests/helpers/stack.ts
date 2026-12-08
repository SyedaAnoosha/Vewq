// Test helpers for the running Docker stack (`docker compose up` first).
// Keys are read from the stack's `secrets` volume, so nothing secret lives in the repo.
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import pg from "pg";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

function loadSecrets(): Record<string, string> {
  const text = execSync("docker compose exec -T db cat /secrets/env", {
    cwd: repoRoot,
    encoding: "utf8",
  });
  const out: Record<string, string> = {};
  for (const line of text.split("\n")) {
    const m = line.match(/^export (\w+)='(.*)'$/);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

const secrets = loadSecrets();
export const API_URL = process.env.SUPABASE_URL ?? "http://localhost:8000";
export const ANON_KEY = secrets.ANON_KEY;
export const DEMO_PASSWORD = "Vewq-demo-2026";

/** Superuser-ish connection for setup checks (bypasses RLS). Never used by the app. */
export function adminDb() {
  return new pg.Client({
    host: "127.0.0.1",
    port: 54322,
    user: "postgres",
    password: secrets.POSTGRES_PASSWORD,
    database: "postgres",
  });
}

/** Not signed in. */
export function anonClient(): SupabaseClient {
  return createClient(API_URL, ANON_KEY, { auth: { persistSession: false } });
}

/** Signed in as a seeded demo user, through the real auth service. */
export async function asUser(email: string): Promise<SupabaseClient> {
  const client = anonClient();
  const { error } = await client.auth.signInWithPassword({ email, password: DEMO_PASSWORD });
  if (error) throw new Error(`login failed for ${email}: ${error.message}`);
  return client;
}

// Seeded ids (see backend/supabase/seed/0001_demo_data.sql)
export const ids = {
  agencyA: "a0000000-0000-4000-8000-000000000001",
  agencyB: "b0000000-0000-4000-8000-000000000001",
  adminA: "a1000000-0000-4000-8000-000000000001",
  tomA: "a2000000-0000-4000-8000-000000000001",
  priyaA: "a2000000-0000-4000-8000-000000000002",
  callumA: "a2000000-0000-4000-8000-000000000003",
  margaretA: "a3000000-0000-4000-8000-000000000001",
  propertyA1: "a4000000-0000-4000-8000-000000000001",
  propertyA3: "a4000000-0000-4000-8000-000000000003",
  propertyA4: "a4000000-0000-4000-8000-000000000004",
  propertyA5: "a4000000-0000-4000-8000-000000000005",
  propertyA7: "a4000000-0000-4000-8000-000000000007",
  adminB: "b1000000-0000-4000-8000-000000000001",
  liamB: "b2000000-0000-4000-8000-000000000001",
  propertyB1: "b4000000-0000-4000-8000-000000000001",
};

export const emails = {
  adminA: "admin@harbour.example.test",
  tomA: "tom@harbour.example.test",
  priyaA: "priya@harbour.example.test",
  margaretA: "margaret@landlord.example.test",
  adminB: "admin@kestrel.example.test",
};

/**
 * A fresh client that reuses a signed-in user's token. Each one sends its own
 * HTTP requests, so 20 of them are 20 separate requests through the gateway.
 */
export async function cloneClient(signedIn: SupabaseClient): Promise<SupabaseClient> {
  const { data } = await signedIn.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("client is not signed in");
  return createClient(API_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

/** Remove test viewings (and their audit rows) that start on the given London dates. */
export async function clearViewingsOn(db: pg.Client, dates: string[]) {
  await db.query(
    `with gone as (
       delete from public.viewings
       where (starts_at at time zone 'Europe/London')::date = any($1::date[])
       returning id)
     delete from public.audit_log where viewing_id in (select id from gone)`,
    [dates],
  );
}


/** The web server's privileged client (applicant magic-link calls). Tests only. */
export function serviceClient(): SupabaseClient {
  return createClient(API_URL, secrets.SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
