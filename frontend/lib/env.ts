import "server-only";

// Server-side settings, read at runtime (never baked into the browser bundle).
function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

export const serverEnv = {
  // Where server code reaches Supabase (Docker network in compose, localhost in `npm run dev`).
  get supabaseUrl() {
    return process.env.SUPABASE_INTERNAL_URL ?? required("NEXT_PUBLIC_SUPABASE_URL");
  },
  get anonKey() {
    return required("SUPABASE_ANON_KEY");
  },
};

