import { connection } from "next/server";

// GET /api/health -> { ok, db }. Used by the container healthcheck and the smoke test.
// `db` is true when PostgREST (and so Postgres) answers through the gateway.
export async function GET() {
  await connection(); // always run per request, never prerendered

  const base = process.env.SUPABASE_INTERNAL_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY ?? "";

  let db = false;
  if (base) {
    try {
      const res = await fetch(`${base}/rest/v1/`, {
        headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
        signal: AbortSignal.timeout(2000),
        cache: "no-store",
      });
      // PostgREST returns 503 when it cannot reach Postgres.
      db = res.status < 500;
    } catch {
      db = false;
    }
  }

  return Response.json({ ok: true, db }, { status: db ? 200 : 503 });
}
