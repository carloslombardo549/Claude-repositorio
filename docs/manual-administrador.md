# Manual de administrador

## Primeros pasos

1. **Configuración › Empresa:** revisa los datos fiscales y completa el correo, el logo, las condiciones y la vigencia. En **Servicios**, marca como verificados los que correspondan.
2. **Zonas de captación:** revisa Madrid y Sevilla y márcalas como confirmadas, o cámbialas.
3. **Reglas de clasificación** y **Fases del embudo:** ajústalas a tu forma de trabajar.
4. **Partidas y precios:** créalas o impórtalas y **aprueba** los precios. Cambiar un precio retira su aprobación.
5. Invita al equipo.

## Usuarios y roles

En **Configuración › Usuarios**, indica correo y rol. Se genera un enlace de un solo uso, válido 7 días: entrégalo por un medio seguro. **Revocar** corta el acceso al momento. Siempre debe quedar un administrador activo.

| Rol | Puede |
|---|---|
| Administrador | Todo |
| Comercial | CRM, mensajes y presupuestos. No valida presupuestos ni ve costes de obra o facturas |
| Jefe de obra | Obras, tareas, compras y costes. No ve leads ni facturas |
| Administración | Facturas, costes, compras, catálogo y documentos, incluidos los restringidos |
| Solo lectura | Consultar. No exporta ni usa el asistente |

Puedes cambiar los permisos de cada rol o crear otros. «Ver presupuestos» incluye su coste y margen.

## Captación

En **Formularios de captación** crea uno con el texto de privacidad que apruebe tu asesoría. Su ficha muestra la dirección pública y el secreto del webhook.

## Mensajes y campañas

1. Configura las claves en el servidor (ver [checklist](checklist-accesos.md)) y activa el canal en **Configuración**.
2. Las campañas requieren aprobación y solo incluyen a quien autorizó comunicaciones comerciales y no se ha dado de baja.
3. El límite diario se aplica a toda la empresa. Los emails comerciales incluyen enlace de baja.

Un envío fallido no se reintenta solo si pudo haber salido: compruébalo antes de repetirlo.

## Automatizaciones

Una regla une una situación (lead sin respuesta, factura por vencer, obra retrasada…) con una acción: crear tarea, preparar borrador o enviar mensaje. No actúa hasta que alguien con permiso la **activa**; si la cambias, hay que aprobarla de nuevo. Actúa una sola vez por registro. En **Ejecuciones** se ve cada resultado y se pueden reintentar los fallos.

## Asistente IA

Funciona cuando el servidor tiene `ANTHROPIC_API_KEY`. `ANTHROPIC_MODEL` cambia el modelo. Fija un límite de gasto en la cuenta de Anthropic. **Auditoría** muestra cada herramienta usada y cada propuesta confirmada, no el contenido de las conversaciones.

## Datos personales

- **Anonimizar** en la ficha del lead borra sus datos y conserva las estadísticas. No se puede deshacer.
- «Conservar leads perdidos» los anonimiza al cumplir el plazo. Vacío: nunca.
- **Exportar todos los datos** descarga la información de la empresa.

## Revisión mensual

Usuarios activos, ejecuciones fallidas, auditoría y una copia reciente guardada fuera del servidor.
