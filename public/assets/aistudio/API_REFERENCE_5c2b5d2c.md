# Référence API

Toute la logique métier est exposée par des fonctions PostgreSQL (RPC) appelées via `supabase.rpc(...)` (PostgREST). Les tables ne sont lues/écrites directement que lorsque la RLS et les GRANT le permettent (profils, messages, catégories, positions chauffeurs).

## Conventions

- **Transport** : HTTPS, en-têtes `apikey: <anon key>` et `Authorization: Bearer <jwt session>` (gérés par `supabase-js`).
- **Authentification** : sauf mention contraire, les RPC exigent `auth.uid()` non nul ; sinon erreur `Authentification requise`.
- **Erreurs** : les RPC lèvent des exceptions PostgreSQL avec un message en français (ex. `Non autorisé`, `Course introuvable`, `Méthode de paiement invalide`) ; `supabase.rpc` renvoie `{ data: null, error: { message } }`.
- **Rôles** : `anon` = visiteur sans session ; `authenticated` = utilisateur connecté ; `service_role` = clé serveur (jamais dans l'app).
- **Wrapper TypeScript** : `src/services/api/http.ts` (`rpc<T>(name, params)`) normalise les erreurs ; chaque service (`bookings.ts`, `drivers.ts`, `payments.ts`, `admin.ts`, `profiles.ts`, `messages.ts`, `catalog.ts`) expose des fonctions typées.

---

## 1. Contexte et IAM

| RPC | Rôle | Retour | Description |
|---|---|---|---|
| `get_my_context()` | authenticated | `jsonb` | `profile`, `role` (rôle le plus élevé), `org_id`, `is_driver`, `driver_status`, `driver_verified`, `is_admin`, `is_super_admin`. Appelée au démarrage et après connexion (`AuthContext`). |
| `get_active_orgs()` | authenticated | `setof uuid` | Identifiants des organisations auxquelles l'utilisateur appartient. |
| `is_super_admin()` / `is_any_admin()` | authenticated | `boolean` | Rôle `SUPER_ADMIN` / rôle `SUPER_ADMIN` ou `ADMIN`. |
| `is_admin_of_org(p_org_id uuid)` | authenticated | `boolean` | Admin de l'organisation ou super admin. |
| `is_org_member(p_org_id uuid)` / `is_org_driver(p_org_id uuid)` | authenticated | `boolean` | Adhésion active / chauffeur de l'organisation. Utilitaires RLS. |
| `can_view_profile(p_profile_id uuid)` | authenticated | `boolean` | Soi-même, admin, ou participant d'une course commune. |
| `is_booking_participant(p_booking_id uuid)` | authenticated | `boolean` | Client, chauffeur assigné ou admin de l'organisation. |

Fonctions déclencheurs (non appelables) : `handle_new_user` (création profil + adhésion `CLIENT` à l'inscription), `protect_profile_fields`, `log_booking_status`, `audit_row_change`, `update_updated_at_column`, `block_modifications`.

---

## 2. Estimation et réservations

### `estimate_price(p_pickup_lat, p_pickup_lng, p_dropoff_lat, p_dropoff_lng, p_category_id uuid default null)`
- **Rôles** : `anon`, `authenticated` (seule RPC publique).
- **Retour** : `table (category_id uuid, category_label text, distance_km numeric, base_fare numeric, per_km_rate numeric, minimum_fare numeric, estimated_price numeric, currency char(3))`.
- **Comportement** (migration 0013) :
  - `p_category_id` NULL → une ligne par catégorie active, triée par `sort_order`, `label` (l'écran de réservation affiche ainsi le prix de chaque véhicule) ;
  - `p_category_id` fourni → une seule ligne ; erreur `Catégorie de véhicule introuvable` si l'identifiant n'existe pas ;
  - erreurs `Coordonnées manquantes`, `Coordonnées invalides` ;
  - formule : `distance_km = round(max(haversine × 1,3, 0,2), 2)`, `prix = ceil(max(minimum_fare, base_fare + per_km_rate × distance) / 100) × 100`.

### `create_booking_request(p_pickup_lat, p_pickup_lng, p_dropoff_lat, p_dropoff_lng, p_category_id uuid default null, p_payment_method text default 'cash', p_pickup_address text default null, p_dropoff_address text default null, p_service_type text default 'immediate', p_scheduled_at timestamptz default null, p_notes text default null)`
- **Rôles** : `authenticated` (profil actif requis).
- **Retour** : ligne `bookings`.
- **Comportement** : recalcule le prix côté serveur (catégorie par défaut : première catégorie active si `p_category_id` est NULL), crée la course en statut `requested` et un `payment_intent` `pending` avec référence `NR-XXXXXXXXXXXXXXXX`.
- **Validations** : `p_payment_method` ∈ `mvola | orange_money | airtel_money | card | cash` (`Méthode de paiement invalide`) ; `p_service_type` ∈ `immediate | scheduled` (`Type de service invalide`) ; `p_scheduled_at` requis si `scheduled` (`Date de réservation programmée requise`).

### `get_my_bookings()`
- **Rôles** : `authenticated`.
- **Retour** : `jsonb` (tableau). Pour un client : ses courses ; pour un chauffeur : ses courses assignées.
- **Champs** : `id`, `customer_id`, `driver_id`, `is_driver`, `category_id`, `category_label`, `status`, `service_type`, `pickup_address`, `pickup_lat`, `pickup_lng`, `dropoff_address`, `dropoff_lat`, `dropoff_lng`, `distance_km`, `estimated_price`, `final_price`, `currency`, `payment_method`, `payment_status`, `vehicle_plate`, `counterpart_name`, `has_rating`, `scheduled_at`, `created_at`, `completed_at`, `cancelled_at`.

### `get_booking_details(p_booking_id uuid)`
- **Rôles** : `authenticated` (client, chauffeur assigné ou admin — `Course introuvable` sinon).
- **Retour** : `jsonb` — tous les champs de la course + `category_label`, `customer_name`, `customer_phone`, `driver_name`, `driver_phone`, `driver_rating`, `vehicle_label`, `vehicle_plate`, `status_history` (tableau ordonné), `payment_intent` (dernier intent : `provider`, `provider_reference`, `amount`, `status`, `captured_at`), `transactions`, `rating` (`rating`, `comment`).

### `get_available_bookings()`
- **Rôles** : `authenticated` chauffeur (profil `drivers` requis → sinon `Profil chauffeur introuvable`).
- **Retour** : `jsonb` (tableau, 50 max, plus récentes d'abord) des courses de l'organisation sans chauffeur assigné, statut `requested` ou `offered`, dont le client n'est pas le chauffeur et que ce chauffeur n'a pas déjà rejetées (`booking_offers.status = 'rejected'`). Champs : `id`, `customer_name`, `category_id`, `category_label`, `status`, `service_type`, `pickup_*`, `dropoff_*`, `distance_km`, `estimated_price`, `currency`, `payment_method`, `notes`, `scheduled_at`, `created_at`, `my_offer_status`. Le filtrage par catégorie de véhicule et la vérification du chauffeur sont appliqués à l'acceptation (`accept_booking`) et dans l'interface chauffeur.

### `accept_booking(p_booking_id uuid)`
- **Rôles** : `authenticated` chauffeur.
- **Retour** : ligne `bookings` (statut `accepted`, chauffeur et véhicule affectés, `final_price = coalesce(final_price, estimated_price)`).
- **Refus** : course déjà prise / non `requested`, propre course, autre organisation, catégorie différente du véhicule, chauffeur non vérifié/suspendu, offre déjà rejetée.

### `reject_booking_offer(p_booking_id uuid)`
- **Rôles** : `authenticated` chauffeur.
- **Retour** : `void`. Enregistre une offre `rejected` dans `booking_offers` (la course reste proposée aux autres chauffeurs ; le chauffeur ne la revoit plus).

### `update_booking_status(p_booking_id uuid, p_status text)`
- **Rôles** : `authenticated` (client, chauffeur assigné ou admin selon la transition).
- **Retour** : ligne `bookings`.
- **Transitions** : `accepted → in_progress → completed` (chauffeur assigné ou admin) ; `requested | offered | accepted → cancelled` (client jusqu'à `accepted` inclus ; chauffeur depuis `accepted` ; admin toujours). Toute autre transition est refusée.
- **Effets** : à `completed`, renseigne `completed_at`, repasse le chauffeur `online` et capture l'intent `cash` en attente ; à `cancelled`, renseigne `cancelled_at`, passe les intents `pending` à `failed` et `bookings.payment_status` (si `pending`) à `cancelled` ; l'historique est alimenté par trigger (`booking_status_history`).

### `submit_rating(p_booking_id uuid, p_rating integer, p_comment text default null)`
- **Rôles** : `authenticated` client propriétaire de la course.
- **Retour** : ligne `booking_ratings`.
- **Validations** : course `completed`, note entière 1–5, une seule note par course (`booking_id` unique), met à jour la moyenne du chauffeur (`drivers.rating`, `rating_count`).

---

## 3. Chauffeur, disponibilité et GPS

### `become_driver(p_license_number text, p_plate_number text, p_category_id uuid)`
- **Rôles** : `authenticated`.
- **Retour** : ligne `drivers` (`is_verified = false`, `status = 'offline'`).
- **Comportement** : crée la fiche chauffeur (adhésion `DRIVER`), crée le véhicule si la plaque n'existe pas dans l'organisation, affecte véhicule ↔ chauffeur (une affectation active à la fois). Ensuite, un administrateur vérifie le chauffeur (`admin_set_driver_status`).

### `update_driver_profile(p_license_number text default null, p_plate_number text default null, p_category_id uuid default null)`
- **Rôles** : `authenticated` chauffeur.
- **Retour** : `jsonb` (profil chauffeur à jour, même forme que `get_driver_profile`). Met à jour permis, plaque (véhicule actif) et/ou catégorie du véhicule.

### `get_driver_profile()`
- **Rôles** : `authenticated` chauffeur.
- **Retour** : `jsonb` : `id`, `first_name`, `last_name`, `email`, `phone`, `avatar_url`, `org_id`, `license_number`, `national_id_number`, `rating`, `rating_count`, `status`, `is_verified`, `category_id`, `category_label`, `vehicle` (`brand`, `model`, `color`, `plate_number`).

### `get_driver_stats()`
- **Rôles** : `authenticated` chauffeur.
- **Retour** : `jsonb` : `total_rides`, `today_rides`, `active_rides`, `accepted` (nombre de courses acceptées), `gross_revenue`, `net_earnings`, `commission_total`, `rating`, `rating_count`, `status`, `is_verified`, `day`.

### `set_driver_availability(p_status text, p_lat double precision default null, p_lng double precision default null)`
- **Rôles** : `authenticated` chauffeur.
- **Retour** : ligne `drivers`.
- **Comportement** : `p_status` ∈ `online | offline`.
  - `online` : exige un chauffeur vérifié et non suspendu ; passe le statut à `online` et crée/met à jour `driver_locations` (`is_available = true`, coordonnées si fournies) ;
  - `offline` : refusé si une course est en cours (`busy`) ; passe `offline` et `is_available = false` (la dernière position est conservée mais n'est plus exposée par `nearby_vehicles`).

### `update_driver_location(p_lat double precision, p_lng double precision)`
- **Rôles** : `authenticated` chauffeur avec statut `online` ou `busy`.
- **Retour** : `void`. Met à jour `driver_locations` (lat, lng, `is_available = (status = 'online')`, `vehicle_category_id`, `updated_at`), refuse des coordonnées invalides. Appelée par l'app avec un throttle d'environ 7 s.

### `nearby_vehicles(p_lat double precision, p_lng double precision, p_radius_km double precision default 10, p_category_id uuid default null)`
- **Rôles** : `authenticated`.
- **Retour** : `table (driver_id uuid, first_name text, last_name text, rating numeric, rating_count integer, category_id uuid, category_label text, plate_number text, status text, lat double precision, lng double precision, distance_km double precision)`.
- **Filtres** : chauffeur `online`, vérifié, profil actif ; `is_available = true` ; position non nulle et `updated_at > now() - interval '10 minutes'` ; distance Haversine ≤ `p_radius_km` ; catégorie optionnelle ; 50 résultats max, tri par distance croissante.

### `ingest_gps_point(p_org_id uuid, p_vehicle_id uuid, p_event_id uuid, p_ts timestamptz, p_lat double precision, p_lng double precision, p_accuracy double precision default null, p_meta jsonb default '{}'::jsonb)`
- **Rôles** : `authenticated` (chauffeur propriétaire du véhicule) et `service_role`.
- **Retour** : `boolean` (`false` si l'événement `p_event_id` a déjà été ingéré — idempotence via `gps_deduplication_log`, `true` après insertion dans `gps_traces`).
- **Validations** : véhicule de l'organisation, actif, affecté à un chauffeur ; un chauffeur ne peut ingérer que pour son propre véhicule.

### Utilitaires internes
`haversine_km(lat1, lng1, lat2, lng2)` (distance orthodromique en km), `get_main_org_id()`, `get_commission_rate()` : `REVOKE ALL FROM public`, aucun GRANT direct — utilisables uniquement à l'intérieur des fonctions `SECURITY DEFINER`.

---

## 4. Paiements et finances

### `initiate_payment(p_booking_id uuid, p_method text)`
- **Rôles** : `authenticated` client propriétaire de la course ou admin.
- **Retour** : ligne `payment_intents`.
- **Comportement** : refuse une course annulée, déjà payée (`captured` existant) ou une méthode invalide (`mvola`, `orange_money`, `airtel_money`, `card` ; les espèces sont encaissées à la fin de la course). Réutilise l'intent `pending` le plus récent (met à jour `provider`, `amount`) ou en crée un nouveau ; montant = `coalesce(final_price, estimated_price)`.

### `confirm_payment_demo(p_provider_ref text)`
- **Rôles** : `authenticated` client propriétaire ou admin. **Mode démo uniquement.**
- **Retour** : ligne `payment_intents` (`captured`).
- **Comportement** : refuse `cash`, refuse un intent déjà `captured`, puis appelle `_capture_payment_intent`.

### `record_refund(p_booking_id uuid, p_amount numeric)`
- **Rôles** : `authenticated` admin de l'organisation ou super admin.
- **Retour** : `void`.
- **Comportement** : montant > 0 et ≤ montant payé non déjà remboursé ; insère une transaction `refund` de montant négatif ; si le remboursement solde le paiement, passe `bookings.payment_status = 'refunded'` et les intents `captured` associés à `refunded`.

### `process_payment_webhook(p_provider_ref text, p_status text, p_org_id uuid)`
- **Rôles** : `service_role` uniquement (appelée par l'Edge Function).
- **Retour** : `void`.
- **Comportement** : `captured` → capture l'intent correspondant (`_capture_payment_intent`, idempotent) ; `failed` → passe l'intent `pending` à `failed` ; `refunded` → passe un intent `captured` à `refunded` et la course à `payment_status = 'refunded'`.

### `_capture_payment_intent(p_intent_id uuid)`
- **Interne** (`SECURITY DEFINER`, aucun GRANT). Verrouille l'intent, idempotent si déjà `captured`, calcule commission (`round(montant × taux, 2)`) et net, insère la transaction `payment` (`idempotency_key = intent.id`), met `bookings.payment_status = 'paid'`.

### Edge Function `payment-webhook`
- **URL** : `POST {EXPO_PUBLIC_SUPABASE_URL}/functions/v1/payment-webhook`
- **Déploiement** : `verify_jwt = false` (voir `supabase/config.jsonc`), authentification par en-tête `x-webhook-secret` comparé à la variable d'environnement `PAYMENT_WEBHOOK_SECRET`.
- **Corps JSON** : `{ "provider_reference": "NR-…", "status": "captured|failed|refunded", "org_id": "<uuid>" }`.
- **Réponses** : `200 { "ok": true }` ; `400` si champ manquant ou erreur RPC (`{ "error": "…" }`) ; `401` si secret invalide ; `405` si méthode ≠ POST ; `OPTIONS` géré (CORS).

---

## 5. Administration

Toutes les RPC admin exigent `is_any_admin()` (`Non autorisé` sinon) et sont accordées à `authenticated` (le contrôle est fait dans la fonction).

| RPC | Retour | Description / clés |
|---|---|---|
| `admin_get_users()` | `jsonb` | Liste des utilisateurs : `id`, `email`, `first_name`, `last_name`, `phone`, `avatar_url`, `status`, `role`, `is_driver`, `rides_count`, `created_at`. |
| `admin_set_user_status(p_user_id uuid, p_status text)` | `void` | `active` ou `deactivated` ; interdit de modifier son propre statut ; un admin non super-admin ne peut pas toucher un `SUPER_ADMIN` ; passe les chauffeurs du compte hors ligne. |
| `admin_get_drivers()` | `jsonb` | `id`, `first_name`, `last_name`, `email`, `phone`, `avatar_url`, `org_id`, `license_number`, `national_id_number`, `rating`, `rating_count`, `status`, `is_verified`, `profile_status`, `category_id`, `category_label`, `vehicle_label`, `vehicle_plate`, `completed_rides`, `gross_revenue`, `net_earnings`, `created_at`. |
| `admin_set_driver_status(p_driver_id uuid, p_status text default null, p_is_verified boolean default null)` | `void` | `p_status` ∈ `online | offline | suspended` ; vérifie / retire la vérification ; un chauffeur suspendu passe hors ligne. |
| `admin_get_bookings()` | `jsonb` | 200 dernières courses : `id`, `customer_id`, `customer_name`, `driver_id`, `driver_name`, `category_label`, `status`, `service_type`, `pickup_*`, `dropoff_*`, `distance_km`, `estimated_price`, `final_price`, `currency`, `payment_method`, `payment_status`, `vehicle_plate`, `rating`, `scheduled_at`, `created_at`, `completed_at`, `cancelled_at`. |
| `admin_get_payments()` | `jsonb` | `commission_rate`, `totals` (`gross_revenue`, `commission_total`, `net_drivers_total`, `refunds_total`, `paid_bookings`), `intents` (200 derniers : `id`, `booking_id`, `customer_name`, `driver_name`, `amount`, `currency`, `provider`, `provider_reference`, `status`, `booking_status`, `created_at`, `captured_at`), `transactions` (300 dernières : `id`, `booking_id`, `type`, `amount`, `commission_amount`, `net_amount`, `currency`, `created_at`). |
| `admin_get_stats()` | `jsonb` | `rides_total`, `rides_today`, `rides_week`, `rides_month`, `rides_active`, `rides_completed`, `rides_cancelled`, `rides_requested`, `revenue_total`, `revenue_today`, `revenue_month`, `commission_total`, `refunds_total`, `average_fare`, `satisfaction_rate`, `ratings_count`, `drivers_total`, `drivers_online`, `drivers_pending`, `drivers_suspended`, `users_total`, `users_active`, `users_pending_drivers`, `rides_by_status`, `rides_by_method`, `revenue_last_7_days` (`day`, `amount`), `recent_rides`. |
| `admin_update_commission(p_rate numeric)` | `void` | Taux entre 0 et 0,5 (0 à 50 %) ; met à jour `platform_settings.commission_rate` (`{"rate": …}`) et trace `updated_by`, `updated_at`. |
| `record_refund(p_booking_id, p_amount)` | `void` | Voir §4 (bouton « Rembourser » de l'onglet Paiements). |

---

## 6. Accès directs aux tables (RLS + GRANT)

| Usage applicatif | Table | Service TS |
|---|---|---|
| Catégories de véhicules (`listVehicleCategories`) | `vehicle_categories` (SELECT `anon`/`authenticated`) | `catalog.ts` |
| Mise à jour du profil, upload photo | `profiles` (UPDATE soi-même), Storage `avatars/<uid>/…` | `profiles.ts` |
| Messages de course, abonnement temps réel | `booking_messages` (SELECT participant, INSERT `booking_id, sender_id, content`, UPDATE `read_at`) | `messages.ts` |
| Position live du chauffeur assigné (détail de course) | `driver_locations` (SELECT authentifié) | `drivers.ts` → `getDriverLocation` |
| Abonnements Realtime | `bookings`, `booking_messages`, `driver_locations`, `booking_status_history` | écrans `(tabs)/index.tsx`, `(tabs)/rides.tsx`, `bookings/[id].tsx`, `driver/index.tsx`, `messages/[bookingId].tsx` |

Toute autre écriture passe par une RPC (aucun `INSERT`/`UPDATE`/`DELETE` direct sur `bookings`, `drivers`, `payment_intents`, `transactions`, `booking_ratings`, etc.).

## 7. Correspondance services TypeScript → RPC

| Service | Fonctions exportées | RPC / table |
|---|---|---|
| `catalog.ts` | `listVehicleCategories` | `vehicle_categories` |
| `bookings.ts` | `estimatePrice`, `createBookingRequest`, `getMyBookings`, `getBookingDetails`, `getAvailableBookings`, `acceptBooking`, `rejectBookingOffer`, `updateBookingStatus`, `submitRating`, `getNearbyVehicles` | `estimate_price`, `create_booking_request`, `get_my_bookings`, `get_booking_details`, `get_available_bookings`, `accept_booking`, `reject_booking_offer`, `update_booking_status`, `submit_rating`, `nearby_vehicles` |
| `drivers.ts` | `getDriverProfile`, `getDriverStats`, `becomeDriver`, `updateDriverProfile`, `setDriverAvailability`, `updateDriverLocation`, `getDriverLocation` | `get_driver_profile`, `get_driver_stats`, `become_driver`, `update_driver_profile`, `set_driver_availability`, `update_driver_location`, `driver_locations` (SELECT) |
| `payments.ts` | `initiatePayment`, `confirmPaymentDemo` | `initiate_payment`, `confirm_payment_demo` |
| `admin.ts` | `adminGetUsers`, `adminSetUserStatus`, `adminGetDrivers`, `adminSetDriverStatus`, `adminGetBookings`, `adminGetPayments`, `adminGetStats`, `adminUpdateCommission`, `adminRecordRefund` | `admin_get_users`, `admin_set_user_status`, `admin_get_drivers`, `admin_set_driver_status`, `admin_get_bookings`, `admin_get_payments`, `admin_get_stats`, `admin_update_commission`, `record_refund` |
| `profiles.ts` | `updateOwnProfile`, `uploadAvatar` | `profiles` (UPDATE), Storage `avatars` |
| `messages.ts` | `listMessages`, `sendMessage`, `markMessagesRead`, `subscribeToMessages` | `booking_messages` (+ Realtime) |
| `http.ts` | `rpc<T>` | enveloppe PostgREST générique |
