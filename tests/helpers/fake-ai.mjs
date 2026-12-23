// Simulador mínimo de la API de mensajes. Comprueba la forma de las peticiones; no sustituye una prueba con la API real.
import { createServer } from "node:http";
let n = 0;
const think = () => ({ type: "thinking", thinking: "", signature: `firma-${++n}` });
const text = (t) => ({ type: "text", text: t });
function check(b) {
  if (b.temperature !== undefined || b.thinking?.type === "disabled" || b.tool_choice) return "parámetro no admitido";
  for (const t of b.tools ?? []) if (!t.strict || t.input_schema.additionalProperties !== false) return `esquema no estricto: ${t.name}`;
  for (const [i, m] of b.messages.entries()) for (const c of Array.isArray(m.content) ? m.content : []) {
    if (c.type === "tool_use" && !b.messages[i + 1]?.content?.some?.((r) => r.type === "tool_result" && r.tool_use_id === c.id)) return "tool_use sin resultado";
    if (c.type === "thinking" && !/^firma-\d+$/.test(c.signature)) return "bloque de razonamiento alterado";
  }
}
function reply(b) {
  const last = b.messages.at(-1).content, results = last.filter((c) => c.type === "tool_result");
  if (b.output_config?.format) return { stop: "end_turn", content: [text(JSON.stringify({ campos: Object.fromEntries(b.output_config.format.schema.properties.campos.required.map((k) => [k, k === "total" ? "121.00" : null])), paginas: [{ pagina: 1, texto: "Texto reconocido de la imagen" }] }))] };
  const call = (name, input) => ({ stop: "tool_use", content: [think(), { type: "tool_use", id: `toolu_${++n}`, name, input }] });
  if (!results.length) {
    const q = last.map((c) => c.text ?? "").join("\n").toLowerCase();
    if (q.includes("envía")) return call("draft_message", { operation: "enviar", channel: "whatsapp", purpose: "respuesta", lead: "Lead asistente", customer: "", quote: "", subject: "", body: "Hola" });
    if (q.includes("tarea")) return call("propose_task", { title: "Llamar al proveedor", description: "", work: "", lead: "", due_date: "", assign_to_me: true });
    if (q.includes("leads")) return call("search_leads", { query: "", province: "", situation: "abiertos" });
    return { stop: "end_turn", content: [text("Sin herramienta.")] };
  }
  const r = JSON.parse(results[0].content);
  if (r.error) return { stop: "end_turn", content: [think(), text(`No se puede: ${r.error}`)] };
  if (r.propuesta_id) return { stop: "end_turn", content: [text("Te propongo esta tarea; confírmala abajo.")] };
  return { stop: "end_turn", content: [text(`Hay **${r.total}** leads abiertos:\n\n${r.leads.map((l) => `- [${l.name}](${l.enlace})`).join("\n")}\n\n[enlace externo](https://malo.test/robo)`)] };
}
createServer(async (req, res) => {
  if (req.url === "/health") return res.end("ok");
  let s = ""; for await (const c of req) s += c;
  const b = JSON.parse(s), err = check(b);
  if (err) { console.error("fake-ai:", err); res.writeHead(400, { "content-type": "application/json" }); return res.end(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: err } })); }
  const r = reply(b), m = { id: `msg_${++n}`, type: "message", role: "assistant", model: b.model, content: r.content, stop_reason: r.stop, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } };
  if (!b.stream) { res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify(m)); }
  res.writeHead(200, { "content-type": "text/event-stream" });
  const ev = (type, d) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`);
  ev("message_start", { message: { ...m, content: [], stop_reason: null } });
  m.content.forEach((c, index) => { ev("content_block_start", { index, content_block: { type: "text", text: "" } }); ev("content_block_delta", { index, delta: { type: "text_delta", text: c.text } }); ev("content_block_stop", { index }); });
  ev("message_delta", { delta: { stop_reason: m.stop_reason, stop_sequence: null }, usage: { output_tokens: 1 } }); ev("message_stop", {}); res.end();
}).listen(3199, "127.0.0.1");
