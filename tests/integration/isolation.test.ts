import { beforeAll, describe, expect, it } from "vitest";
import { admin, anon, inDays, newOrg, newUser, ok, type Org } from "../helpers/supabase";
let A: Org, B: Org, a: Awaited<ReturnType<typeof newUser>>, b: typeof a, sales: typeof a, boss: typeof a, viewer: typeof a;
const ids: Record<string, string> = {};
let file: string, versionId: string;
beforeAll(async () => {
  [A, B] = await Promise.all([newOrg("Aislamiento A"), newOrg("Aislamiento B")]);
  [a, b, sales, boss, viewer] = await Promise.all([newUser(A, "administrador"), newUser(B, "administrador"), newUser(A, "comercial"), newUser(A, "jefe_obra"), newUser(A, "lectura")]);
  const o = { organization_id: A.id }, add = async (t: string, v: object) => (ids[t] = (await ok(a.db.from(t).insert({ ...o, ...v }).select("id").single()) as any).id);
  ids.leads = ((await ok(a.db.rpc("create_lead", { p_org: A.id, p_data: { name: "Lead", email: "lead@example.test" } }))) as any).id;
  await add("customers", { name: "Cliente" }); await add("works", { name: "Obra", customer_id: ids.customers });
  await add("work_phases", { work_id: ids.works, name: "Fase" }); await add("tasks", { title: "Tarea", work_id: ids.works }); await add("incidents", { title: "Inc", work_id: ids.works });
  await add("suppliers", { name: "Prov" }); await add("price_items", { code: "X1", name: "Partida", category: "material", unit: "ud", unit_price: "10", unit_cost: "5" });
  await add("quotes", { title: "Pto", customer_id: ids.customers }); await add("project_costs", { work_id: ids.works, kind: "real", category: "material", concept: "C", amount: "5", source: "Albarán" });
  await add("invoices_metadata", { direction: "emitida", number: "F1", issue_date: inDays(0), net_amount: "10", source: "x" }); await add("appointments", { title: "Cita", starts_at: `${inDays(1)}T10:00:00Z`, ends_at: `${inDays(1)}T11:00:00Z` });
  await add("communications", { channel: "email", address: "x@example.test", body: "hola", lead_id: ids.leads }); await add("documents", { title: "Contrato secreto" });
  file = `${A.id}/${ids.documents}/x.txt`; const bytes = new TextEncoder().encode("texto reservado de la organización A");
  const up = await admin.storage.from("documentos").upload(file, bytes, { contentType: "text/plain" }); if (up.error) throw up.error;
  versionId = (await ok(admin.rpc("register_document_version", { p_document: ids.documents, p_path: file, p_filename: "x.txt", p_mime: "text/plain", p_size: bytes.length, p_sha: "0", p_user: a.id }))) as any;
  await ok(admin.from("document_chunks").insert({ ...o, document_id: ids.documents, version_id: versionId, position: 0, content: "texto reservado de la organización" }).select("id"));
  ids.chat_threads = ((await ok(a.db.from("chat_threads").insert(o).select("id").single())) as any).id;
});
describe("aislamiento entre organizaciones", () => {
  it("ninguna tabla con organization_id devuelve filas ajenas", async () => {
    const spec: any = await (await fetch(`${process.env.SUPABASE_URL}/rest/v1/`, { headers: { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY!, Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}` } })).json();
    const tables = Object.entries<any>(spec.definitions).filter(([, d]) => d.properties.organization_id).map(([t]) => t);
    expect(tables.length).toBeGreaterThan(40);
    for (const t of tables) {
      const { data, error } = await b.db.from(t).select("organization_id").eq("organization_id", A.id).limit(1); if (!error) expect(data, t).toEqual([]); else expect(error.code, t).toBe("42501");
      const z = await anon.from(t).select("organization_id").limit(1); expect(z.error?.code ?? z.data?.length, `anon ${t}`).toBe("42501");
    }
    expect((await b.db.from("organizations").select("id").eq("id", A.id)).data).toEqual([]);
  });
  it("no puede modificar ni borrar registros ajenos", async () => {
    for (const [t, id] of Object.entries(ids)) {
      if (t === "chat_threads") continue;
      const col = { leads: "name", customers: "name", works: "name", work_phases: "name", suppliers: "name", price_items: "name", quotes: "title", tasks: "title", incidents: "title", appointments: "title", documents: "title", project_costs: "concept", invoices_metadata: "notes", communications: "body" }[t]!;
      const u = await b.db.from(t).update({ [col]: "pirata" }).eq("id", id).select("id"); expect(u.error?.code ?? u.data, `update ${t}`).toEqual(u.error ? "42501" : []);
      const d = await b.db.from(t).delete().eq("id", id).select("id"); expect(d.error?.code ?? d.data, `delete ${t}`).toEqual(d.error ? "42501" : []);
      expect((await admin.from(t).select("id").eq("id", id)).data, t).toHaveLength(1);
    }
  });
  it("no puede crear en otra organización ni enlazar registros ajenos", async () => {
    expect((await b.db.from("customers").insert({ organization_id: A.id, name: "x" })).error?.code).toBe("42501");
    for (const [t, v] of [["tasks", { title: "t", work_id: ids.works }], ["works", { name: "w", customer_id: ids.customers }], ["quotes", { title: "q", customer_id: ids.customers }], ["documents", { title: "d", work_id: ids.works }], ["project_costs", { work_id: ids.works, kind: "real", category: "otros", concept: "c", amount: "1", source: "s" }]] as const)
      expect((await b.db.from(t).insert({ organization_id: B.id, ...v })).error?.code, t).toBe("23503");
  });
  it("no puede actuar mediante funciones", async () => {
    const calls: [string, any][] = [["create_lead", { p_org: A.id, p_data: { name: "x" } }], ["anonymize_lead", { p_lead: ids.leads }], ["quote_transition", { p_quote: ids.quotes, p_action: "validar" }], ["quote_new_version", { p_quote: ids.quotes }], ["create_work_from_quote", { p_quote: ids.quotes, p_name: "" }], ["create_quote_with_lines", { p_org: A.id, p_title: "x", p_customer: null, p_lead: null, p_lines: [] }], ["approve_price_item", { p_id: ids.price_items, p_approved: true }], ["queue_communication", { p_id: ids.communications }], ["dashboard_metrics", { p_org: A.id, p_from: inDays(-30), p_to: inDays(0) }], ["create_invitation", { p_org: A.id, p_email: "x@example.test", p_role: A.roles.administrador, p_token_hash: "h" }], ["log_event", { p_org: A.id, p_action: "x", p_entity: "x", p_entity_id: "x", p_metadata: {} }]];
    for (const [f, p] of calls) expect((await b.db.rpc(f, p)).error, f).not.toBeNull();
    expect((await b.db.rpc("work_status", { p_work: ids.works })).data).toBeNull();
    expect((await b.db.rpc("search_documents", { p_org: A.id, p_query: "reservado" })).data).toEqual([]);
    expect((await a.db.rpc("search_documents", { p_org: A.id, p_query: "reservado" })).data).toHaveLength(1);
  });
  it("no puede acceder a archivos ajenos, ni firmarlos, ni subirlos", async () => {
    const s = (c: typeof a) => c.db.storage.from("documentos");
    expect((await s(a).download(file)).error).toBeNull(); expect((await s(b).download(file)).error).not.toBeNull(); expect((await s(b).createSignedUrl(file, 60)).error).not.toBeNull();
    expect((await s(b).list(`${A.id}/${ids.documents}`)).data ?? []).toEqual([]); expect((await s(b).upload(`${A.id}/x.txt`, "x")).error).not.toBeNull(); expect((await s(b).upload(`${B.id}/x.txt`, "x")).error).not.toBeNull(); await s(b).remove([file]);
    expect((await s(a).download(file)).error).toBeNull(); expect((await anon.storage.from("documentos").download(file)).error).not.toBeNull();
    expect((await fetch(`${process.env.SUPABASE_URL}/storage/v1/object/public/documentos/${file}`)).ok).toBe(false);
  });
  it("sin sesión no se ejecuta ninguna función, ni las internas con sesión", async () => {
    for (const [f, p] of [["create_lead", { p_org: A.id, p_data: {} }], ["log_event", { p_org: A.id, p_action: "x", p_entity: "x", p_entity_id: "x", p_metadata: {} }], ["claim_jobs", { p_limit: 1 }]] as const) expect((await anon.rpc(f, p)).error?.code, f).toBe("42501");
    for (const [f, p] of [["bootstrap_organization", { p_name: "x" }], ["claim_jobs", { p_limit: 1 }], ["accept_invitation", { p_token_hash: "x", p_user: b.id }], ["rate_limit_hit", { p_key: "x", p_max: 1, p_window_seconds: 1 }], ["register_document_version", { p_document: ids.documents, p_path: "x", p_filename: "x", p_mime: "x", p_size: 1, p_sha: "x", p_user: b.id }]] as const) expect((await a.db.rpc(f, p)).error?.code, f).toBe("42501");
  });
});
describe("roles", () => {
  it("lectura no escribe", async () => { expect((await viewer.db.from("leads").select("id")).data).toHaveLength(1); expect((await viewer.db.from("customers").insert({ organization_id: A.id, name: "x" })).error?.code).toBe("42501"); expect((await viewer.db.rpc("create_lead", { p_org: A.id, p_data: { name: "x" } })).error?.code).toBe("42501"); });
  it("cada rol ve solo lo suyo", async () => { expect((await boss.db.from("leads").select("id")).data).toEqual([]); expect((await sales.db.from("project_costs").select("id")).data).toEqual([]); expect((await sales.db.from("invoices_metadata").select("id")).data).toEqual([]); expect((await sales.db.rpc("work_status", { p_work: ids.works })).data.costes).toBeNull(); expect((await sales.db.from("audit_events").select("id")).data).toEqual([]); });
  it("un documento restringido se oculta con sus fragmentos y su archivo", async () => {
    await ok(a.db.from("documents").update({ restricted: true }).eq("id", ids.documents).select("id"));
    for (const t of ["documents", "document_versions", "document_chunks"]) expect((await sales.db.from(t).select("id")).data, t).toEqual([]);
    expect((await sales.db.rpc("search_documents", { p_org: A.id, p_query: "reservado" })).data).toEqual([]); expect((await sales.db.storage.from("documentos").download(file)).error).not.toBeNull();
    expect((await sales.db.from("documents").insert({ organization_id: A.id, title: "r", restricted: true })).error?.code).toBe("42501");
  });
  it("no se puede escalar de permisos", async () => {
    expect((await sales.db.from("roles").update({ permissions: ["*"] }).eq("id", A.roles.comercial).select("id")).data).toEqual([]); expect((await sales.db.from("memberships").update({ role_id: A.roles.administrador }).eq("user_id", sales.id)).error?.code).toBe("42501");
    const m: any = await ok(admin.from("memberships").select("id").eq("user_id", sales.id).single()); expect((await sales.db.rpc("set_member", { p_membership: m.id, p_role: A.roles.administrador, p_status: null })).error).not.toBeNull();
    const own: any = await ok(admin.from("memberships").select("id").eq("user_id", a.id).single()); expect((await a.db.rpc("set_member", { p_membership: own.id, p_role: null, p_status: "revocado" })).error?.message).toContain("administrador");
  });
  it("revocar surte efecto al instante con la sesión abierta", async () => { const t = await newUser(A, "comercial"); expect((await t.db.from("leads").select("id")).data!.length).toBeGreaterThan(0); const m: any = await ok(admin.from("memberships").select("id").eq("user_id", t.id).single()); await ok(a.db.rpc("set_member", { p_membership: m.id, p_role: null, p_status: "revocado" }) as any).catch(() => {}); expect((await t.db.from("leads").select("id")).data).toEqual([]); });
  it("las conversaciones son privadas también frente al administrador", async () => { const t: any = await ok(sales.db.from("chat_threads").insert({ organization_id: A.id }).select("id").single()); expect((await a.db.from("chat_threads").select("id").eq("id", t.id)).data).toEqual([]); expect((await sales.db.from("chat_messages").insert({ organization_id: A.id, thread_id: t.id, role: "assistant", content: [] })).error?.code).toBe("42501"); });
  it("la auditoría es inmutable, incluso para el servidor", async () => {
    const e: any = await ok(a.db.from("audit_events").select("id").limit(1).single());
    for (const c of [a.db, admin]) { expect((await c.from("audit_events").update({ action: "x" }).eq("id", e.id)).error).not.toBeNull(); expect((await c.from("audit_events").delete().eq("id", e.id)).error).not.toBeNull(); }
  });
});
