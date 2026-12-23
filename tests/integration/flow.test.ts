import { beforeAll, describe, expect, it } from "vitest";
import { admin, inDays, newOrg, newUser, ok, type Org } from "../helpers/supabase";
let O: Org, a: Awaited<ReturnType<typeof newUser>>, sales: typeof a;
const err = async (p: PromiseLike<{ error: any }>) => (await p).error?.message ?? null;
beforeAll(async () => { O = await newOrg("Flujo"); [a, sales] = await Promise.all([newUser(O, "administrador"), newUser(O, "comercial")]); });
describe("CRM", () => {
  it("deduplica por email y teléfono normalizados, también en paralelo", async () => {
    const mk = (d: object) => ok(a.db.rpc("create_lead", { p_org: O.id, p_data: d })) as Promise<any>;
    const r = await Promise.all(Array.from({ length: 6 }, () => mk({ name: "Ana", email: " ANA@Example.test ", phone: "+34 600 11 22 33" }))); expect(r.filter((x) => x.created)).toHaveLength(1);
    expect(await mk({ name: "Otra", phone: "0034600112233" })).toMatchObject({ created: false, id: r[0].id });
  });
  it("exige motivo de pérdida y guarda cierre", async () => {
    const l: any = await ok(a.db.rpc("create_lead", { p_org: O.id, p_data: { name: "P", email: "p@example.test" } })), s: any = await ok(a.db.from("pipeline_stages").select("id").eq("key", "perdido").single());
    expect(await err(a.db.from("leads").update({ stage_id: s.id }).eq("id", l.id))).toBeTruthy(); await ok(a.db.from("leads").update({ stage_id: s.id, lost_reason: "Precio" }).eq("id", l.id).select("id"));
    expect(((await ok(a.db.from("leads").select("closed_at").eq("id", l.id).single())) as any).closed_at).toBeTruthy();
  });
});
describe("presupuesto → obra → coste", () => {
  it("calcula, valida, bloquea y crea la obra", async () => {
    const c: any = await ok(a.db.from("customers").insert({ organization_id: O.id, name: "C" }).select("id").single());
    const p: any = await ok(a.db.from("price_items").insert({ organization_id: O.id, code: "A", name: "Alicatado", category: "mano_obra", unit: "m2", unit_cost: "20.10", unit_price: "33.33", tax_rate: "21" }).select("id").single());
    const q: any = await ok(sales.db.rpc("create_quote_with_lines", { p_org: O.id, p_title: "Baño", p_customer: c.id, p_lead: null, p_lines: [{ price_item_id: p.id, quantity: "10.5", description: "" }] }));
    const ver = async () => (await ok(a.db.from("quotes").select("status,approved_version_id,v:quote_versions!quotes_current_version_id_fk(*)").eq("id", q.id).single())) as any, T = (db: any, x: string, m?: string) => err(db.rpc("quote_transition", { p_quote: q.id, p_action: x, p_comment: m }));
    // El precio no está aprobado: no se traslada y se avisa de lo que falta.
    let v = await ver(); expect(v.v.missing).toHaveLength(1); expect(await T(sales.db, "solicitar_validacion")).toContain("Faltan datos");
    await ok(sales.db.from("quote_lines").update({ unit_cost: "20.10", unit_price: "33.33", tax_rate: "21" }).eq("version_id", v.v.id).select("id"));
    v = await ver(); expect(v.v).toMatchObject({ tax_base: 349.97, cost_total: 211.05, tax_total: 73.49, total: 423.46, margin_pct: 39.69 });
    expect(await err(sales.db.from("quotes").update({ status: "validado" }).eq("id", q.id))).toBeTruthy(); expect(await T(sales.db, "enviar")).toBeTruthy(); await ok(sales.db.from("quote_versions").update({ valid_until: inDays(20) }).eq("id", v.v.id).select("id"));
    expect(await T(sales.db, "solicitar_validacion")).toBeNull(); expect(await T(sales.db, "validar")).toBeTruthy(); expect(await T(a.db, "validar")).toBeNull();
    expect(await err(a.db.from("quote_lines").update({ unit_price: "1" }).eq("version_id", v.v.id))).toBeTruthy(); expect(await T(sales.db, "enviar")).toBeNull();
    // Una revisión conserva la aprobada y obliga a validar otra vez.
    expect(await err(a.db.rpc("quote_new_version", { p_quote: q.id }))).toBeNull(); expect((await ver()).v.version).toBe(2); expect(await T(sales.db, "enviar")).toBeTruthy();
    for (const x of ["solicitar_validacion", "validar", "enviar", "aceptar"]) expect(await T(a.db, x), x).toBeNull();
    const w = (await ok(a.db.rpc("create_work_from_quote", { p_quote: q.id, p_name: "" }))) as any; expect(await err(a.db.rpc("create_work_from_quote", { p_quote: q.id, p_name: "" }))).toContain("ya tiene");
    await ok(a.db.from("project_costs").insert({ organization_id: O.id, work_id: w, kind: "real", category: "mano_obra", concept: "Parte", amount: "250", source: "Parte 1" }).select("id"));
    expect(await err(a.db.from("project_costs").insert({ organization_id: O.id, work_id: w, kind: "real", category: "otros", concept: "x", amount: "1", source: " " }))).toBeTruthy();
    const s: any = await ok(a.db.rpc("work_status", { p_work: w })); expect(s.costes).toMatchObject({ estimado: "211.05", real: "250.00", contratado: "349.97", margen_provisional: "99.97", desviacion_pct: 18.46, desviado: true });
  });
  it("un pedido recibido no duplica coste comprometido", async () => {
    const w: any = await ok(a.db.from("works").insert({ organization_id: O.id, name: "W", planned_start: inDays(-10), planned_end: inDays(10) }).select("id").single()), s: any = await ok(a.db.from("suppliers").insert({ organization_id: O.id, name: "S" }).select("id").single());
    const o: any = await ok(a.db.from("purchase_orders").insert({ organization_id: O.id, supplier_id: s.id, work_id: w.id, category: "material" }).select("id").single()); await ok(a.db.from("purchase_order_lines").insert({ organization_id: O.id, purchase_order_id: o.id, description: "x", unit: "ud", quantity: "3", unit_cost: "33.33" }).select("id"));
    expect(await err(a.db.rpc("purchase_order_transition", { p_id: o.id, p_action: "emitir" }))).toBeNull(); let st: any = await ok(a.db.rpc("work_status", { p_work: w.id })); expect(st.costes).toMatchObject({ comprometido: "99.99", comprometido_pendiente: "99.99" }); expect(st).toMatchObject({ avance_esperado: 50, retrasada: true });
    await ok(a.db.from("project_costs").insert({ organization_id: O.id, work_id: w.id, purchase_order_id: o.id, kind: "real", category: "material", concept: "Albarán", amount: "60", source: "Albarán" }).select("id")); st = await ok(a.db.rpc("work_status", { p_work: w.id })); expect(st.costes.comprometido_pendiente).toBe("39.99");
  });
  it("rechaza dependencias circulares entre fases", async () => {
    const w: any = await ok(a.db.from("works").insert({ organization_id: O.id, name: "D" }).select("id").single()), f: any[] = await ok(a.db.from("work_phases").insert([1, 2, 3].map((n) => ({ organization_id: O.id, work_id: w.id, name: `F${n}` }))).select("id")), dep = (x: number, y: number) => err(a.db.from("work_phase_dependencies").insert({ organization_id: O.id, phase_id: f[x].id, depends_on_id: f[y].id }));
    expect(await dep(1, 0)).toBeNull(); expect(await dep(2, 1)).toBeNull(); expect(await dep(0, 2)).toBeTruthy();
  });
});
describe("mensajes y cola", () => {
  it("respeta autorización comercial y bajas", async () => {
    const c = async (v: object) => ((await ok(a.db.from("communications").insert({ organization_id: O.id, channel: "email", subject: "x", body: "x", ...v }).select("id").single())) as any).id, q = (id: string) => err(a.db.rpc("queue_communication", { p_id: id })), l: any = await ok(a.db.rpc("create_lead", { p_org: O.id, p_data: { name: "M", email: "m@example.test" } }));
    expect(await q(await c({ address: "m@example.test", lead_id: l.id }))).toMatch(/activ|conect/i); await admin.from("integration_connections").update({ enabled: true }).eq("organization_id", O.id).eq("provider", "email");
    expect(await q(await c({ address: "m@example.test", lead_id: l.id, purpose: "comercial" }))).toMatch(/autoriz/i); expect(await q(await c({ address: "m@example.test", lead_id: l.id }))).toBeNull();
    await ok(a.db.from("communication_optouts").insert({ organization_id: O.id, channel: "email", address_norm: "m@example.test" }).select("id")); expect(await q(await c({ address: "M@example.test", lead_id: l.id }))).toMatch(/baja/i);
  });
  it("una regla no actúa sin aprobación y no repite sobre el mismo registro", async () => {
    await ok(a.db.from("tasks").insert({ organization_id: O.id, title: "Vencida", due_date: inDays(-5) }).select("id")); const r: any = await ok(a.db.from("automation_rules").insert({ organization_id: O.id, name: "R", trigger: "tarea_vencida", days: 1, action: "crear_tarea" }).select("id").single());
    const t: any[] = await ok(admin.rpc("rule_targets", { p_rule: r.id })); expect(t).toHaveLength(1); const apply = () => admin.rpc("apply_rule", { p_rule: r.id, p_target: t[0], p_subject: "", p_body: "" }); expect((await apply()).error?.message).toContain("no aprobada");
    expect(await err(a.db.rpc("set_rule_enabled", { p_id: r.id, p_enabled: true }))).toBeNull(); const [x, y] = await Promise.all([apply(), apply()]); expect([x.data, y.data].filter(Boolean)).toHaveLength(1); expect(await ok(admin.rpc("rule_targets", { p_rule: r.id }))).toHaveLength(0);
    await admin.rpc("schedule_due_jobs"); await admin.rpc("schedule_due_jobs"); expect((await admin.from("scheduled_jobs").select("id").eq("rule_id", r.id)).data).toHaveLength(1); expect(await err(a.db.from("automation_rules").update({ enabled: true }).eq("id", r.id))).toBeTruthy();
  });
  it("una propuesta del asistente solo la resuelve su autor y una vez", async () => {
    const x: any = await ok(admin.from("action_requests").insert({ organization_id: O.id, user_id: sales.id, kind: "crear_tarea", payload: { title: "x" }, summary: "s", consequences: "c" }).select("id").single()), claim = (db: any) => err(db.rpc("claim_action", { p_id: x.id }));
    expect(await claim(a.db)).toBeTruthy(); const r = await Promise.all([claim(sales.db), claim(sales.db)]); expect(r.filter((e) => e === null)).toHaveLength(1); expect(await err(sales.db.from("action_requests").insert({ organization_id: O.id, user_id: sales.id, kind: "crear_tarea", payload: {}, summary: "s", consequences: "c" }))).toBeTruthy();
  });
});
