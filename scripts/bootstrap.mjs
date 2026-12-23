// Alta de una organización y de su primer administrador. No pide ni genera contraseñas: imprime un enlace de invitación.
// Uso: npm run db:bootstrap -- --email admin@empresa.es [--nombre "Otra empresa"]
import { parseArgs } from "node:util";
import { admin, inviteLink, must } from "./lib.mjs";

const { values: a } = parseArgs({ options: { email: { type: "string" }, nombre: { type: "string" } } });
if (!a.email?.includes("@")) { console.error("Indica --email con la dirección del primer administrador."); process.exit(1); }
const db = admin(), name = a.nombre ?? "Sergio Impulsa", own = !a.nombre;
let org, role;
const found = await must(db.from("organizations").select("id").eq("name", name).eq("is_demo", false), "Consulta");
if (found.length) {
  org = found[0].id;
  role = (await must(db.from("roles").select("id").eq("organization_id", org).eq("key", "administrador").single(), "Rol")).id;
  console.log("La organización ya existe: se crea solo una invitación nueva.");
} else {
  const r = await must(db.rpc("bootstrap_organization", { p_name: name, p_legal: own ? "SERGIO IMPULSA, S.L." : null }), "Alta");
  org = r.organization_id; role = r.admin_role_id;
  if (own) {
    // Solo datos facilitados en el encargo. Servicios, tarifas, contacto y logo quedan vacíos para que los complete la empresa.
    await must(db.from("organizations").update({ city: "Sevilla", province: "Sevilla", website: "https://sergioimpulsa.com", registered_activities: ["Construcción residencial", "Construcción no residencial", "Actividades de construcción relacionadas"] }).eq("id", org), "Datos");
    const notes = "Propuesta del encargo, pendiente de confirmar. Es un criterio de captación, no la cobertura comercial.";
    await must(db.from("capture_zones").insert([{ organization_id: org, name: "Madrid", province: "Madrid", min_budget: "35000", confirmed: false, notes }, { organization_id: org, name: "Sevilla", province: "Sevilla", min_budget: "25000", confirmed: false, notes }]), "Zonas");
  }
}
console.log(`Organización: ${name} (${org})\nEnlace de invitación para ${a.email} (caduca en 7 días, un solo uso):\n${await inviteLink(db, org, a.email, role)}`);
