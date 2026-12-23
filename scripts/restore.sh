#!/usr/bin/env bash
# Restaura una copia de scripts/backup.sh en una pila VACÍA y ya migrada (stack:up + db:migrate).
# Uso: CONFIRMAR=si scripts/restore.sh backups/AAAAMMDD-HHMMSS
set -euo pipefail
src="$(cd "${1:?Indica la carpeta de la copia}" && pwd)"
cd "$(dirname "$0")/.."
(cd "$src" && sha256sum -c SHA256SUMS)
sql() { docker compose exec -T db psql -U supabase_admin -h 127.0.0.1 -v ON_ERROR_STOP=1 -At "$@" postgres; }
n=$(sql -c "select (select count(*) from public.organizations) + (select count(*) from auth.users)")
[ "$n" = "0" ] || { echo "La base de datos de destino no está vacía: restaura en una instalación nueva." >&2; exit 1; }
have=$(sql -c "select coalesce(max(version),'') from supabase_migrations.schema_migrations")
want=$(docker compose exec -T db pg_restore -f - --data-only -n supabase_migrations < "$src/base.dump" | grep -oE '^[0-9]{14}' | sort | tail -1)
[ "$have" = "$want" ] || { echo "La copia es de la migración $want y el destino está en $have: usa la misma versión de la aplicación." >&2; exit 1; }
[ "${CONFIRMAR:-}" = "si" ] || { echo "Comprobaciones correctas. Repite con CONFIRMAR=si para restaurar."; exit 0; }
# Solo datos. Las tablas internas que rellena cada servicio al arrancar no se tocan.
docker compose exec -T db pg_restore --list < "$src/base.dump" | grep -E ' (TABLE DATA|SEQUENCE SET) (public|auth|storage) ' \
  | grep -vE ' (auth schema_migrations|storage migrations|storage buckets) ' > /tmp/restore-$$.list
docker compose cp /tmp/restore-$$.list db:/tmp/restore.list >/dev/null; rm -f /tmp/restore-$$.list
docker compose exec -T db pg_restore -U supabase_admin -h 127.0.0.1 -d postgres --data-only --disable-triggers --single-transaction --exit-on-error -L /tmp/restore.list < "$src/base.dump"
docker compose exec -T storage tar -C /var/lib/storage -xf - < "$src/archivos.tar"
echo "Restaurado: $(sql -c "select count(*) from public.organizations") organizaciones, $(sql -c "select count(*) from auth.users") usuarios, $(sql -c "select count(*) from storage.objects") archivos."
