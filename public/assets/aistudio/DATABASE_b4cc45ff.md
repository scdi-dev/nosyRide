# Base de données

Base PostgreSQL Supabase, construite par **13 migrations** idempotentes dans `supabase/migrations/` (exécutées dans l'ordre chronologique par `supabase db reset` / `supabase db push`), complétées par un seed de développement `supabase/seed.sql`.

## Migrations

| Fichier | Contenu |
|---|---|
| `20261228000001_iam.sql` | `organizations`, `profiles`, `roles`, `permissions`, `role_permissions`, `organization_members`, `audit_logs` ; fonction `update_updated_at_column()` et triggers `updated_at`. |
| `20261228000002_fleet.sql` | `vehicle_categories`, `vehicles`, `drivers`, `driver_vehicle_assignments` (un véhicule / un chauffeur actif à la fois). |
| `20261228000003_bookings.sql` | `bookings`, `booking_offers`, `booking_status_history`, `booking_messages`, `booking_ratings`. |
| `20261228000004_finance.sql` | `pricing_rules` (versionnées par `valid_from`/`valid_to`), `payment_intents`, `transactions`, `platform_settings` ; triggers append-only (`block_modifications`) sur `transactions` et `audit_logs`. |
| `20261228000005_gps.sql` | `driver_locations` (position live), `gps_traces` (partitionnée par mois, partition par défaut), `gps_deduplication_log`. |
| `20261228000006_security_rls.sql` | Fonctions d'aide (`is_any_admin`, `is_admin_of_org`, `is_org_driver`, `is_booking_participant`, `can_view_profile`…), activation RLS sur toutes les tables, politiques, privilèges SQL, triggers (protection champs profil, historique statuts, audit). |
| `20261228000007_finance_functions.sql` | `get_main_org_id`, `get_commission_rate`, `_capture_payment_intent`, `process_payment_webhook`, `initiate_payment`, `confirm_payment_demo`, `record_refund`. |
| `20261228000008_booking_functions.sql` | `haversine_km`, `estimate_price`, `create_booking_request`, `get_available_bookings`, `accept_booking`, `reject_booking_offer`, `update_booking_status`, `submit_rating`, `get_booking_details`, `get_my_bookings`, `set_driver_availability`, `update_driver_location`, `nearby_vehicles`, `get_driver_profile`, `get_driver_stats`, `become_driver`, `update_driver_profile`, `ingest_gps_point`. |
| `20261228000009_admin_functions.sql` | `admin_get_users`, `admin_set_user_status`, `admin_get_drivers`, `admin_set_driver_status`, `admin_get_bookings`, `admin_get_payments`, `admin_get_stats`, `admin_update_commission`. |
| `20261228000010_iam_triggers.sql` | `handle_new_user` (trigger sur `auth.users` : profil + adhésion CLIENT), rattrapage des comptes existants, `get_my_context`. |
| `20261228000011_seed_system.sql` | Données système : organisation NosyRide (Nosy Be), rôles, permissions, catégories (Standard, Confort, Van), grille tarifaire MGA, commission 10 %. |
| `20261228000012_storage_realtime.sql` | Bucket public `avatars` (2 Mo, JPG/PNG/WebP) + politiques Storage ; `replica identity full` et ajout des tables à la publication `supabase_realtime`. |
| `20261228000013_estimate_price_categories.sql` | Redéfinition de `estimate_price` : sans filtre de catégorie, retourne une ligne par catégorie active (prix et détail du calcul pour chaque véhicule) ; avec `p_category_id`, une seule ligne. Même signature et mêmes droits (`anon`, `authenticated`). |

## Tables principales

### IAM
- **organizations** : `id`, `name`, `country_code` (`MG`), `status`, `timezone`, `settings` (JSON : devise MGA, centre Nosy Be).
- **profiles** : extension de `auth.users` (`id` = `auth.users.id`), `email`, `first_name`, `last_name`, `phone`, `status` (`active`/`deactivated`), `avatar_url`.
- **roles** / **permissions** / **role_permissions** : RBAC (`SUPER_ADMIN`, `ADMIN`, `DRIVER`, `CLIENT`).
- **organization_members** : `org_id`, `user_id`, `role_id`, `status` (`active`/`invited`/`revoked`). Un utilisateur peut cumuler plusieurs adhésions ; `get_my_context` retient le rôle le plus élevé.
- **audit_logs** : journal append-only des changements sur `bookings`, `drivers`, `payment_intents`, `organization_members`.

### Flotte
- **vehicle_categories** : `code` (`STANDARD`, `COMFORT`, `VAN`), `label`, `base_capacity`, `is_active`.
- **vehicles** : `org_id`, `category_id`, `plate_number` (unique par organisation), `brand`, `model`, `color`, `status` (`active`/`maintenance`/`inactive`).
- **drivers** : `id` = `profiles.id`, `license_number`, `rating` (0–5, défaut 5), `rating_count`, `status` (`online`/`offline`/`busy`/`suspended`), `is_verified`.
- **driver_vehicle_assignments** : affectation active unique par chauffeur et par véhicule (index partiels).

### Réservations
- **bookings** : `customer_id`, `driver_id`, `vehicle_id`, `category_id`, `service_type` (`immediate`/`scheduled`), `status` (`requested` → `offered` → `accepted` → `in_progress` → `completed`, ou `cancelled`), coordonnées et adresses départ/arrivée, `distance_km`, `estimated_price`, `final_price`, `currency` (`MGA`), `payment_method` (`mvola`/`orange_money`/`airtel_money`/`card`/`cash`), `payment_status` (`pending`/`paid`/`refunded`/`failed`/`cancelled`), `scheduled_at`, `notes`, horodatages `completed_at`/`cancelled_at`.
- **booking_offers** : réponse d'un chauffeur à une course (`offered`/`accepted`/`rejected`/`expired`), unique par `(booking_id, driver_id)`.
- **booking_status_history** : alimenté automatiquement par le trigger `log_booking_status`.
- **booking_messages** : chat par course (`content` 1–2000 caractères, `read_at`).
- **booking_ratings** : une note par course (`rating` 1–5, `comment`), unique sur `booking_id`.

### Finances
- **pricing_rules** : `base_fare`, `per_km_rate`, `minimum_fare`, `currency`, `valid_from`, `valid_to` (une seule règle active par catégorie).
- **payment_intents** : `booking_id`, `amount`, `provider`, `provider_reference` (unique, format `NR-XXXXXXXXXXXXXX`), `status` (`pending`/`captured`/`refunded`/`failed`), `captured_at`, `metadata`.
- **transactions** : ledger append-only (`type` : `payment`/`refund`/`commission`/`adjustment`/`payout`, `amount`, `commission_amount`, `net_amount`, `idempotency_key` unique).
- **platform_settings** : `commission_rate` (`{"rate": 0.10}`).

### GPS
- **driver_locations** : une ligne par chauffeur (`driver_id` PK), `lat`, `lng`, `vehicle_category_id`, `is_available`, `updated_at`.
- **gps_traces** : traces historiques partitionnées par mois (`timestamp_captured`), index BRIN.
- **gps_deduplication_log** : idempotence des événements GPS (`device_event_id`, `org_id`).

## Données système (migration 0011)

- Organisation : `11111111-1111-4111-8111-111111111111` — **NosyRide**, `MG`, `Indian/Antananarivo`, centre `(-13.3159, 48.2667)`.
- Rôles : `SUPER_ADMIN`, `ADMIN`, `DRIVER`, `CLIENT`.
- Catégories et tarifs actifs :

| Catégorie | Prise en charge | Par km | Minimum |
|---|---|---|---|
| Standard (`STANDARD`) | 3 000 Ar | 1 500 Ar | 5 000 Ar |
| Confort (`COMFORT`) | 5 000 Ar | 2 500 Ar | 8 000 Ar |
| Van (`VAN`, 8 places) | 8 000 Ar | 3 500 Ar | 12 000 Ar |

- Commission plateforme : 10 % (`commission_rate = { "rate": 0.10 }`).

## Relations clés

```
auth.users 1─1 profiles ─┬─* bookings (customer_id)
                         ├─0..1 drivers ─0..1 driver_locations
                         └─* booking_messages / booking_ratings / audit_logs

organizations 1─* organization_members *─1 roles
organizations 1─* vehicles *─1 vehicle_categories
drivers 1─* driver_vehicle_assignments *─1 vehicles
bookings 1─* booking_offers / booking_status_history / booking_messages / payment_intents
bookings 1─0..1 booking_ratings
bookings 1─* transactions (ledger)
```

## Seed de développement (`supabase/seed.sql`)

Exécuté uniquement par `supabase db reset`. Crée trois comptes `auth.users` (mot de passe `NosyRide2026!`) et leurs profils :

| Email | Rôle | Détails |
|---|---|---|
| `admin@nosyride.mg` | `SUPER_ADMIN` | Admin NosyRide. |
| `client@nosyride.mg` | `CLIENT` | Miora Rakoto. |
| `driver@nosyride.mg` | `DRIVER` | Hery Andria, vérifié, permis `MG-2026-000123`, véhicule Standard `AB-123-CD` (Toyota Corolla). |

> En production, ne pas exécuter le seed ; promouvoir le premier administrateur via SQL (voir `DEPLOYMENT.md`).

## Validation

Le harnais `tests/sql/run.mjs` exécute les 13 migrations dans PGlite (PostgreSQL embarqué), joue un scénario complet par rôle (RLS, réservations, paiements, remboursements, admin) et vérifie **143 assertions** — voir `TESTING.md`.
