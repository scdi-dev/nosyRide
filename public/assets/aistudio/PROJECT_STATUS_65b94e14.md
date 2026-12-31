# Statut du projet

Mise à jour : 28/12/2026 — version finale livrée dans le dossier `NosyRide-Final`.

## 1. Synthèse

| Domaine | État |
|---|---|
| Application Expo / React Native (web, Android, iOS) | Terminé — typecheck, lint et export web validés |
| Backend Supabase / PostgreSQL (13 migrations, RLS, RPC, Realtime, Storage, Edge Function) | Terminé — validé sur PGlite (143 assertions) |
| Documentation technique et utilisateur | Terminée (README, docs/, guides racine, supabase/README.md) |
| Déploiement Supabase distant | **Non effectué** — aucune modification du projet distant sans validation explicite |
| Publication web (HTTPS) et builds EAS | Non effectués — procédure documentée dans `DEPLOYMENT.md` |
| Branchement des fournisseurs de paiement réels | À faire — le MVP fonctionne en mode démo (`confirm_payment_demo`) et webhook prêt |

## 2. Conformité au cahier des charges

### Client

| Exigence | État | Implémentation |
|---|---|---|
| Inscription / connexion (email, téléphone, réseaux sociaux) | Conforme | `src/app/signup`, `src/app/login`, OAuth Google/Apple (`AuthContext.tsx`, `auth-callback.tsx`) — fournisseurs à activer dans Supabase Auth. |
| Profil (nom, photo, coordonnées, historique) | Conforme | `src/app/(tabs)/profile.tsx`, bucket `avatars`, `updateOwnProfile`. |
| Réservation (départ + arrivée, véhicules proches, choix véhicule, prix estimé auto) | Conforme | `src/app/(tabs)/index.tsx`, `src/app/bookings/create.tsx` ; `estimate_price` multi-catégories (migration 0013). |
| Paiement intégré (mobile money, carte, espèces) | Conforme (MVP en mode démo) | MVola, Orange Money, Airtel Money, carte, espèces ; `initiate_payment`, `confirm_payment_demo`, Edge Function `payment-webhook`. |
| Chat interne avec le chauffeur | Conforme | `src/app/messages/[bookingId].tsx`, `booking_messages` + Realtime. |
| Historique et reçus de paiement | Conforme | `src/app/(tabs)/rides.tsx`, reçu dans `src/app/bookings/[id].tsx` (intent, référence, transactions). |
| Notation du chauffeur après la course | Conforme | Formulaire 1–5 étoiles + commentaire, `submit_rating`. |

### Chauffeur

| Exigence | État | Implémentation |
|---|---|---|
| Inscription / connexion avec vérification d'identité | Conforme | `src/app/driver-signup.tsx`, `become_driver`, validation admin (`is_verified`, `admin_set_driver_status`). |
| Profil (infos personnelles, véhicule, tarif) | Conforme | `get_driver_profile`, `update_driver_profile` ; tarif issu de `pricing_rules` (grille publique par catégorie). |
| Activation / désactivation de la disponibilité | Conforme | Interrupteur `src/app/driver/index.tsx`, `set_driver_availability`, partage GPS automatique. |
| Accepter / refuser des courses | Conforme | `get_available_bookings`, `accept_booking`, `reject_booking_offer`. |
| Navigation intégrée (Google Maps ou équivalent) | Conforme (sans guidage vocal) | `react-native-maps` (Google Maps Android / Apple Maps iOS), carte OpenStreetMap web, itinéraire, position live, chat et appel. |
| Historique et statistiques (courses, revenus) | Conforme | `get_my_bookings`, `get_driver_stats`. |

### Administrateur

| Exigence | État | Implémentation |
|---|---|---|
| Tableau de bord utilisateurs, chauffeurs, courses, paiements | Conforme | `src/app/admin/index.tsx` (5 onglets). |
| Statistiques (courses, revenus, satisfaction) | Conforme | `admin_get_stats` (courses, revenus jour/mois/total, commission, remboursements, taux de satisfaction, série 7 jours). |
| Gestion des paiements et commissions | Conforme | `admin_update_commission` (0–50 %), `record_refund`, vérification/suspension chauffeurs, activation/désactivation comptes. |

