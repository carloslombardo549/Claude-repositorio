// Pide a la aplicación que procese la cola cada 30 s. La cola vive en PostgreSQL: reiniciar el worker no pierde trabajos.
const target = (process.env.WORKER_TARGET || process.env.APP_URL || "").replace(/\/$/, ""), secret = process.env.WORKER_SECRET;
if (!target || !secret) { console.error("Faltan WORKER_TARGET o WORKER_SECRET"); process.exit(1); }
let stop = false, wake = () => {};
for (const s of ["SIGTERM", "SIGINT"]) process.on(s, () => { stop = true; wake(); });
while (!stop) {
  try {
    const r = await fetch(`${target}/api/internal/jobs`, { method: "POST", headers: { Authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(280000) });
    const b = await r.json();
    if (!r.ok) console.error("worker_error", r.status); else if (b.procesados || b.fallidos) console.log(JSON.stringify(b));
  } catch (e) { console.error("worker_error", e.name); }
  if (!stop) await new Promise((res) => { const t = setTimeout(res, 30000); wake = () => { clearTimeout(t); res(); }; });
}
