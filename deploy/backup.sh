#!/usr/bin/env bash
# Copia de seguridad de la base de Mongui. Uso: sudo -u postgres /opt/mongui/backup.sh
# Guarda un volcado comprimido con fecha y conserva los ultimos 14. Copiar tambien fuera de la maquina.
set -euo pipefail
DB="${MONGUI_DB:-mongui}"
DIR="${MONGUI_BACKUP_DIR:-/var/backups/mongui}"
mkdir -p "$DIR"
FILE="$DIR/${DB}_$(date +%Y%m%d_%H%M%S).dump"
pg_dump -Fc "$DB" -f "$FILE"
# Rotates only its own files: predeploy_*.dump belong to deploy/remote-install.sh.
ls -1t "$DIR"/"${DB}"_*.dump | tail -n +15 | xargs -r rm --
echo "OK: $FILE"
