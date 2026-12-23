/** Traduce errores de Postgres/PostgREST a mensajes útiles sin filtrar detalles internos. */
export function dbError(e: { code?: string; message?: string; details?: string | null } | null | undefined): string {
  if (!e) return "Error desconocido";
  const msg = e.message ?? "";
  if (e.code === "P0001") return msg;
  if (e.code === "42501") return /row-level|permission denied/.test(msg) ? "No tienes permiso para esta operación." : msg;
  if (e.code === "23505") return "Ya existe un registro con esos datos únicos (código, número o clave).";
  if (e.code === "23503") return /still referenced|is still/.test(`${msg} ${e.details}`) ? "No se puede eliminar: hay otros registros vinculados." : "El registro vinculado no existe o no pertenece a tu organización.";
  if (e.code === "23514") {
    if (/score_override/.test(msg)) return "Indica el motivo de la corrección manual.";
    if (/resol/.test(msg) || /incidents/.test(msg)) return "Describe la resolución antes de cerrar la incidencia.";
    if (/price_items/.test(msg)) return "Una partida aprobada debe tener precio.";
    return "Algún valor no cumple las reglas: revisa importes, porcentajes y que las fechas de fin sean posteriores a las de inicio.";
  }
  if (e.code === "23502") return "Falta un campo obligatorio.";
  if (e.code?.startsWith("22")) return "Algún valor tiene un formato no válido.";
  console.error("db_error", { code: e.code });
  return "No se pudo completar la operación. Inténtalo de nuevo.";
}
