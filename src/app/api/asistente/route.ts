import { z } from "zod";
import { aiError, aiReady, runAssistant, type AiEvent } from "@/lib/ai/run";
import { apiContext } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { adminClient } from "@/lib/supabase/admin";
export const maxDuration = 300;

export async function GET(request: Request) {
  const c = await apiContext(request, "assistant:use"); if (c instanceof Response) return c;
  const { data } = await c.db.from("chat_threads").select("id,title,updated_at").eq("organization_id", c.org.id).order("updated_at", { ascending: false }).limit(50);
  return Response.json({ ready: aiReady(), threads: data ?? [] });
}
export async function POST(request: Request) {
  const c = await apiContext(request, "assistant:use"); if (c instanceof Response) return c;
  if (!aiReady()) return Response.json({ error: "Asistente no conectado: falta configurar la clave de la API de IA en el servidor." }, { status: 503 });
  const p = z.object({ text: z.string().trim().min(1).max(8000), thread: z.uuid().nullable(), page: z.string().max(200).regex(/^\/[\w\-/]*$/).catch("/") }).safeParse(await request.json().catch(() => null));
  if (!p.success) return Response.json({ error: "Escribe un mensaje de hasta 8.000 caracteres." }, { status: 400 });
  if (!(await rateLimit(`ai:${c.org.id}:${c.userId}`, 60, 3600))) return Response.json({ error: "Has alcanzado el límite de 60 consultas por hora." }, { status: 429 });
  let id = p.data.thread;
  if (id) { const { data } = await c.db.from("chat_threads").select("id").eq("id", id).eq("organization_id", c.org.id).maybeSingle(); if (!data) return Response.json({ error: "Conversación no encontrada." }, { status: 404 }); }
  else { const { data, error } = await c.db.from("chat_threads").insert({ organization_id: c.org.id, title: p.data.text.slice(0, 70) }).select("id").single(); if (error) return Response.json({ error: "No se pudo crear la conversación." }, { status: 500 }); id = data.id as string; }
  const admin = adminClient(), now = new Date().toISOString();
  const { data: lock } = await admin.from("chat_threads").update({ busy_until: new Date(Date.now() + 3e5).toISOString() }).eq("id", id).or(`busy_until.is.null,busy_until.lt.${now}`).select("id");
  if (!lock?.length) return Response.json({ error: "Espera a que termine la respuesta anterior." }, { status: 409 });
  const enc = new TextEncoder(), thread = id;
  return new Response(new ReadableStream({
    async start(ctl) {
      const emit = (e: AiEvent | { t: "thread"; id: string }) => { try { ctl.enqueue(enc.encode(JSON.stringify(e) + "\n")); } catch { /* el navegador se ha ido; la respuesta queda guardada */ } };
      emit({ t: "thread", id: thread });
      try { await runAssistant(c, thread, p.data.text, p.data.page, emit); }
      catch (e) { console.error("assistant_error", { type: (e as Error).name }); emit({ t: "error", error: aiError(e) }); }
      finally { await admin.from("chat_threads").update({ busy_until: null, updated_at: new Date().toISOString() }).eq("id", thread); try { ctl.close(); } catch { /* ya cerrado */ } }
    },
  }), { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}
