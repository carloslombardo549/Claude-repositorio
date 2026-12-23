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
    // Datos del encargo y de la web pública (aviso legal, servicios y color), consultada el 23/12/2026.
    // Tarifas, correo y logo quedan vacíos: no están publicados de forma utilizable.
    await must(db.from("organizations").update({ tax_id: "B05733845", address: "Calle Mesonero Romanos, 14", postal_code: "41006", city: "Sevilla", province: "Sevilla", phone: "664 63 79 39", brand_color: "#0e1c39", website: "https://sergioimpulsa.com", registered_activities: ["Construcción residencial", "Construcción no residencial", "Actividades de construcción relacionadas"] }).eq("id", org), "Datos");
    const notes = "Propuesta del encargo, pendiente de confirmar. Es un criterio de captación, no la cobertura comercial.";
    await must(db.from("capture_zones").insert([{ organization_id: org, name: "Madrid", province: "Madrid", min_budget: "35000", confirmed: false, notes }, { organization_id: org, name: "Sevilla", province: "Sevilla", min_budget: "25000", confirmed: false, notes }]), "Zonas");
    // La disponibilidad por ciudad es la que anuncia la web; la empresa debe confirmarla (verified = false).
    const services = [
      ["Reformas integrales", "Viviendas, locales y espacios profesionales: redistribución, instalaciones, revestimientos y acabados.", "Sevilla y Madrid"],
      ["Pequeñas reformas", "Intervenciones puntuales: baños, cocinas, pavimentos o elementos interiores.", "Córdoba y Castellón"],
      ["Trabajos verticales", "Mantenimiento y rehabilitación de fachadas, patios interiores y zonas de difícil acceso.", "Sevilla y Madrid"],
      ["Pintura y acabados", "Preparación, pintura y acabados de superficies interiores y exteriores.", "Sevilla"],
      ["Carpintería", "Instalación, renovación y adaptación de puertas, armarios, revestimientos y elementos interiores.", "Sevilla"],
    ];
    await must(db.from("services").insert(services.map(([name, text, cities]) => ({ organization_id: org, name, description: `${text} Disponibilidad inicial según la web: ${cities}.`, verified: false }))), "Servicios");
  }
}
console.log(`Organización: ${name} (${org})\nEnlace de invitación para ${a.email} (caduca en 7 días, un solo uso):\n${await inviteLink(db, org, a.email, role)}`);
