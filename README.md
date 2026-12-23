# Sergio Impulsa | Gestión integral

ERP y CRM privado para empresas de reformas, con un asistente IA que consulta datos autorizados y propone acciones. Es multiusuario y multiorganización: cada organización solo ve sus datos.

**Estado:** funciona y está probado en local. **No está listo para producción**: faltan el servidor, las credenciales y las confirmaciones de [docs/checklist-accesos.md](docs/checklist-accesos.md).

## Arranque local

Requisitos: Node 22 o superior y Docker.

```bash
npm ci
npm run stack:env
npm run stack:up
npm run db:migrate
npm run db:bootstrap -- --email tu@correo.es
npm run dev
```

`db:bootstrap` imprime un enlace de invitación. Ábrelo y elige tu contraseña. El correo local se ve en http://127.0.0.1:54324.

Datos de demostración (opcionales y ficticios, en una organización aparte):

```bash
ALLOW_DEMO=1 npm run db:seed-demo -- --email otra@correo.es
```

## Documentación

| Documento | Para |
|---|---|
| [Manual de usuario](docs/manual-usuario.md) | Todo el equipo |
| [Manual de administrador](docs/manual-administrador.md) | Quien configura la empresa y los permisos |
| [Checklist de accesos](docs/checklist-accesos.md) | Lo que debe aportar o confirmar la empresa |
| [Despliegue y copias](docs/despliegue.md) | Quien opera el servidor |
| [Modelo de datos](docs/modelo-datos.md) | Desarrollo |
| [Seguridad](docs/seguridad.md) | Desarrollo y responsable de datos |

## Arquitectura

Next.js 16 (App Router, TypeScript) → Supabase (PostgreSQL 17, autenticación, API REST y archivos). Un worker procesa la cola guardada en PostgreSQL. El navegador solo habla con la aplicación; la única excepción son las descargas con enlace firmado de 60 segundos.

- `supabase/migrations`: tablas, permisos por fila (RLS) y reglas de negocio.
- `src/lib/resources/registry.ts`: definición de cada ficha (campos, filtros, permisos).
- `src/lib/ai`: herramientas y bucle del asistente.
- `src/app`: páginas y API. `scripts`: alta, demo, copias y worker.

## Decisiones

- **Las reglas viven en la base de datos.** Permisos, estados de presupuesto, totales y costes se aplican aunque se llame a la API sin pasar por la interfaz.
- **Dinero en `NUMERIC`.** Los totales los calcula PostgreSQL. Margen = (base imponible − coste) ÷ base imponible.
- **Cola en PostgreSQL**, no n8n: un servicio menos y mismas garantías. n8n puede conectarse por webhooks firmados.
- **El asistente no escribe.** Crea propuestas; al confirmarlas se vuelven a comprobar los permisos de quien confirma.
- **Una credencial, una organización.** Email y WhatsApp solo funcionan para `INTEGRATIONS_ORG_ID`.
- **Datos de la empresa.** El alta carga lo publicado en sergioimpulsa.com el 23/12/2026 (NIF, domicilio, teléfono, color y cinco servicios, estos «sin verificar») y las zonas del encargo: Madrid (35.000 €) y Sevilla (25.000 €), «sin confirmar». Son un criterio de captación, no la cobertura. Todo es editable.
- **Logo pendiente.** El de la web lleva el nombre en blanco y no se lee en los PDF. Hace falta una versión para fondo claro; hasta entonces se muestra el nombre.
- **Código anterior retirado.** El repositorio contenía una demo de otra empresa («ACAI»), sin servidor y con datos ficticios. Sigue en el historial de Git (`98aec69`).

## Límites

- **Sin probar contra servicios reales:** API de Claude, email SMTP, WhatsApp y Voyage. Las pruebas del asistente usan un simulador local.
- **Sin implementar:** sincronización de calendario (hay descarga `.ics`), almacenamiento externo y conexión con facturación o CRM. Constan como «No conectado».
- Las facturas son un **registro**: la aplicación no emite facturas fiscales, no paga y no presenta declaraciones.
- El inventario es básico, no contable. El margen de obra es provisional, no un beneficio contable.
- El OCR y la extracción de campos necesitan la API de Claude. Sin Voyage, la búsqueda en documentos es solo textual.
- La API de Claude se contrata aparte: una suscripción de Claude no la incluye.

## Comprobaciones

```bash
npm run lint
```
```bash
npm run typecheck
```
```bash
npm test
```
```bash
npm run test:integration
```
```bash
npm run build
```
```bash
npm run test:e2e
```

`test:integration` y `test:e2e` necesitan la pila local y crean datos de prueba en ella; se niegan a ejecutarse contra un servidor que no sea local. `test:e2e` necesita además `build` y Chromium (`npx playwright install chromium`).
