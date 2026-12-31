# Architecture globale

NosyRide est une application de mobilité composée d'un client **Expo / React Native** (web + Android + iOS) et d'un backend **Supabase / PostgreSQL** qui centralise la logique métier dans des fonctions RPC.

## Vue d'ensemble

```
┌──────────────────────────── Expo / React Native (TypeScript) ───────────────────────────┐
│  src/app (Expo Router)                                                                   │
│   ├── login / signup / auth-callback        AuthContext (session, rôle, get_my_context)  │
│   ├── (tabs) : Accueil · Mes courses · Profil                                             │
│   ├── bookings/create · bookings/[id] · messages/[bookingId]                              │
│   ├── driver/index · driver-signup                                                       │
│   └── admin/index                                                                         │
│  src/services/api/*  ──►  supabase.rpc(...) / requêtes ciblées / Realtime / Storage        │
└───────────────────────────────────────────┬──────────────────────────────────────────────┘
                                            │ HTTPS (JWT Supabase)
┌───────────────────────────────────────────▼──────────────────────────────────────────────┐
│                              Supabase (PostgreSQL 17)                                     │
│  Auth (email, OAuth)  ·  PostgREST (RLS)  ·  Realtime (bookings, messages, positions)     │
│  Storage (bucket avatars)  ·  Edge Function payment-webhook  ·  RPC métier SECURITY DEFINER│
└──────────────────────────────────────────────────────────────────────────────────────────┘
```

- **Frontend** : Expo SDK 58, Expo Router (routes fichiers dans `src/app/`), React 19, React Native 0.88, TypeScript strict. Styles via `StyleSheet` et thème central `src/theme/index.ts` (palette navy / turquoise / orange).
- **Backend** : PostgreSQL avec toute la logique critique en SQL (transactions, transitions d'état, calcul de prix, commissions) exposée via RPC. Les tables sont protégées par RLS ; les écritures sensibles passent uniquement par les RPC.
- **Temps réel** : Supabase Realtime (publication `supabase_realtime`) sur `bookings`, `booking_messages`, `driver_locations`, `booking_status_history`.
- **Cartographie** : `react-native-maps` sur mobile (Google Maps sur Android, Apple Maps sur iOS) et carte raster OpenStreetMap sur web (`MapView.web.tsx`). Géocodage via Nominatim (OpenStreetMap) avec points de repère locaux Nosy Be en secours.

## Rôles et navigation

| Rôle | Obtention | Accès principaux |
|---|---|---|
| `CLIENT` | Rôle par défaut à l'inscription (trigger `handle_new_user`). | Accueil, réservation, courses, profil, chat, notation. |
| `DRIVER` | Passage `CLIENT → DRIVER` lors de `become_driver`. | Tout client + espace chauffeur (`/driver/index`), disponibilité, demandes. Nécessite `is_verified` pour accepter des courses. |
| `ADMIN` / `SUPER_ADMIN` | Attribué par un administrateur existant (table `organization_members`). | Tout + tableau de bord `/admin/index` (utilisateurs, chauffeurs, courses, paiements, commissions, remboursements). |

- Le rôle et le contexte sont chargés par `get_my_context()` dans `src/context/AuthContext.tsx`.
- `src/app/_layout.tsx` utilise `Stack.Protected` : les écrans applicatifs exigent une session, `login`/`signup` sont réservés aux visiteurs.
- Sur l'accueil et le profil, les cartes « Espace chauffeur » et « Administration » n'apparaissent que pour les rôles concernés. Chaque écran privilégié vérifie aussi le rôle côté client avant d'afficher les données.

## Flux de données principaux

1. **Authentification** : `signInWithPassword` ou `signUp` (métadonnées prénom/nom/téléphone), OAuth Google/Apple via `signInWithOAuth` + PKCE. Le trigger `auth.users → profiles + organization_members (CLIENT)` provisionne le compte.
2. **Réservation** : `estimate_price` (grille tarifaire) → `create_booking_request` (crée la réservation + un `payment_intent` en attente) → diffusion aux chauffeurs.
3. **Dispatch** : le chauffeur en ligne voit les demandes via `get_available_bookings` (filtrées côté client sur sa catégorie de véhicule) et Realtime ; `accept_booking` verrouille la course et passe le chauffeur `busy` ; `reject_booking_offer` enregistre le refus.
4. **Exécution** : `update_booking_status` pilote la machine à états `accepted → in_progress → completed` (ou `cancelled` selon les droits). La position du chauffeur est diffusée par `update_driver_location` (throttle côté app ~7 s).
5. **Paiement** : `initiate_payment` (ou intent déjà créé) → confirmation démo `confirm_payment_demo` ou webhook fournisseur → Edge Function `payment-webhook` → `process_payment_webhook` → `_capture_payment_intent` (écriture du ledger + commission).
6. **Messagerie** : insertion directe dans `booking_messages` (RLS participants) + abonnement Realtime.
7. **Notation** : `submit_rating` met à jour la note moyenne du chauffeur (`drivers.rating`, `rating_count`).

## Organisation du code frontend

| Dossier | Rôle |
|---|---|
| `src/app/` | Routes Expo Router (écrans uniquement). |
| `src/components/ui/` | Bibliothèque UI : `Screen`, `Header`, `Card`, `Button`, `Input`, `Feedback` (LoadingView, EmptyState, ConfirmModal, BottomSheet), `Avatar` (Avatar, Stars, StarPicker). |
| `src/components/map/` | `MapView.tsx` (natif) et `MapView.web.tsx` (web), types et styles de marqueurs. |
| `src/services/api/` | Couche d'accès aux RPC Supabase typées par domaine (bookings, drivers, payments, admin, messages, profiles, catalog) + `http.ts` (`rpc`). |
| `src/services/geocoding.ts`, `location.ts` | Recherche de lieux (Nominatim + repères Nosy Be), géolocalisation (expo-location). |
| `src/lib/` | Formatage (Ariary, dates, libellés de statuts), calcul de distance, normalisation des erreurs. |
| `src/context/` | `AuthContext` : session, profil, rôle, contexte chauffeur/admin. |
| `src/theme/` | Palette, rayons, ombres, tons de badges. |

## Dépendances externes

- **Supabase** (PostgreSQL, Auth, Realtime, Storage, Edge Functions).
- **OpenStreetMap** : tuiles raster (carte web) et Nominatim (recherche/géocodage inverse). Aucune clé API requise ; pour un usage à fort trafic, prévoir un fournisseur de tuiles dédié ou un cache.
- **Fournisseurs de paiement** (MVola, Orange Money, Airtel Money, carte) : intégration via webhook en production.
