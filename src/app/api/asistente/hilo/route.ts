import { apiContext } from "@/lib/auth";
export async function GET(request: Request) {
  const c = await apiContext(request, "assistant:use"); if (c instanceof Response) return c;
  const id = new URL(request.url).searchParams.get("id") ?? "";
  const [m, a] = await Promise.all([c.db.from("chat_messages").select("id,role,display_text,refs").eq("thread_id", id).not("display_text", "is", null).order("id"), c.db.from("action_requests").select("id,kind,summary,recipient,consequences,payload,status,error,result,expires_at").eq("thread_id", id).order("created_at")]);
  return Response.json({ messages: m.data ?? [], actions: a.data ?? [] });
}
export async function DELETE(request: Request) {
  const c = await apiContext(request, "assistant:use"); if (c instanceof Response) return c;
  const { error } = await c.db.from("chat_threads").delete().eq("id", new URL(request.url).searchParams.get("id") ?? "");
  return error ? Response.json({ error: "No se pudo eliminar." }, { status: 400 }) : Response.json({ ok: true });
}
