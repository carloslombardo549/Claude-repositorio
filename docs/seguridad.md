# Seguridad

## Aislamiento y permisos

- Todas las tablas de negocio llevan `organization_id` y RLS. Las claves foráneas son compuestas (`organization_id`, `id`): no se puede enlazar un registro de otra empresa.
- Los permisos se leen de la base de datos en cada petición. Revocar a alguien surte efecto al instante, con la sesión abierta.
- Las conversaciones del asistente son privadas, también frente al administrador.
- Los archivos están en un depósito privado. Se sirven con enlaces de 60 segundos tras comprobar permisos. Quien reciba un enlace puede usarlo durante ese minuto.
- `SUPABASE_SERVICE_ROLE_KEY` se salta RLS. Solo la usa el servidor, para invitaciones, formulario público, webhooks, cola, subida de archivos y registro del asistente.

## Sesión y web

- Sin registro abierto. Invitaciones de un solo uso que caducan a los 7 días; solo se guarda su huella.
- Cookies `httpOnly` y `SameSite`, comprobación de origen en toda petición que modifica datos, CSP con nonce y sin marcos.
- Consultas parametrizadas. No hay SQL libre, tampoco para el asistente.
- Límite de intentos en acceso, formularios, webhooks y asistente.
- Los archivos se validan por contenido, no por extensión (máximo 20 MB). **No hay antivirus**: conviene añadirlo si se aceptan archivos de terceros.
- Las exportaciones CSV neutralizan fórmulas.

## Asistente

- Cada herramienta valida entrada, organización y permisos en el servidor.
- Documentos y textos externos se le entregan como datos. Aunque un texto malicioso lo engañase, no puede ejecutar nada: solo proponer, y una persona confirma viendo destinatario, contenido y consecuencias.
- Los enlaces externos de sus respuestas no son pulsables.
- El contenido consultado sale hacia Anthropic. Limita el permiso «Usar asistente» a quien proceda.

## Webhooks

`POST /api/webhooks/captacion/<clave>` con JSON y tres cabeceras: `X-Timestamp` (segundos), `X-Idempotency-Key` y `X-Signature` = HMAC-SHA256 en hexadecimal de `timestamp.cuerpo`. El secreto de cada formulario se muestra en su ficha. WhatsApp se verifica con la firma de Meta.

## Auditoría y conservación

- La auditoría no se puede modificar ni borrar desde la aplicación, ni con la clave de servicio. Quien administre PostgreSQL sí podría: restringe ese acceso.
- Los leads se pueden anonimizar uno a uno o automáticamente al cumplir el plazo configurado. Las copias conservan los datos hasta que caduquen: define su plazo.
- **Configuración** permite exportar todos los datos de la empresa. Los archivos se obtienen con la copia de seguridad.

## Qué cubren las pruebas

Un usuario de otra empresa y un visitante sin sesión intentan leer todas las tablas, modificar, borrar, crear, enlazar, llamar a funciones y descargar, firmar, subir o borrar archivos. También se prueban roles, escalada de permisos, revocación, auditoría y documentos restringidos. No se ha hecho una auditoría externa ni una prueba de intrusión.
