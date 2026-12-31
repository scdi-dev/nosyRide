# Système GPS et cartographie

## 1. Position live du chauffeur (`driver_locations`)

- Une ligne par chauffeur (`driver_id` clé primaire) : `lat`, `lng`, `vehicle_category_id`, `is_available`, `updated_at`.
- Mise à jour par RPC `update_driver_location(p_lat, p_lng)` :
  - réservée aux chauffeurs dont le statut est `online` ou `busy` ;
  - renseigne `is_available = (status = 'online')` ;
  - recalcule `vehicle_category_id` depuis le véhicule affecté.
- `set_driver_availability('online', lat, lng)` crée ou met à jour la ligne (position initiale à la connexion) ; `offline` passe `is_available = false` sans effacer la dernière position.
- **Fraîcheur** : `nearby_vehicles` n'expose que les positions mises à jour dans les **10 dernières minutes**.

Côté application (`src/app/driver/index.tsx`) :
- Quand le chauffeur est `online` ou `busy`, l'app demande la permission de localisation puis suit la position (`expo-location`, `watchPositionAsync`, précision haute, intervalle 8 s / 10 m) et appelle `update_driver_location` avec un throttle d'environ **7 secondes**.
- Le partage s'arrête automatiquement quand le chauffeur repasse `offline`.

## 2. Véhicules à proximité (`nearby_vehicles`)

`nearby_vehicles(p_lat, p_lng, p_radius_km default 10, p_category_id default null)` retourne jusqu'à 50 chauffeurs :

- chauffeur `online`, vérifié, profil actif ;
- `driver_locations.is_available = true`, position non nulle et récente (< 10 min) ;
- distance Haversine ≤ rayon demandé, filtre de catégorie optionnel ;
- tri par distance croissante ;
- colonnes : `driver_id`, `first_name`, `last_name`, `rating`, `rating_count`, `category_id`, `category_label`, `plate_number`, `status`, `lat`, `lng`, `distance_km`.

Utilisée par l'accueil (`src/app/(tabs)/index.tsx`) avec un rayon de 10 km et un filtre par catégorie (Standard / Confort / Van).

## 3. Temps réel (carte et suivi)

- Publication `supabase_realtime` : `driver_locations`, `bookings`, `booking_messages`, `booking_status_history`.
- Abonnements dans l'application :
  - Accueil : canal `home-live` — recharge les véhicules proches (debounce 500 ms) à chaque changement de `driver_locations`, et la course active à chaque changement de `bookings`.
  - Mes courses : canal `rides-live` — recharge la liste (debounce 400 ms).
  - Détail de course : canal `booking-detail:<id>` — suivi de la course et de la position du chauffeur assigné.
  - Espace chauffeur : canal `driver-live` — nouvelles demandes / mises à jour (debounce 400 ms).
  - Chat : `subscribeToMessages(bookingId, …)` sur `booking_messages`.

## 4. Traces GPS historiques (`gps_traces`, `gps_deduplication_log`)

- `gps_traces` est **partitionnée par mois** sur `timestamp_captured` (partition par défaut `gps_traces_default` pour accepter les insertions sans maintenance), index BRIN sur l'horodatage.
- Ingestion par RPC `ingest_gps_point(p_org_id, p_vehicle_id, p_event_id, p_ts, p_lat, p_lng, p_accuracy, p_meta)` :
  - vérifie que le véhicule appartient à l'organisation, est actif et affecté à un chauffeur ; un chauffeur ne peut ingérer que pour son propre véhicule ;
  - idempotence via `gps_deduplication_log (device_event_id, org_id)` — un événement déjà reçu retourne `false` ;
  - retourne `true` après insertion.
- Aucun accès direct client (RLS + absence de GRANT) ; réservé aux rôles `authenticated` (chauffeur propriétaire) et `service_role`.

## 5. Estimation de distance et de prix

- `haversine_km(lat1, lng1, lat2, lng2)` : distance orthodromique.
- `estimate_price(...)` : distance à vol d'oiseau **majorée d'un facteur routier 1,3**, plancher 0,2 km, arrondie à 2 décimales ; prix = `max(minimum_fare, base_fare + per_km_rate × distance)`, arrondi au cent Ar supérieur (voir `FINANCE_SYSTEM.md`).

## 6. Cartographie dans l'application

| Plateforme | Composant | Détails |
|---|---|---|
| Android | `react-native-maps` (`MapView.tsx`) | Google Maps, marqueurs personnalisés (position, véhicule, départ, destination), polyligne d'itinéraire. |
| iOS | `react-native-maps` (`MapView.tsx`) | Apple Maps par défaut, mêmes marqueurs et itinéraire. |
| Web | `MapView.web.tsx` | Carte raster **OpenStreetMap** (projection Web Mercator, grille de tuiles ≤ 120), déplacement au glisser, clic pour choisir un point, boutons de zoom +/−, attribution « © OpenStreetMap ». Le pincement tactile n'est pas géré sur web. |

Fonctionnalités par écran :
- **Accueil** : position de l'utilisateur + véhicules en ligne à proximité, bouton « Recentrer ».
- **Nouvelle course** (`bookings/create`) : marqueurs départ/destination, ligne d'itinéraire, zoom ajusté à la distance, clic sur la carte pour définir la destination (géocodage inverse).
- **Détail de course** (`bookings/[id]`) : départ, destination et position live du chauffeur assigné.

## 7. Géocodage (`src/services/geocoding.ts`)

- **Recherche** (`searchPlaces`) : points de repère Nosy Be préchargés (Hell-Ville, Aéroport de Fascene, Ambatoloaka, Madirokely, Andilana, Mont Passot, Dzamandzar, Nosy Komba) fusionnés avec les résultats **Nominatim OpenStreetMap** (limités à Madagascar et à la boîte `48.05,-13.05,48.55,-13.65`, 6 résultats max, timeout 7 s).
- **Géocodage inverse** (`reverseGeocode`) : Nominatim `reverse` (zoom 16, timeout 6 s) avec repli sur les coordonnées formatées.
- En cas d'échec réseau, les repères locaux restent disponibles.
- Politique d'usage Nominatim : 1 requête/seconde maximum, User-Agent identifiable ; pour une montée en charge, prévoir un géocodeur dédié ou auto-hébergé.

## 8. Évolutions possibles

- Itinéraires routiers réels (OSRM / Google Directions) à la place de la ligne directe.
- Guidage pas-à-pas (ouverture vers Google Maps / Waze via `Linking`).
- Purge/archivage des partitions `gps_traces` de plus de 12 mois.
- Support du pincement tactile sur la carte web.
