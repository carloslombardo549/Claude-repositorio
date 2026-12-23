# Despliegue y copias

## Opción A: servidor propio con Docker Compose

Necesitas un servidor Linux con Docker, un dominio que apunte a él y los puertos 80 y 443 abiertos.

1. Clona el repositorio y genera los secretos:

   ```bash
   npm run stack:env
   ```

2. Edita `.env`:

   | Variable | Valor |
   |---|---|
   | `APP_URL` y `SUPABASE_PUBLIC_URL` | `https://tu-dominio` |
   | `APP_DOMAIN` | `tu-dominio` |
   | `CADDYFILE` | `Caddyfile.prod` |
   | `HTTP_BIND` / `HTTPS_BIND` | `80` / `443` |
   | `TRUST_PROXY` | `1` |
   | `AUTH_SMTP_*` | Correo para recuperar contraseñas |

   El resto está explicado en `.env.example`. Usa secretos distintos de los de desarrollo.

3. Arranca. Las migraciones se aplican solas antes que la aplicación:

   ```bash
   docker compose --profile prod up -d --build
   ```

4. Crea la empresa y la primera invitación. Desde el servidor, con Node 22 y `npm ci`:

   ```bash
   npm run db:bootstrap -- --email admin@empresa.es
   ```

5. Comprueba que responde `{"estado":"ok"}`:

   ```bash
   curl https://tu-dominio/api/health
   ```

Caddy obtiene y renueva el certificado HTTPS. La base de datos y la pasarela interna solo escuchan en `127.0.0.1`: no las publiques. Mailpit es para desarrollo; en producción configura `AUTH_SMTP_*`.

Si tu red usa un proxy con certificado propio, construye la imagen así:

```bash
docker build --secret id=ca,src=ca.crt -t sergio-impulsa-app .
```

## Opción B: Supabase en la nube

Crea un proyecto en una región de la UE y desactiva el registro abierto. Rellena `SUPABASE_URL`, `SUPABASE_PUBLIC_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` y `DATABASE_URL`, y ejecuta `npm run db:migrate`. Despliega la imagen Docker en cualquier plataforma de contenedores y ejecuta el worker (`node scripts/worker.mjs`), o un cron que llame a `POST /api/internal/jobs` con `Authorization: Bearer $WORKER_SECRET`. Esta opción no se ha probado; pruébala antes con un proyecto vacío. Los scripts de copia son solo para la opción A.

## Actualizar

Haz una copia, descarga la versión nueva y repite el paso 3. Las migraciones van en una transacción cada una y no se repiten. No edites una migración ya aplicada: añade otra.

## Registros y vigilancia

```bash
docker compose --profile prod logs -f app worker
```

Los registros rotan (5 archivos de 10 MB) y no incluyen datos personales, contenidos ni claves. Vigila `/api/health` desde fuera. Los trabajos fallidos se ven en **Sistema › Ejecuciones**.

## Copias

```bash
scripts/backup.sh
```

Crea en `backups/` la base de datos, los archivos y sus sumas SHA-256. Contiene datos personales: cífrala y guárdala fuera del servidor. Programa una diaria:

```
30 2 * * * cd /ruta/al/repositorio && scripts/backup.sh /ruta/copias
```

La copia **no** incluye `.env`. Guarda los secretos aparte: sin `APP_SECRET` y `WEBHOOK_SECRET` dejan de valer los enlaces de baja y los webhooks ya entregados.

## Restaurar

En una instalación nueva, con la misma versión de la aplicación y sin haber creado ninguna empresa:

```bash
npm run stack:up
```
```bash
npm run db:migrate
```
```bash
scripts/restore.sh backups/AAAAMMDD-HHMMSS
```
```bash
CONFIRMAR=si scripts/restore.sh backups/AAAAMMDD-HHMMSS
```

La primera llamada solo comprueba. El script se niega si la copia está alterada, si el destino tiene datos o si la versión no coincide. Después arranca la aplicación.

El ciclo completo se probó en local comparando fila a fila y archivo a archivo. Ensaya una restauración cada trimestre.
