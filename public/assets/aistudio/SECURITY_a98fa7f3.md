# Sécurité

Le backend applique une défense en profondeur : RLS sur toutes les tables, privilèges SQL minimaux, RPC `SECURITY DEFINER` contrôlées, journal d'audit append-only et stockage isolé par utilisateur.

## 1. Transport et secrets

- Toutes les communications passent par **HTTPS** (API Supabase, Auth, Realtime, Storage, Edge Functions).
- La clé **`anon`** est publique (exposée via `EXPO_PUBLIC_SUPABASE_ANON_KEY`) ; elle ne donne accès qu'à ce que la RLS et les GRANT autorisent.
- La clé **`service_role`** n'est jamais présente dans l'application : elle est utilisée uniquement par l'Edge Function `payment-webhook` (variables d'environnement Supabase).
- Le webhook est protégé par l'en-tête `x-webhook-secret` comparé à `PAYMENT_WEBHOOK_SECRET` (Edge Function déployée avec `verify_jwt = false` car elle authentifie par secret).
- Le fichier `.env` est ignoré par Git ; seul `.env.example` est livré. Ne jamais exposer `.env`, `.env.bak` ou des clés dans un dépôt/dossier partagé.
- L'Edge Function `payment-webhook` accepte `POST` uniquement, valide la présence de `provider_reference`, `status`, `org_id` et délègue au RPC `process_payment_webhook` (idempotent).

## 2. Authentification et comptes

- Supabase Auth : email + mot de passe (longueur minimale 6), OAuth Google / Apple via PKCE (`flowType: 'pkce'`), session persistée dans `AsyncStorage` (mobile) ou `localStorage` (web).
- À l'inscription, le trigger `handle_new_user` crée le profil (`profiles`) et l'adhésion `CLIENT` (`organization_members`) à partir des métadonnées (`first_name`, `last_name`, `phone`).
- `get_my_context()` retourne le profil, le rôle le plus élevé, l'organisation, le statut chauffeur, `is_admin`, `is_super_admin`.
- Contrôle des rôles : `is_any_admin()`, `is_admin_of_org(org_id)`, `is_super_admin()`, `is_org_driver(org_id)`.
- Le frontend protège les routes par session (`Stack.Protected`) et masque les espaces chauffeur/admin aux rôles non concernés ; la sécurité réelle reste assurée côté base.

## 3. Row Level Security

RLS est activée sur les 23 tables métier. Résumé des politiques :

| Table | Lecture (`SELECT`) | Écriture directe |
|---|---|---|
| `organizations` | authentifiés | admin de l'organisation / super admin (`INSERT`/`DELETE` super admin). |
| `profiles` | soi-même, admin, ou participant d'une course commune (`can_view_profile`) | son propre profil (`INSERT` avec `id = auth.uid()`, `UPDATE` soi-même) ou admin. Trigger `protect_profile_fields` : un non-admin ne peut pas modifier `status` ni `email`. |
| `roles`, `permissions`, `role_permissions` | authentifiés | aucune. |
| `organization_members` | soi-même ou admin | aucune (RPC / triggers). |
| `audit_logs` | super admin | aucune (append-only). |
| `vehicle_categories` | `anon` + authentifiés | admin (`ALL`). |
| `vehicles` | authentifiés | admin de l'organisation / super admin (`ALL`). |
| `drivers` | authentifiés | aucune (RPC uniquement). |
| `driver_vehicle_assignments` | authentifiés | aucune (RPC uniquement). |
| `bookings` | client, chauffeur assigné, admin de l'org, super admin, ou chauffeur de l'org pour les courses `requested`/`offered` sans chauffeur | aucune (RPC uniquement). |
| `booking_offers` | chauffeur concerné ou participant | aucune (RPC uniquement). |
| `booking_status_history` | participants / admin | aucune (trigger). |
| `booking_messages` | participant à la course | `INSERT (booking_id, sender_id, content)` avec `sender_id = auth.uid()` et participant ; `UPDATE (read_at)` participant. |
| `booking_ratings` | participants / admin | aucune (RPC `submit_rating`). |
| `pricing_rules` | authentifiés | admin (`ALL`). |
| `payment_intents`, `transactions` | admin ou participant à la course | aucune (RPC / trigger append-only). |
| `platform_settings` | authentifiés | aucune (RPC `admin_update_commission`). |
| `driver_locations` | authentifiés (carte temps réel) | aucune (RPC uniquement). |
| `gps_traces`, `gps_deduplication_log` | aucun accès direct (aucun GRANT) | via RPC `ingest_gps_point`. |

