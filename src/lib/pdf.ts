import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { date, eur, number, pct } from "@/lib/format";
import type { Org } from "@/lib/auth";

const W = 595.28, H = 841.89, M = 48;
const INK = rgb(0.09, 0.13, 0.12), GREY = rgb(0.34, 0.39, 0.38), LINE = rgb(0.84, 0.87, 0.87);
const hex = (h: string) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
type Logo = { data: Uint8Array; mime: string } | null;
type Col = { x: number; w: number; right?: boolean };

/** Compositor mínimo: texto con ajuste de línea, tablas y salto de página con cabecera repetida. */
class Doc {
  page!: PDFPage; y = 0;
  private constructor(public pdf: PDFDocument, public f: PDFFont, public b: PDFFont, private accent: string, private foot: string) {}
  static async create(accent: string, title: string, foot: string) {
    const pdf = await PDFDocument.create();
    pdf.setTitle(title); pdf.setLanguage("es-ES");
    const d = new Doc(pdf, await pdf.embedFont(StandardFonts.Helvetica), await pdf.embedFont(StandardFonts.HelveticaBold), accent, foot);
    d.add(); return d;
  }
  add() { this.page = this.pdf.addPage([W, H]); this.y = H - M; }
  need(h: number, onBreak?: () => void) { if (this.y - h < M + 24) { this.add(); onBreak?.(); } }
  /** Las fuentes estándar solo cubren WinAnsi: lo que no exista se sustituye en vez de fallar. */
  clean(s: string) { return [...s.replace(/[\u00A0\u202F\u2009]/g, " ").replace(/\t/g, "  ").replace(/\r/g, "")].map((c) => { if (c === "\n") return c; try { this.f.encodeText(c); return c; } catch { return "?"; } }).join(""); }
  wrap(s: string, w: number, size: number, font = this.f): string[] {
    const out: string[] = [];
    for (const par of this.clean(s).split("\n")) {
      let line = "";
      for (let word of par.split(" ")) {
        while (font.widthOfTextAtSize(word, size) > w) { let n = word.length - 1; while (n > 1 && font.widthOfTextAtSize(word.slice(0, n), size) > w) n--; if (line) { out.push(line); line = ""; } out.push(word.slice(0, n)); word = word.slice(n); }
        const t = line ? `${line} ${word}` : word;
        if (font.widthOfTextAtSize(t, size) > w) { out.push(line); line = word; } else line = t;
      }
      out.push(line);
    }
    return out;
  }
  text(s: string, o: { x?: number; w?: number; size?: number; bold?: boolean; color?: any; right?: boolean; gap?: number } = {}) {
    const size = o.size ?? 9.5, font = o.bold ? this.b : this.f, x = o.x ?? M, w = o.w ?? W - M - x;
    for (const l of this.wrap(s, w, size, font)) {
      this.need(size * 1.4);
      this.y -= size * 1.35;
      this.page.drawText(l, { x: o.right ? x + w - font.widthOfTextAtSize(l, size) : x, y: this.y, size, font, color: o.color ?? INK });
    }
    this.y -= o.gap ?? 0;
  }
  rule(color = LINE, t = 0.7) { this.y -= 4; this.page.drawLine({ start: { x: M, y: this.y }, end: { x: W - M, y: this.y }, thickness: t, color }); this.y -= 4; }
  row(cols: Col[], cells: string[], o: { bold?: boolean; size?: number; color?: any; head?: () => void } = {}) {
    const size = o.size ?? 8.5, font = o.bold ? this.b : this.f, wrapped = cells.map((c, i) => this.wrap(c, cols[i].w - 6, size, font)), h = Math.max(...wrapped.map((l) => l.length)) * size * 1.35;
    this.need(Math.min(h, 600), o.head);
    const top = this.y;
    wrapped.forEach((ls, i) => ls.forEach((l, n) => this.page.drawText(l, { x: cols[i].right ? cols[i].x + cols[i].w - font.widthOfTextAtSize(l, size) : cols[i].x, y: top - size * 1.35 * (n + 1), size, font, color: o.color ?? INK })));
    this.y = top - h - 3;
  }
  table(cols: (Col & { h: string })[], rows: string[][]) {
    const head = () => { this.row(cols, cols.map((c) => c.h), { bold: true, color: GREY }); this.rule(hex(this.accent), 1); };
    this.need(50); head();
    for (const r of rows) this.row(cols, r, { head });
    this.y -= 6;
  }
  async header(org: Org, title: string, sub: string, logo: Logo) {
    const top = this.y;
    if (logo && (logo.mime === "image/png" || logo.mime === "image/jpeg")) {
      const img = logo.mime === "image/png" ? await this.pdf.embedPng(logo.data) : await this.pdf.embedJpg(logo.data), s = Math.min(150 / img.width, 44 / img.height, 1);
      this.page.drawImage(img, { x: M, y: top - img.height * s, width: img.width * s, height: img.height * s }); this.y = top - img.height * s - 4;
    }
    this.text(org.legal_name || org.name, { bold: true, size: 11, w: 250 });
    for (const l of [org.tax_id && `NIF ${org.tax_id}`, [org.address, org.postal_code, org.city].filter(Boolean).join(", "), [org.phone, org.email].filter(Boolean).join(" · "), org.website]) if (l) this.text(l, { size: 8.5, color: GREY, w: 250 });
    const left = this.y; this.y = top;
    this.text(title, { x: 310, bold: true, size: 17, right: true, color: hex(this.accent) }); this.text(sub, { x: 310, size: 9, right: true, color: GREY });
    this.y = Math.min(left, this.y) - 6; this.rule(hex(this.accent), 1.4); this.y -= 6;
  }
  async end() {
    const pages = this.pdf.getPages();
    pages.forEach((p, i) => { p.drawText(this.clean(this.foot).slice(0, 110), { x: M, y: 28, size: 7.5, font: this.f, color: GREY }); const t = `Página ${i + 1} de ${pages.length}`; p.drawText(t, { x: W - M - this.f.widthOfTextAtSize(t, 7.5), y: 28, size: 7.5, font: this.f, color: GREY }); });
    return this.pdf.save();
  }
}
/** Propuesta comercial. No incluye costes ni márgenes: son internos. */
export async function quotePdf(org: Org, q: any, v: any, lines: any[], logo: Logo): Promise<Uint8Array> {
  const official = ["validado", "enviado", "aceptado", "rechazado", "caducado"].includes(q.status) && q.approved_version_id === v.id;
  const d = await Doc.create(org.brand_color, `${q.code} v${v.version}`, `${q.code} v${v.version} · ${org.legal_name || org.name}`);
  await d.header(org, "Presupuesto", `${q.code} · versión ${v.version}`, logo);
  if (!official) d.text("BORRADOR SIN VALIDAR: no constituye oferta.", { bold: true, size: 10, color: rgb(0.64, 0.16, 0.13), gap: 6 });
  const c = q.customer;
  if (c) { d.text("Cliente", { size: 8.5, color: GREY }); d.text([c.name, c.tax_id && `NIF ${c.tax_id}`].filter(Boolean).join(" · "), { bold: true }); if (c.address || c.city) d.text([c.address, c.postal_code, c.city].filter(Boolean).join(", ")); }
  d.text(q.title, { bold: true, size: 12.5 }); if (q.site_address) d.text(`Dirección de la obra: ${q.site_address}`);
  d.text(`Fecha: ${date(v.created_at)}${v.valid_until ? ` · Válido hasta: ${date(v.valid_until)}` : ""}`, { color: GREY, gap: 8 });
  const cols = [{ x: M, w: 232, h: "Descripción" }, { x: 282, w: 50, right: true, h: "Cantidad" }, { x: 338, w: 28, h: "Ud." }, { x: 366, w: 66, right: true, h: "Precio" }, { x: 434, w: 38, right: true, h: "Dto." }, { x: 474, w: 73, right: true, h: "Importe" }];
  for (const ch of [...new Set(lines.map((l) => l.chapter ?? ""))]) {
    d.need(70); if (ch) d.text(ch, { bold: true, size: 10.5, gap: 2 });
    d.table(cols, lines.filter((l) => (l.chapter ?? "") === ch).map((l) => [l.description, l.quantity === null ? "Pendiente" : number(l.quantity), l.unit, l.unit_price === null ? "Pendiente" : eur(l.unit_price), Number(l.discount_pct) ? pct(l.discount_pct) : "", l.unit_price === null || l.quantity === null ? "Pendiente" : eur(l.net)]));
  }
  d.need(110); d.rule();
  const tot = [{ x: 330, w: 130, right: true }, { x: 462, w: 85, right: true }];
  if (Number(v.discount_amount)) { d.row(tot, ["Suma de partidas", eur(v.subtotal)]); d.row(tot, [`Descuento (${pct(v.discount_pct)})`, `-${eur(v.discount_amount)}`]); }
  d.row(tot, ["Base imponible", eur(v.tax_base)]);
  for (const t of v.tax_breakdown) d.row(tot, [t.tipo === null ? "Impuesto pendiente" : `Impuesto ${pct(t.tipo)} s/ ${eur(t.base)}`, t.tipo === null ? "—" : eur(t.cuota)]);
  d.row(tot, ["Total", eur(v.total)], { bold: true, size: 11 }); d.y -= 10;
  if (v.terms) { d.need(60); d.text("Condiciones", { bold: true, size: 10.5, gap: 2 }); d.text(v.terms, { size: 8.5 }); }
  return d.end();
}
export type ReportBlock = { title: string; text?: string; columns?: string[]; rows?: string[][] };
export async function reportPdf(org: Org, title: string, sub: string, blocks: ReportBlock[], logo: Logo): Promise<Uint8Array> {
  const d = await Doc.create(org.brand_color, title, `${title} · ${org.name}`);
  await d.header(org, title, sub, logo);
  for (const b of blocks) {
    d.need(60); d.text(b.title, { bold: true, size: 11.5, gap: 3 }); if (b.text) d.text(b.text, { color: GREY, gap: 4 });
    if (b.columns && b.rows?.length) { const n = b.columns.length, first = n > 2 ? 0.34 : 0.6, tw = W - 2 * M, w = (tw * (1 - first)) / (n - 1); d.table(b.columns.map((h, i) => ({ h, x: M + (i ? tw * first + w * (i - 1) : 0), w: (i ? w : tw * first) - 4, right: i > 0 })), b.rows); }
    else if (b.columns) d.text("Sin registros.", { color: GREY });
    d.y -= 8;
  }
  return d.end();
}
export const pdfResponse = (name: string, bytes: Uint8Array) => new Response(Buffer.from(bytes), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${name}"`, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
