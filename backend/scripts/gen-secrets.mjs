// Creates the stack's secrets on first `docker compose up`, inside a Docker volume.
// Nothing secret is ever written to the repo. Runs in the `secrets` service.
//
//   node gen-secrets.mjs <dir>                 create secrets in <dir> if missing
//   node gen-secrets.mjs <dir> --frontend-env  print a frontend/.env.local for `npm run dev`
//
// `docker compose down -v` deletes the volume (and the database); the next `up` makes new ones.
import { randomBytes, createHmac } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2] ?? "/secrets";
const envFile = join(dir, "env");

function readEnv() {
  const out = {};
  for (const line of readFileSync(envFile, "utf8").split("\n")) {
    const m = line.match(/^export (\w+)='(.*)'$/);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

if (process.argv.includes("--frontend-env")) {
  const v = readEnv();
  process.stdout.write(
    [
      "# For `npm run dev` only. Git-ignored. Matches the running Docker stack.",
      "NEXT_PUBLIC_SUPABASE_URL=http://localhost:8000",
      "SUPABASE_INTERNAL_URL=http://localhost:8000",
      `SUPABASE_ANON_KEY=${v.ANON_KEY}`,
      `SUPABASE_SERVICE_ROLE_KEY=${v.SERVICE_ROLE_KEY}`,
      "SITE_URL=http://localhost:3000",
      "SMTP_HOST=localhost",
      "SMTP_PORT=1025",
      "",
    ].join("\n"),
  );
  process.exit(0);
}

if (existsSync(envFile)) {
  console.log("secrets: already present, keeping them");
  process.exit(0);
}

const b64url = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
const jwtSecret = randomBytes(32).toString("base64url");
const iat = Math.floor(Date.now() / 1000);
const exp = iat + 5 * 365 * 24 * 3600;
const signJwt = (role) => {
  const head = b64url({ alg: "HS256", typ: "JWT" });
  const body = b64url({ role, iss: "supabase", iat, exp });
  const sig = createHmac("sha256", jwtSecret).update(`${head}.${body}`).digest("base64url");
  return `${head}.${body}.${sig}`;
};

const v = {
  JWT_SECRET: jwtSecret,
  ANON_KEY: signJwt("anon"),
  SERVICE_ROLE_KEY: signJwt("service_role"),
  POSTGRES_PASSWORD: randomBytes(24).toString("hex"),
  SECRET_KEY_BASE: randomBytes(48).toString("base64url"),
  REALTIME_DB_ENC_KEY: randomBytes(8).toString("hex"), // exactly 16 chars
};

mkdirSync(dir, { recursive: true });
// Shell-sourceable file for services that start through `sh`.
writeFileSync(
  envFile,
  Object.entries(v).map(([k, val]) => `export ${k}='${val}'`).join("\n") + "\n",
  { mode: 0o644 },
);
// Single-value files for PostgREST, which has no shell (reads "@file").
writeFileSync(join(dir, "jwt_secret"), v.JWT_SECRET, { mode: 0o644 });
writeFileSync(
  join(dir, "rest_db_uri"),
  `postgres://authenticator:${v.POSTGRES_PASSWORD}@db:5432/postgres`,
  { mode: 0o644 },
);
console.log("secrets: created new local secrets");