## 4. Privilèges SQL (moindre privilège)

- `REVOKE ALL` sur toutes les tables de `public` pour `anon` et `authenticated`, puis :
  - `anon` : `SELECT` sur `vehicle_categories` uniquement (catalogue / estimation publique).
  - `authenticated` : `SELECT` sur toutes les tables (filtré par RLS) ; écritures directes limitées à `organizations`, `vehicle_categories`, `vehicles`, `pricing_rules` (politiques admin), `profiles` (`INSERT`, `UPDATE`), `booking_messages` (colonnes ciblées).
- Toutes les fonctions métier font `REVOKE ALL ... FROM public` puis `GRANT EXECUTE` au rôle minimal :
  - `authenticated` : RPC applicatives (réservations, chauffeurs, finances, admin, `get_my_context`, `ingest_gps_point`…) ;
  - `anon, authenticated` : `estimate_price` uniquement ;
  - `service_role` : `process_payment_webhook`, `ingest_gps_point`.
- Les fonctions `SECURITY DEFINER` fixent `search_path` pour éviter le détournement d'objets.

## 5. Contrôles internes des RPC

- **Authentification** : toutes les RPC vérifient `auth.uid()`.
- **Réservations** : impossible d'accepter sa propre course, course d'une autre organisation, ou avec un véhicule d'une autre catégorie ; chauffeur suspendu ou non vérifié refusé ; transitions d'état strictes (`update_booking_status`) avec contrôle client / chauffeur / admin.
- **Annulation** : client autorisé jusqu'à `accepted` (inclus) ; chauffeur seulement depuis `accepted` ; admin toujours.
- **Chauffeurs** : `set_driver_availability` refuse `online` si non vérifié, refuse `offline` si une course est en cours (`busy`), refuse si suspendu ; `update_driver_location` exige un statut `online` ou `busy` et des coordonnées valides.
- **Finances** : `initiate_payment` / `confirm_payment_demo` réservés au client propriétaire ou admin ; impossible de payer une course annulée ou déjà payée ; espèces non confirmables via la démo ; remboursement réservé aux admins et plafonné au montant payé.
- **Admin** : chaque RPC admin vérifie `is_any_admin()` ; un admin ne peut pas modifier son propre statut, ni un non-super-admin toucher à un `SUPER_ADMIN`.
- **Commissions** : taux borné entre 0 et 0,5 (0 à 50 %).
- **Audit** : triggers `audit_row_change` sur `bookings`, `drivers`, `payment_intents`, `organization_members` ; `booking_status_history` automatique.

## 6. Stockage (avatars)

- Bucket public `avatars` : 2 Mo maximum, types `image/jpeg`, `image/png`, `image/webp`.
- Lecture publique ; insertion / mise à jour / suppression limitées au dossier `avatars/<auth.uid()>/…` (politiques `storage.objects`).

## 7. Realtime

- Tables publiées : `bookings`, `booking_messages`, `driver_locations`, `booking_status_history`, avec `replica identity full`.
- Les événements diffusés respectent la RLS de l'abonné : un utilisateur ne reçoit que ses propres courses, messages, statuts et positions des chauffeurs liés à ses courses.
- `driver_locations` est lisible par tout utilisateur authentifié (politique `SELECT using (true)`) car la carte d'accueil affiche les véhicules à proximité ; seules des données de chauffeurs en ligne y sont écrites, mais la table n'expose que `driver_id`, `lat`, `lng`, `vehicle_category_id`, `is_available` et `updated_at` (pas d'identité ni de plaque). Le filtrage « en ligne, vérifié, disponible, position < 10 min » est appliqué par la RPC `nearby_vehicles`, pas par la RLS.

## 8. Bonnes pratiques d'exploitation

- Activer la confirmation d'email et un SMTP dédié en production.
- Restreindre l'accès au tableau de bord Supabase (MFA sur les comptes Supabase).
- Faire tourner les secrets (`PAYMENT_WEBHOOK_SECRET`, clés fournisseurs) et ne jamais les mettre dans le dépôt.
- Surveiller les rôles `audit_logs` et les virements/remboursements (ledger append-only).
- Gérer les désactivations : `admin_set_user_status('deactivated')` empêche la création de courses, passe les chauffeurs hors ligne ; pour bloquer aussi la connexion, bannir le compte dans Supabase Auth (Authentication > Users > Ban).
