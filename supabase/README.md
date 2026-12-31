# Supabase — NosyRide (Production)

Ce dossier contient le schéma PostgreSQL complet de production (19 migrations versionnées, ou fichier consolidé `supabase/nosyride_all_migrations.sql`) et l'Edge Function `payment-webhook`.

## Déploiement en production

1. Lier votre projet Supabase :
   ```bash
   supabase link --project-ref <VOTRE_PROJECT_REF>
   ```
2. Appliquer les 19 migrations (jusqu’à `20261231000019_fleet_workflow_live_map.sql`, ou exécuter `supabase/nosyride_all_migrations.sql` dans SQL Editor) :
   ```bash
   supabase db push
   ```
3. Configurer le secret webhook et déployer la fonction :
   ```bash
   supabase secrets set PAYMENT_WEBHOOK_SECRET="<SECRET_ALEATOIRE_LONG>"
   supabase functions deploy payment-webhook --no-verify-jwt
   ```
4. Configurer les variables d’environnement de l’application web :
   - `SUPABASE_URL`
   - `SUPABASE_PUBLISHABLE_KEY` (clé publique `sb_publishable_...`)
5. Configurer votre agrégateur de paiement (MVola / Orange Money / Airtel Money / Carte) pour appeler :
   - `POST https://<VOTRE_PROJECT_REF>.supabase.co/functions/v1/payment-webhook`
   - Header : `x-webhook-secret: <PAYMENT_WEBHOOK_SECRET>`
   - Body JSON : `{ "provider_reference": "NR-...", "status": "captured", "org_id": "..." }`
6. Ne pas exécuter `supabase/seed.sql` en production.
