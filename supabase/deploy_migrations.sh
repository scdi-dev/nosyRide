#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ALL_SQL="${SCRIPT_DIR}/nosyride_all_migrations.sql"

if [ ! -f "$ALL_SQL" ]; then
  echo "Erreur : fichier introuvable : $ALL_SQL" >&2
  exit 1
fi

echo "=== Déploiement des 14 migrations nosyRide ==="

if [ -n "${DATABASE_URL:-}" ]; then
  echo "Exécution directe via psql sur DATABASE_URL..."
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$ALL_SQL"
  echo "Succès : les 14 migrations ont été appliquées."
elif command -v supabase >/dev/null 2>&1; then
  echo "Exécution via Supabase CLI (supabase db push)..."
  supabase db push
  echo "Succès : les 14 migrations ont été appliquées."
else
  echo "Erreur : définissez DATABASE_URL (avec psql installé) ou installez le CLI Supabase." >&2
  echo "Sinon, ouvrez supabase/nosyride_all_migrations.sql et collez son contenu dans Supabase SQL Editor." >&2
  exit 1
fi
