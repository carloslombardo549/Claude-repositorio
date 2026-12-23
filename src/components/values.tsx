import Link from "next/link";
import { date, datetime, eur, number, pct } from "@/lib/format";
import { RESOURCES, label, rowTitle, type Field } from "@/lib/resources/registry";
import { Badge, toneOf } from "./ui";

export function Value({ f, row, members, plain }: { f: Field; row: any; members: Map<string, string>; plain?: boolean }) {
  const v = row[f.name];
  if (v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length)) return <span className="text-muted">—</span>;
  switch (f.type) {
    case "money": return <span className="tabular-nums">{eur(v)}</span>;
    case "percent": return <span className="tabular-nums">{pct(v)}</span>;
    case "number": case "int": return <span className="tabular-nums">{number(v)}</span>;
    case "date": return <>{date(v)}</>;
    case "datetime": return <>{datetime(v)}</>;
    case "bool": return <>{v ? "Sí" : "No"}</>;
    case "tags": return <>{(v as string[]).join(", ")}</>;
    case "user": return <>{members.get(v) ?? "Usuario"}</>;
    case "select": return ["status", "severity", "score_label", "score_override"].includes(f.name) ? <Badge tone={toneOf(v)}>{label(f, v)}</Badge> : <>{label(f, v)}</>;
    case "relation": {
      const r = RESOURCES[f.resource!], rel = row[`${f.name}__r`];
      if (!rel) return <span className="text-muted">Sin acceso</span>;
      return plain ? <>{rowTitle(r, rel)}</> : <Link className="link" href={`/${r.slug}/${v}`}>{rowTitle(r, rel)}</Link>;
    }
    case "textarea": return <span className="whitespace-pre-wrap">{v}</span>;
    default: return <>{String(v)}</>;
  }
}
/** Valor en texto plano para CSV y PDF. Los importes van con coma decimal, sin símbolo. */
export function textValue(f: Field, row: any, members: Map<string, string>): string {
  const v = row[f.name];
  if (v === null || v === undefined || v === "") return "";
  if (["money", "percent", "number"].includes(f.type)) return String(v).replace(".", ",");
  if (f.type === "date") return date(v);
  if (f.type === "datetime") return datetime(v);
  if (f.type === "bool") return v ? "Sí" : "No";
  if (f.type === "tags") return (v as string[]).join(", ");
  if (f.type === "user") return members.get(v) ?? "";
  if (f.type === "select") return label(f, v);
  if (f.type === "relation") return row[`${f.name}__r`] ? rowTitle(RESOURCES[f.resource!], row[`${f.name}__r`]) : "";
  return String(v);
}
