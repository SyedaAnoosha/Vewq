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
  // Server-only. Used for applicant magic links (lib/supabase/service.ts) and nothing else.
  get serviceRoleKey() {
    return required("SUPABASE_SERVICE_ROLE_KEY");
  },
  // Public address of the app, used in emailed links.
  get siteUrl() {
    return process.env.SITE_URL ?? "http://localhost:3000";
  },
  // Address of the Supabase gateway as the browser sees it.
  get publicSupabaseUrl() {
    return process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://localhost:8000";
  },
  smtp: {
    get host() {
      return process.env.SMTP_HOST ?? "localhost";
    },
    get port() {
      return Number(process.env.SMTP_PORT ?? 1025);
    },
    get from() {
      return process.env.MAIL_FROM ?? "Vewq <no-reply@vewq.local>";
    },
  },
};
