import type { NextConfig } from "next";

// The browser talks to Supabase (auth, REST, realtime websocket) through the gateway.
// This value is fixed at build time (Dockerfile ARG), so the policy below is too.
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://localhost:8000";
const supabaseWs = supabaseUrl.replace(/^http/, "ws");
const isDev = process.env.NODE_ENV === "development";

// Content Security Policy: the page may only load code, styles, fonts and images from
// this site, and may only send requests to this site and the Supabase gateway.
// Next.js inlines small hydration scripts, so 'unsafe-inline' is needed for scripts
// (a nonce would need every page to render dynamically). `next dev` also needs eval.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'", // next/font self-hosts the Google fonts at build time
  `connect-src 'self' ${supabaseUrl} ${supabaseWs}`,
  "frame-ancestors 'none'", // nobody may put Vewq in an iframe (clickjacking)
  "form-action 'self'",
  "base-uri 'self'",
  "object-src 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Magic-link tokens live in the URL: never send them to another site in Referer.
  // "same-origin", not "no-referrer": with no-referrer the browser sends `Origin: null`
  // on same-site POSTs, and Next.js then rejects Server Actions as cross-origin.
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  // Small self-contained server for the Docker image.
  output: "standalone",
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
