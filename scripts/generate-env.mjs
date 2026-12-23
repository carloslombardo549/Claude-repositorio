// Genera un .env local con secretos aleatorios. No sobrescribe uno existente.
import { randomBytes, createHmac } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

if (existsSync(".env")) { console.error("Ya existe .env; no se modifica."); process.exit(1); }
const rnd = (n = 32) => randomBytes(n).toString("hex");
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwtSecret = rnd();
const sign = (role) => {
  const iat = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ role, iss: "supabase", iat, exp: iat + 5 * 365 * 86400 })}`;
  return `${body}.${createHmac("sha256", jwtSecret).update(body).digest("base64url")}`;
};
const pg = rnd(16);
const values = {
  APP_SECRET: rnd(), WEBHOOK_SECRET: rnd(), WORKER_SECRET: rnd(), POSTGRES_PASSWORD: pg, JWT_SECRET: jwtSecret,
  SUPABASE_ANON_KEY: sign("anon"), SUPABASE_SERVICE_ROLE_KEY: sign("service_role"),
  DATABASE_URL: `postgres://postgres:${pg}@127.0.0.1:54322/postgres`,
};
const out = readFileSync(".env.example", "utf8").split("\n").map((l) => {
  const m = l.match(/^([A-Z_]+)=(.*?)(\s+#.*)?$/);
  // Los comentarios van fuera: Docker Compose y Node los interpretan de forma distinta.
  return m ? `${m[1]}=${values[m[1]] ?? m[2].trim()}` : l;
}).filter((l) => !/^AUTH_SMTP_\w+=$/.test(l)).join("\n");
writeFileSync(".env", out, { mode: 0o600 });
console.log(".env creado con secretos aleatorios.");
