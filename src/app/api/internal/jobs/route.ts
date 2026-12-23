import { safeEqual } from "@/lib/crypto";
import { env } from "@/lib/env";
import { runJobs } from "@/lib/jobs";
export const maxDuration = 300;
/** Lo llama el worker, un cron o n8n con Authorization: Bearer WORKER_SECRET. */
export async function POST(request: Request) {
  if (!safeEqual(request.headers.get("authorization") ?? "", `Bearer ${env.workerSecret}`)) return Response.json({ error: "No autorizado" }, { status: 401 });
  try { return Response.json(await runJobs()); } catch (e) { console.error("jobs_error", (e as Error).message); return Response.json({ error: "No se pudo procesar la cola" }, { status: 500 }); }
}
