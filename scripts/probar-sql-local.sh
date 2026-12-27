#!/usr/bin/env bash
# Corre las migraciones y las pruebas SQL en un Postgres local limpio.
# Uso: PGHOST=/tmp/pg PGPORT=54329 PGUSER=postgres scripts/probar-sql-local.sh
set -euo pipefail
cd "$(dirname "$0")/.."
BD=esid_pruebas
dropdb --if-exists "$BD" && createdb "$BD"
for f in pruebas/sql/00_simular_supabase.sql supabase/migrations/000*.sql pruebas/sql/10_pruebas_etapa1.sql; do
  psql -q -v ON_ERROR_STOP=1 -d "$BD" -f "$f"
done
