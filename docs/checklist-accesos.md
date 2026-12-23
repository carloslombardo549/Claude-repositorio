# Checklist de accesos y confirmaciones

La empresa es propietaria de todas las cuentas. No envíes contraseñas: invita a quien instale, usa OAuth o crea claves restringidas. Las claves se escriben en el servidor, nunca en Git, en el correo ni en el chat.

## Imprescindible para salir a producción

- [ ] Servidor o cuenta de alojamiento en la UE, con acceso para quien instale
- [ ] Dominio o subdominio y acceso a su DNS
- [ ] Correo SMTP para recuperar contraseñas
- [ ] Lugar externo y cifrado para las copias
- [ ] Correo de la primera persona administradora
- [ ] Lista de usuarios con su rol
- [ ] Una restauración ensayada en el servidor definitivo

## Datos que debe confirmar la empresa

- [ ] NIF, domicilio, teléfono y color, tomados de su web
- [ ] Correo de contacto para los presupuestos
- [ ] Logo para fondo claro, en PNG o JPG: el de la web lleva el nombre en blanco
- [ ] Los cinco servicios tomados de su web y en qué ciudades se prestan (anuncia también Córdoba, Castellón y Barcelona)
- [ ] Zonas de captación: Madrid 35.000 € y Sevilla 25.000 € son solo la propuesta del encargo
- [ ] Reglas y puntos de clasificación de leads
- [ ] Partidas y tarifas, con quién puede aprobarlas
- [ ] Tipos de impuesto, con la asesoría
- [ ] Condiciones y vigencia de los presupuestos
- [ ] Quién valida presupuestos y quién aprueba automatizaciones

## Opcional, por integración

| Integración | Qué hace falta |
|---|---|
| Asistente IA | Cuenta de la API de Anthropic con facturación, clave propia y límite de gasto. No vale una suscripción de Claude. El modelo por defecto exige 30 días de retención de datos en Anthropic |
| Búsqueda semántica | Clave de Voyage AI |
| Email | Servidor SMTP, remitente autorizado, SPF, DKIM y DMARC |
| WhatsApp Business | Empresa verificada en Meta, número, identificador, token de usuario de sistema, secreto de la app y plantillas aprobadas |
| Captación externa / n8n | Dirección del sistema que enviará solicitudes |
| Calendario, almacenamiento, facturación | Nombre del programa. Aún no están desarrolladas |

Tras añadir claves, indica también `INTEGRATIONS_ORG_ID`, activa el canal en **Configuración** y haz una prueba con una dirección propia.

## Protección de datos, con asesoría

- [ ] Texto de privacidad del formulario público
- [ ] Contratos de encargado de tratamiento con cada proveedor (alojamiento, correo, Anthropic, Voyage, Meta) y transferencias internacionales
- [ ] Plazos de conservación
- [ ] Base legal de las comunicaciones comerciales
- [ ] Decisión sobre qué documentos se pueden procesar con IA
