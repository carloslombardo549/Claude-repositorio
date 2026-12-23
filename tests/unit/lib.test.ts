import { describe, expect, it } from "vitest";
import { parseCsv, toCsv } from "@/lib/csv";
import { readUnsubscribeToken, unsubscribeToken } from "@/lib/crypto";
import { chunk, detectMime, safeName } from "@/lib/documents";
import { fromLocalInput, parseDecimal, ratio, toLocalInput, today } from "@/lib/format";
import { cleanSearch } from "@/lib/resources/query";
import { RESOURCES } from "@/lib/resources/registry";
import { parseField, parseRecord } from "@/lib/resources/validate";
import { scoreLead } from "@/lib/scoring";
import { PROVIDERS, providerReady } from "@/lib/integrations/status";
import { TOOLS, TOOL_DEFS, linksIn } from "@/lib/ai/tools";

describe("formato", () => {
  it.each([["1.234,56", "1234.56"], ["1234.56", "1234.56"], ["1.234", "1234"], ["12 €", "12"], ["-3,5", "-3.5"], ["abc", null], ["1,2,3", null], ["", null]])("decimal %s", (a, b) => expect(parseDecimal(a)).toBe(b));
  it("convierte hora de Madrid con cambio de hora", () => {
    expect(fromLocalInput("2026-01-15T10:00")).toBe("2026-01-15T09:00:00.000Z"); expect(fromLocalInput("2026-07-15T10:00")).toBe("2026-07-15T08:00:00.000Z");
    expect(toLocalInput("2026-03-29T01:00:00Z")).toBe("2026-03-29T03:00"); expect(today(new Date("2026-06-30T22:30:00Z"))).toBe("2026-07-01");
  });
  it("muestra el denominador y no divide entre cero", () => { expect(ratio(1, 4)).toBe("25 % (1 de 4)"); expect(ratio(0, 0)).toBe("Sin datos"); });
});
describe("clasificación", () => {
  const rules = [{ name: "zona", field: "zona", operator: "en_zona_con_minimo", value: null, points: 30, active: true }, { name: "interés", field: "interest_level", operator: "igual", value: "alto", points: 25, active: true }];
  const zones = [{ name: "Sevilla", province: "Sevilla", min_budget: "25000", active: true }], full = { email: "a", province: "sevilla", city: "x", property_type: "piso", reform_type: "integral", description: "d" };
  it("aplica el mínimo inclusive y lo explica", () => { const r = scoreLead({ ...full, budget: "25000" }, rules, zones); expect(r.score).toBe(30); expect(r.explanation[0].detalle).toContain("25.000"); expect(scoreLead({ ...full, budget: "24999.99" }, rules, zones).score).toBe(0); });
  it("no supone interés sin señal", () => { const r = scoreLead({ ...full, budget: "30000", interest_level: "desconocido" }, rules, zones); expect(r.explanation[1]).toMatchObject({ cumple: false, detalle: "Dato desconocido" }); });
  it("con pocos datos pide revisar", () => expect(scoreLead({ email: "a" }, rules, zones).label).toBe("revisar"));
});
describe("CSV", () => {
  it("neutraliza fórmulas y conserva negativos", () => { const c = toCsv(["a"], [["=1+1"], ["@x"], ["-5,2"], ["-cmd"]]); expect(c).toContain("'=1+1"); expect(c).toContain("'@x"); expect(c).toContain("\r\n-5,2"); expect(c).toContain("'-cmd"); });
  it("lee punto y coma y BOM", () => expect(parseCsv("\uFEFFName;email\nAna;a@b.es").rows).toEqual([{ name: "Ana", email: "a@b.es" }]));
});
describe("validación", () => {
  const f = (type: any, o = {}) => ({ name: "x", label: "x", type, ...o });
  it("rechaza lo que no corresponde al tipo", () => { for (const [t, v] of [["money", "-1"], ["percent", "101"], ["int", "1,5"], ["date", "2026-02-30"], ["email", "a@"], ["relation", "1 or 1=1"], ["tel", "x"]]) expect(() => parseField(f(t), v), `${t} ${v}`).toThrow(); });
  it("no acepta opciones heredadas del prototipo", () => expect(() => parseField(f("select", { options: { a: "A" } }), "constructor")).toThrow());
  it("ignora campos calculados enviados por el cliente", () => expect(parseRecord(RESOURCES.facturas, (n) => ({ total_amount: "1", organization_id: "x" })[n], "create").values).not.toHaveProperty("total_amount"));
  it("limpia la sintaxis de filtros", () => expect(cleanSearch("a,b)or(id.eq.1%")).not.toMatch(/[,()%]/));
});
describe("archivos", () => {
  const b = (s: string) => new TextEncoder().encode(s);
  it("decide por contenido, no por extensión", async () => { expect(await detectMime(b("%PDF-1.7\n"), "x.txt")).toBe("application/pdf"); expect(await detectMime(b("<html><script>"), "x.pdf")).toBeNull(); expect(await detectMime(b("MZ\0\0"), "x.txt")).toBeNull(); expect(await detectMime(b("a;b"), "x.csv")).toBe("text/csv"); });
  it("sanea nombres", () => { expect(safeName("../../etc/año 1.pdf")).toBe("_.._etc_ano_1.pdf"); expect(safeName("...")).toBe("archivo"); });
  it("trocea sin perder texto", () => { const t = "Palabra ".repeat(1000).trim(); const c = chunk(t); expect(Math.max(...c.map((x) => x.length))).toBeLessThanOrEqual(1200); expect(c.join("").replace(/\s/g, "")).toBe(t.replace(/\s/g, "")); });
});
describe("seguridad", () => {
  it("el enlace de baja no se puede manipular", () => { const t = unsubscribeToken("o", "email", "a@b.es"); expect(readUnsubscribeToken(t)).toEqual({ org: "o", channel: "email", address: "a@b.es" }); expect(readUnsubscribeToken(`${Buffer.from('["o","email","z@b.es"]').toString("base64url")}.${t.split(".")[1]}`)).toBeNull(); expect(readUnsubscribeToken("x")).toBeNull(); });
  it("las credenciales solo sirven a su organización", () => { const e = process.env; process.env = { ...e, SMTP_URL: "x", SMTP_FROM: "x", INTEGRATIONS_ORG_ID: "a" }; expect(providerReady("a", "email")).toBe(true); expect(providerReady("b", "email")).toBe(false); process.env = e; expect(Object.keys(PROVIDERS)).toContain("facturacion"); });
});
describe("herramientas del asistente", () => {
  const required = ["search_leads", "get_quote", "list_pending_quotes", "list_works", "get_work_status", "get_project_costs", "list_tasks", "search_documents", "generate_report", "draft_message", "draft_quote", "propose_task", "propose_automation"];
  it("están todas y con esquema estricto", () => { for (const n of required) expect(TOOLS[n], n).toBeDefined(); for (const t of TOOL_DEFS) { const s: any = t.input_schema; expect(t.strict).toBe(true); expect(s.additionalProperties).toBe(false); expect(s.required).toEqual(Object.keys(s.properties)); } });
  it("el esquema y la validación aceptan los mismos campos", () => { for (const [n, t] of Object.entries(TOOLS)) expect(Object.keys((t.schema as any).shape).sort(), n).toEqual(Object.keys(t.properties).sort()); });
  it("extrae enlaces solo de rutas internas", () => expect(linksIn({ a: [{ enlace: "/leads/1" }], enlace: "https://malo.test", contenido: "ver [x](/y)" })).toEqual(["/leads/1"]));
});
