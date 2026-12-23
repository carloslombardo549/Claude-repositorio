// Aplica supabase/migrations en orden. Usa la misma tabla de control que la CLI de Supabase.
import { readdirSync, readFileSync } from "node:fs";
import pg from "pg";

if (!process.env.DATABASE_URL) { console.error("Falta DATABASE_URL"); process.exit(1); }
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
try {
  await db.query("select pg_advisory_lock(727274)");
  await db.query("create schema if not exists supabase_migrations; create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text)");
  const done = new Set((await db.query("select version from supabase_migrations.schema_migrations")).rows.map((r) => r.version));
  for (const file of readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).sort()) {
    const [, version, name] = file.match(/^(\d+)_(.+)\.sql$/);
    if (done.has(version)) continue;
    try {
      await db.query("begin");
      await db.query(readFileSync(`supabase/migrations/${file}`, "utf8"));
      await db.query("insert into supabase_migrations.schema_migrations(version, name, statements) values ($1, $2, '{}')", [version, name]);
      await db.query("commit");
      console.log("Aplicada", file);
    } catch (e) {
      await db.query("rollback");
      console.error(`Error en ${file}: ${e.message}${e.where ? "\n" + e.where : ""}${e.position ? "\nposición " + e.position : ""}`);
      process.exitCode = 1;
      break;
    }
  }
  await db.query("notify pgrst, 'reload schema'");
} finally { await db.end(); }
if (!process.exitCode) console.log("Base de datos al día.");
