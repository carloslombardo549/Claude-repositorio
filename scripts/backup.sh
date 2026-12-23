#!/usr/bin/env bash
# Copia de la base de datos (public, auth, storage) y de los archivos, con sumas de comprobación.
# Uso: scripts/backup.sh [carpeta]   ·   Cífrala y guárdala fuera del servidor: contiene datos personales.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
out="${1:-backups}/$(date +%Y%m%d-%H%M%S)"
mkdir -p "$out"
docker compose exec -T db pg_dump -U supabase_admin -h 127.0.0.1 -Fc --no-owner -n public -n app -n auth -n storage -n supabase_migrations postgres > "$out/base.dump" 2>"$out/pg_dump.log" \
  || docker compose exec -T -u postgres db pg_dump -Fc --no-owner -n public -n app -n auth -n storage -n supabase_migrations postgres > "$out/base.dump"
docker compose exec -T storage tar -C /var/lib/storage -cf - . > "$out/archivos.tar"
rm -f "$out/pg_dump.log"
(cd "$out" && sha256sum base.dump archivos.tar > SHA256SUMS)
docker compose exec -T db pg_restore --list < "$out/base.dump" > /dev/null
echo "Copia verificada: $out"