### Technique

| Exigence | État | Implémentation |
|---|---|---|
| Web + Mobile (Android / iOS) | Conforme | Mono-code Expo SDK 58 / Expo Router ; export web statique ; builds EAS. |
| PostgreSQL | Conforme | Supabase, 13 migrations versionnées. |
| API cartographique | Conforme | OpenStreetMap / Nominatim (recherche, géocodage inverse) + `react-native-maps`. |
| Sécurité (HTTPS, chiffrement, sauvegardes) | Conforme | HTTPS Supabase, RLS sur 23 tables, GRANT minimaux, RPC `SECURITY DEFINER`, audit append-only, sauvegardes documentées dans `MAINTENANCE.md`. |
| UX responsive, palette pro, icônes, carte temps réel | Conforme | Thème `src/theme/index.ts`, Ionicons, Realtime sur positions et courses. |

## 3. Corrections apportées lors de la finalisation

- **Migration 0013** : `estimate_price` retourne désormais une ligne par catégorie active quand aucun filtre n'est fourni (l'écran de réservation compare Standard / Confort / Van) ; signature et droits inchangés.
- **Favicon web** : ajout de `public/favicon.ico` pour que `npx expo export -p web` aboutisse y compris avec les versions de Node récentes où `jimp-compact` échoue.
- **Harnais SQL portable** : `tests/sql/run.mjs` résout les migrations par chemin relatif au dossier du projet (utilisable hors de l'atelier de développement) et couvre l'estimation multi-catégories (143 assertions).
- **Documentation** : dossier `docs/` complet + guides racine (`DEPLOYMENT.md`, `USER_GUIDE.md`, `MAINTENANCE.md`, `TESTING.md`).

## 4. Validations effectuées

| Vérification | Résultat |
|---|---|
| Exécution des 13 migrations dans PGlite (PostgreSQL embarqué) | OK |
| Harnais `node tests/sql/run.mjs` (RLS, réservations, paiements, remboursements, admin, estimation multi-catégories, GPS) | **143 passed, 0 failed** |
| `npx tsc --noEmit` | 0 erreur |
| `npx expo lint` | 0 erreur, 0 avertissement |
| `npx expo export -p web` | OK (`dist/` généré) |
| Exécution contre le projet Supabase distant | Non effectuée (volontairement) |
| Recette manuelle navigateur / appareil | À réaliser avec les comptes de démo (voir `TESTING.md`) |

## 5. Limites connues (MVP)

- Paiements simulés par `confirm_payment_demo` tant que les fournisseurs réels (MVola, Orange Money, Airtel Money, carte) ne sont pas branchés au webhook.
- OAuth Google / Apple : code prêt, fournisseurs à configurer dans Supabase Auth.
- Pas de guidage vocal pas-à-pas ; itinéraire affiché en ligne directe (pas de moteur de routage).
- Carte web : pincement tactile non géré (glisser + boutons de zoom).
- Application mobile : development build EAS requis (modules natifs absents d'Expo Go).
- Désactivation d'un compte : `admin_set_user_status('deactivated')` bloque les nouvelles courses ; le bannissement de connexion se fait dans Supabase Auth.
- Traces GPS historiques : pas de purge automatique des partitions anciennes.

## 6. Évolutions recommandées

1. Brancher les paiements réels sur `payment-webhook` et désactiver `confirm_payment_demo` en production.
2. Moteur d'itinéraires (OSRM / Google Directions) et guidage pas-à-pas.
3. Notifications push (nouvelle course chauffeur, course acceptée client) via `expo-notifications`.
4. Purge/archivage mensuel des partitions `gps_traces` (> 12 mois) et supervision des Edge Functions.
5. Tests E2E (Maestro / Detox) sur les parcours client, chauffeur et admin.
