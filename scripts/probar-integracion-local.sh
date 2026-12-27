#!/usr/bin/env bash
# Corre la prueba de integración contra el Supabase local (requiere Docker y `npx supabase start`).
# Las llaves locales de Supabase son las de demostración del CLI, no son secretos reales.
set -euo pipefail
cd "$(dirname "$0")/.."
eval "$(npx supabase status -o env | sed 's/^/export /')"
export SUPABASE_URL="$API_URL"
export SUPABASE_SECRET_KEY="$SECRET_KEY"
export SUPABASE_PUBLISHABLE_KEY="$PUBLISHABLE_KEY"
export ESID_CLAVE_MAESTRA="$(node -e "console.log(require('crypto').randomBytes(128).toString('hex'))")"
export ESID_SECRETO_PRESESION="$(node -e "console.log(require('crypto').randomBytes(64).toString('hex'))")"
export SITIO_URL="http://localhost:8888"
npx vitest run pruebas/integracion
