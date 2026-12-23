// Datos de demostración OPCIONALES y ficticios, en una organización aparte marcada como demo.
// Uso: ALLOW_DEMO=1 npm run db:seed-demo -- --email persona@empresa.es
import { parseArgs } from "node:util";
import { admin, inviteLink, must } from "./lib.mjs";
const { values: a } = parseArgs({ options: { email: { type: "string" } } });
if (process.env.ALLOW_DEMO !== "1") { console.error("Desactivado por defecto. No lo uses en producción. Para continuar: ALLOW_DEMO=1"); process.exit(1); }
if (!a.email?.includes("@")) { console.error("Indica --email."); process.exit(1); }
const db = admin(), NAME = "DEMO · Reformas Ficticias";
if ((await must(db.from("organizations").select("id").eq("name", NAME), "Consulta")).length) { console.error("La organización de demostración ya existe."); process.exit(1); }
const { organization_id: o, admin_role_id: role } = await must(db.rpc("bootstrap_organization", { p_name: NAME, p_legal: "Empresa ficticia de demostración", p_demo: true }), "Alta");
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10), ins = (t, r) => must(db.from(t).insert([r].flat().map((x) => ({ organization_id: o, ...x })), { defaultToNull: false }).select("*"), t);
const stage = Object.fromEntries((await must(db.from("pipeline_stages").select("id,key").eq("organization_id", o), "Fases")).map((s) => [s.key, s.id]));
await ins("capture_zones", [{ name: "Madrid", province: "Madrid", min_budget: "35000" }, { name: "Sevilla", province: "Sevilla", min_budget: "25000" }]);
const L = [["Persona Ficticia Uno", "Sevilla", "42000", "integral", "alta", "alto", "nuevo", "formulario_web", 0], ["Persona Ficticia Dos", "Madrid", "61000", "integral", "media", "desconocido", "contactado", "telefono", 2], ["Persona Ficticia Tres", "Sevilla", "9500", "bano", "baja", "bajo", "calificado", "recomendacion", -1], ["Comunidad Ficticia Cuatro", "Sevilla", null, "fachada", "desconocida", "desconocido", "visita", "email", 4], ["Persona Ficticia Cinco", "Madrid", "38000", "cocina", "media", "medio", "presupuesto", "formulario_web", 1], ["Local Ficticio Seis", "Huelva", "27000", "local_comercial", "alta", "medio", "perdido", "portal", null]];
const leads = [];
for (const [i, [name, province, budget, reform_type, urgency, interest_level, st, channel, next]] of L.entries()) {
  const r = await must(db.rpc("create_lead", { p_org: o, p_data: { name, province, budget, reform_type, urgency, interest_level, channel, city: province, email: `ficticio${i + 1}@example.com`, description: "Solicitud ficticia de demostración.", next_action: next === null ? null : "Llamar (demo)", next_action_at: next === null ? null : new Date(Date.now() + next * 864e5).toISOString() } }), "Lead");
  leads.push(r.id);
  if (st !== "nuevo") await must(db.from("leads").update({ stage_id: stage[st], ...(st === "perdido" && { lost_reason: "Motivo ficticio" }), first_response_at: new Date(Date.now() + 36e5 * (i + 1)).toISOString() }).eq("id", r.id), "Fase");
}
const [c1, c2] = await ins("customers", [{ name: "Cliente Ficticio A", city: "Sevilla", province: "Sevilla", email: "cliente.a@example.com" }, { name: "Cliente Ficticio B", city: "Madrid", province: "Madrid", email: "cliente.b@example.com" }]);
const now = new Date().toISOString(), item = (code, name, category, unit, unit_cost, unit_price) => ({ code, name: `${name} (demo)`, category, unit, unit_cost, unit_price, tax_rate: "10", approved: true, approved_at: now, source: "Precio ficticio" });
const items = await ins("price_items", [item("DEM-01", "Demolición de tabiques", "mano_obra", "m2", "9.50", "14.80"), item("ALI-01", "Alicatado cerámico", "mano_obra", "m2", "24.00", "38.50"), item("FON-01", "Instalación de fontanería de baño", "subcontrata", "ud", "780.00", "1150.00"), item("PIN-01", "Pintura plástica lisa", "mano_obra", "m2", "4.20", "7.90")]);
const quote = async (title, customer, lead, q, steps) => { const r = await must(db.rpc("create_quote_with_lines", { p_org: o, p_title: title, p_customer: customer, p_lead: lead, p_lines: items.map((x, i) => ({ price_item_id: x.id, quantity: q[i], chapter: i < 1 ? "Demoliciones" : "Acabados e instalaciones" })) }), "Presupuesto"); for (const s of steps) await must(db.rpc("quote_transition", { p_quote: r.id, p_action: s }), s); return r.id; };
const q1 = await quote("Reforma ficticia de vivienda A", c1.id, null, ["85", "120", "2", "310"], ["solicitar_validacion", "validar", "enviar", "aceptar"]);
await quote("Reforma ficticia de cocina B", c2.id, leads[4], ["22", "48", "1", "90"], ["solicitar_validacion", "validar", "enviar"]); await quote("Reforma ficticia pendiente", c2.id, null, ["12", "20", "1", "60"], ["solicitar_validacion"]);
const w = await must(db.rpc("create_work_from_quote", { p_quote: q1, p_name: "Obra ficticia vivienda A" }), "Obra");
await must(db.from("works").update({ status: "activa", city: "Sevilla", province: "Sevilla", planned_start: day(-30), planned_end: day(30), actual_start: day(-28) }).eq("id", w), "Obra");
const ph = await ins("work_phases", [{ work_id: w, name: "Demolición", planned_start: day(-30), planned_end: day(-20), progress: 100 }, { work_id: w, name: "Instalaciones", planned_start: day(-20), planned_end: day(0), progress: 30 }, { work_id: w, name: "Acabados", planned_start: day(0), planned_end: day(30), progress: 0 }]);
await ins("work_phase_dependencies", [{ phase_id: ph[1].id, depends_on_id: ph[0].id }, { phase_id: ph[2].id, depends_on_id: ph[1].id }]);
await ins("tasks", [{ work_id: w, title: "Revisar tomas de agua (demo)", due_date: day(-3) }, { work_id: w, title: "Fin de instalaciones (demo)", is_milestone: true, due_date: day(5) }]);
await ins("incidents", { work_id: w, title: "Humedad en tabique (demo)", severity: "alta", description: "Incidencia ficticia." });
await ins("project_costs", [{ work_id: w, kind: "real", category: "mano_obra", concept: "Partes de trabajo (demo)", amount: "2900.00", source: "Parte ficticio 1" }, { work_id: w, kind: "real", category: "subcontrata", concept: "Fontanería (demo)", amount: "900.00", source: "Factura ficticia 7" }]);
await ins("invoices_metadata", { direction: "emitida", number: "DEMO-001", customer_id: c1.id, work_id: w, issue_date: day(-15), due_date: day(-1), net_amount: "3000.00", tax_amount: "300.00", paid_amount: "1500.00", paid_at: day(-5), source: "Factura ficticia" });
console.log(`Organización de demostración creada (${o}).\nEnlace de invitación:\n${await inviteLink(db, o, a.email, role)}`);
