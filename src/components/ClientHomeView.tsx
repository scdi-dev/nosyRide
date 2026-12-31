import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowRight,
  CalendarClock,
  LocateFixed,
  MapPin,
  Search,
  Star,
} from 'lucide-react';
import {supabase} from '../lib/supabase';
import {formatUserError} from '../utils/errorMessages';
import {
  createBookingRequest,
  estimatePrice,
  getMyBookings,
  getNearbyVehicles,
  listCustomFields,
  listVehicleCategories,
  type BookingSummary,
  type CustomFieldDefinition,
  type NearbyVehicle,
  type PriceEstimateRow,
  type SupabasePaymentMethod,
  type VehicleCategory,
} from '../services/api';
import {
  NOSY_BE_LANDMARKS,
  reverseGeocode,
  searchPlaces,
  type GeoPlace,
} from '../services/geocoding';
import {
  BOOKING_STATUS_META,
  formatMGA,
  PAYMENT_METHOD_LABELS,
} from '../services/bookingLabels';
import {NosyBeMap, type MapMarker} from './NosyBeMap';
import {VehicleIcon} from './VehicleIcon';
import {CustomFieldsForm, validateCustomFields} from './CustomFieldsForm';

interface ClientHomeViewProps {
  onBookingCreated: (bookingId: string) => void;
  onOpenBooking: (bookingId: string) => void;
}

const DEFAULT_PICKUP = NOSY_BE_LANDMARKS[0]; // Port de Hell-Ville
const DEFAULT_DROPOFF = NOSY_BE_LANDMARKS[2]; // Plage d’Ambatoloaka

export function ClientHomeView({
  onBookingCreated,
  onOpenBooking,
}: ClientHomeViewProps) {
  const [categories, setCategories] = useState<VehicleCategory[]>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('');
  const [estimates, setEstimates] = useState<PriceEstimateRow[]>([]);
  const [nearby, setNearby] = useState<NearbyVehicle[]>([]);
  const [activeBooking, setActiveBooking] = useState<BookingSummary | null>(null);

  const [userCoords, setUserCoords] = useState<{lat: number; lng: number} | null>(null);
  const [locating, setLocating] = useState(false);

  const [pickup, setPickup] = useState<GeoPlace>(DEFAULT_PICKUP);
  const [dropoff, setDropoff] = useState<GeoPlace>(DEFAULT_DROPOFF);
  const [mapPickTarget, setMapPickTarget] = useState<'pickup' | 'dropoff'>('dropoff');

  const [searchTarget, setSearchTarget] = useState<'pickup' | 'dropoff' | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GeoPlace[]>(NOSY_BE_LANDMARKS);
  const [searching, setSearching] = useState(false);

  const [serviceType, setServiceType] = useState<'immediate' | 'scheduled'>('immediate');
  const [scheduledAt, setScheduledAt] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<SupabasePaymentMethod>('mvola');
  const [notes, setNotes] = useState('');
  const [customFields, setCustomFields] = useState<CustomFieldDefinition[]>([]);
  const [customValues, setCustomValues] = useState<Record<string, unknown>>({});

  const [estimating, setEstimating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{type: 'ok' | 'err'; text: string} | null>(null);

  const debounceNearbyRef = useRef<number | null>(null);

  const loadCategories = useCallback(async () => {
    try {
      const [list, fields] = await Promise.all([
        listVehicleCategories(),
        listCustomFields('CLIENT', 'booking'),
      ]);
      setCategories(list);
      setCustomFields(fields);
      if (list[0]) {
        setSelectedCategoryId((prev) => prev || list[0].id);
      }
    } catch (err) {
      setNotice({
        type: 'err',
        text:
          formatUserError(err, 'Impossible de charger les types de véhicules pour le moment.'),
      });
    }
  }, []);

  const loadNearby = useCallback(async () => {
    const center = userCoords ?? {lat: pickup.lat, lng: pickup.lng};
    try {
      const list = await getNearbyVehicles({
        lat: center.lat,
        lng: center.lng,
        radiusKm: 10,
        categoryId: null,
      });
      setNearby(list);
    } catch {
      setNearby([]);
    }
  }, [pickup.lat, pickup.lng, userCoords]);

  const loadActiveBooking = useCallback(async () => {
    try {
      const list = await getMyBookings();
      const active =
        list.find((b) =>
          ['requested', 'offered', 'accepted', 'in_progress'].includes(b.status),
        ) ?? null;
      setActiveBooking(active);
    } catch {
      setActiveBooking(null);
    }
  }, []);

  const refreshEstimate = useCallback(async () => {
    setEstimating(true);
    try {
      const rows = await estimatePrice({
        pickupLat: pickup.lat,
        pickupLng: pickup.lng,
        dropoffLat: dropoff.lat,
        dropoffLng: dropoff.lng,
        categoryId: null,
      });
      setEstimates(rows);
      if (rows[0]) {
        setSelectedCategoryId((prev) =>
          rows.some((r) => r.category_id === prev) ? prev : rows[0].category_id,
        );
      }
    } catch (err) {
      setEstimates([]);
      setNotice({
        type: 'err',
        text:
          formatUserError(err, 'Impossible de calculer le tarif estimé pour le moment.'),
      });
    } finally {
      setEstimating(false);
    }
  }, [pickup.lat, pickup.lng, dropoff.lat, dropoff.lng]);

  useEffect(() => {
    void loadCategories();
    void loadActiveBooking();
  }, [loadCategories, loadActiveBooking]);

  useEffect(() => {
    void refreshEstimate();
  }, [refreshEstimate]);

  useEffect(() => {
    void loadNearby();
  }, [loadNearby]);

  // Realtime home-live (debounce 500 ms sur driver_locations + bookings)
  useEffect(() => {
    if (!supabase) return;
    const channel = supabase
      .channel('home-live')
      .on(
        'postgres_changes',
        {event: '*', schema: 'public', table: 'driver_locations'},
        () => {
          if (debounceNearbyRef.current) window.clearTimeout(debounceNearbyRef.current);
          debounceNearbyRef.current = window.setTimeout(() => {
            void loadNearby();
          }, 500);
        },
      )
      .on('postgres_changes', {event: '*', schema: 'public', table: 'bookings'}, () => {
        void loadActiveBooking();
      })
      .subscribe();

    return () => {
      if (debounceNearbyRef.current) window.clearTimeout(debounceNearbyRef.current);
      void supabase?.removeChannel(channel);
    };
  }, [loadNearby, loadActiveBooking]);

  // Recherche de lieux (Nominatim + repères locaux)
  useEffect(() => {
    if (!searchTarget) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setSearching(true);
      void searchPlaces(searchQuery)
        .then((res) => {
          if (!cancelled) setSearchResults(res);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery, searchTarget]);

  const handleLocateMe = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setNotice({
        type: 'err',
        text: 'La géolocalisation n’est pas disponible sur ce navigateur.',
      });
      return;
    }
    setLocating(true);
    setNotice(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const {latitude, longitude} = pos.coords;
        setUserCoords({lat: latitude, lng: longitude});
        const label = await reverseGeocode(latitude, longitude);
        setPickup({
          id: 'gps-me',
          label,
          subtitle: 'Ma position actuelle',
          lat: latitude,
          lng: longitude,
          source: 'nominatim',
        });
        setLocating(false);
      },
      () => {
        setLocating(false);
        setNotice({
          type: 'err',
          text: 'Impossible d’obtenir votre position GPS. Vérifiez les autorisations.',
        });
      },
      {enableHighAccuracy: true, timeout: 8000},
    );
  };

  const handleMapClick = async (lat: number, lng: number) => {
    const label = await reverseGeocode(lat, lng);
    const picked: GeoPlace = {
      id: `map-${Date.now()}`,
      label,
      subtitle: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
      lat,
      lng,
      source: 'nominatim',
    };
    if (mapPickTarget === 'pickup') {
      setPickup(picked);
    } else {
      setDropoff(picked);
    }
  };

  const handleSubmitBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    if (!selectedCategoryId) {
      setNotice({type: 'err', text: 'Veuillez sélectionner une catégorie de véhicule.'});
      return;
    }
    const samePoint =
      Math.abs(pickup.lat - dropoff.lat) < 0.0005 &&
      Math.abs(pickup.lng - dropoff.lng) < 0.0005;
    if (samePoint) {
      setNotice({
        type: 'err',
        text: 'Le point de départ et la destination doivent être différents.',
      });
      return;
    }
    if (serviceType === 'scheduled') {
      if (!scheduledAt) {
        setNotice({
          type: 'err',
          text: 'Veuillez choisir une date et heure pour la course planifiée.',
        });
        return;
      }
      if (new Date(scheduledAt).getTime() <= Date.now()) {
        setNotice({
          type: 'err',
          text: 'La date et l’heure planifiées doivent être dans le futur.',
        });
        return;
      }
    }
    const customError = validateCustomFields(customFields, customValues);
    if (customError) {
      setNotice({type: 'err', text: customError});
      return;
    }
    setSubmitting(true);
    try {
      const booking = await createBookingRequest({
        pickupLat: pickup.lat,
        pickupLng: pickup.lng,
        dropoffLat: dropoff.lat,
        dropoffLng: dropoff.lng,
        categoryId: selectedCategoryId,
        paymentMethod,
        pickupAddress: pickup.label,
        dropoffAddress: dropoff.label,
        serviceType,
        scheduledAt:
          serviceType === 'scheduled' && scheduledAt
            ? new Date(scheduledAt).toISOString()
            : null,
        notes: notes.trim() || null,
        customData: customValues,
      });
      setNotes('');
      setCustomValues({});
      await loadActiveBooking();
      setNotice({type: 'ok', text: 'Demande de course créée !'});
      onBookingCreated(booking.id);
    } catch (err) {
      setNotice({
        type: 'err',
        text:
          formatUserError(err, 'Impossible d’enregistrer votre réservation pour le moment.'),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const markers: MapMarker[] = useMemo(() => {
    const list: MapMarker[] = [
      {
        id: 'pickup',
        lat: pickup.lat,
        lng: pickup.lng,
        kind: 'pickup',
        label: 'Départ',
      },
      {
        id: 'dropoff',
        lat: dropoff.lat,
        lng: dropoff.lng,
        kind: 'dropoff',
        label: 'Arrivée',
      },
    ];
    if (userCoords) {
      list.push({
        id: 'user',
        lat: userCoords.lat,
        lng: userCoords.lng,
        kind: 'user',
      });
    }
    nearby.forEach((v) => {
      list.push({
        id: `veh-${v.driver_id}`,
        lat: v.lat,
        lng: v.lng,
        kind: 'vehicle',
      });
    });
    return list;
  }, [pickup, dropoff, userCoords, nearby]);

  const selectedEstimate = estimates.find((e) => e.category_id === selectedCategoryId);

  return (
    <div className="space-y-4">
      {/* Bannière course active */}
      {activeBooking && (
        <button
          type="button"
          onClick={() => onOpenBooking(activeBooking.id)}
          className="flex w-full items-center justify-between gap-3 rounded-3xl border border-[#0E7C94]/40 bg-[#EEF6F7] px-5 py-3.5 text-left transition-colors hover:bg-[#E1F0F2]"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${BOOKING_STATUS_META[activeBooking.status].badgeClass}`}
              >
                {BOOKING_STATUS_META[activeBooking.status].label}
              </span>
              <span className="text-xs font-bold text-[#043F46]">
                {formatMGA(activeBooking.final_price ?? activeBooking.estimated_price)}
              </span>
            </div>
            <p className="mt-1 truncate text-xs text-[#0F2027]">
              {activeBooking.pickup_address || 'Départ'} →{' '}
              {activeBooking.dropoff_address || 'Arrivée'}
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-[#043F46]">
            Suivre <ArrowRight className="h-4 w-4" />
          </span>
        </button>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Colonne gauche : formulaire réservation */}
        <form
          onSubmit={(e) => void handleSubmitBooking(e)}
          className="space-y-4 rounded-3xl border border-[#DCE6E9] bg-white p-5 lg:col-span-5"
        >
          <div>
            <h1 className="font-display text-xl font-bold text-[#0F2027]">
              Réserver à Nosy Be
            </h1>
            <p className="text-xs text-[#667B83]">
              {nearby.length} véhicule{nearby.length > 1 ? 's' : ''} en ligne à proximité
            </p>
          </div>

          {/* Départ / Destination */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSearchTarget('pickup');
                  setSearchQuery('');
                  setSearchResults(NOSY_BE_LANDMARKS);
                }}
                className="flex h-12 min-w-0 flex-1 items-center gap-2.5 rounded-2xl border border-[#CBD6DA] bg-[#F9FBFC] px-3.5 text-left transition-colors hover:border-[#043F46]"
              >
                <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#0E7C94]" />
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-[#0F2027]">
                  {pickup.label}
                </span>
                <Search className="h-4 w-4 shrink-0 text-[#667B83]" />
              </button>
              <button
                type="button"
                onClick={handleLocateMe}
                disabled={locating}
                aria-label="Utiliser ma position GPS"
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#CBD6DA] bg-white text-[#043F46] hover:bg-[#EEF6F7] disabled:opacity-50"
              >
                <LocateFixed className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setSearchTarget('dropoff');
                setSearchQuery('');
                setSearchResults(NOSY_BE_LANDMARKS);
              }}
              className="flex h-12 w-full items-center gap-2.5 rounded-2xl border border-[#CBD6DA] bg-[#F9FBFC] px-3.5 text-left transition-colors hover:border-[#043F46]"
            >
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#D97706]" />
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-[#0F2027]">
                {dropoff.label}
              </span>
              <Search className="h-4 w-4 shrink-0 text-[#667B83]" />
            </button>

            <div className="flex items-center gap-2 text-[11px]">
              <span className="text-[#667B83]">Clic sur la carte définit :</span>
              <button
                type="button"
                onClick={() => setMapPickTarget('pickup')}
                className={`rounded-full px-2.5 py-1 font-semibold ${
                  mapPickTarget === 'pickup'
                    ? 'bg-[#0E7C94] text-white'
                    : 'bg-[#F4F7F8] text-[#51666F]'
                }`}
              >
                Départ
              </button>
              <button
                type="button"
                onClick={() => setMapPickTarget('dropoff')}
                className={`rounded-full px-2.5 py-1 font-semibold ${
                  mapPickTarget === 'dropoff'
                    ? 'bg-[#D97706] text-white'
                    : 'bg-[#F4F7F8] text-[#51666F]'
                }`}
              >
                Arrivée
              </button>
            </div>
          </div>

          {/* Recherche de lieu (panel intégré) */}
          {searchTarget && (
            <div className="rounded-2xl border border-[#043F46]/30 bg-[#F4F7F8] p-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-[#043F46]">
                <span>
                  Choisir {searchTarget === 'pickup' ? 'le départ' : 'la destination'}
                </span>
                <button
                  type="button"
                  onClick={() => setSearchTarget(null)}
                  className="text-[#51666F] hover:text-[#0F2027]"
                >
                  Fermer
                </button>
              </div>
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Ex. Ambatoloaka, Fascene, Hell-Ville…"
                className="h-10 w-full rounded-xl border border-[#CBD6DA] bg-white px-3 text-sm focus:border-[#043F46] focus:outline-none"
              />
              <div className="max-h-44 space-y-1 overflow-y-auto">
                {searching && (
                  <p className="py-2 text-center text-[11px] text-[#667B83]">
                    Recherche OpenStreetMap…
                  </p>
                )}
                {searchResults.map((place) => (
                  <button
                    key={place.id}
                    type="button"
                    onClick={() => {
                      if (searchTarget === 'pickup') setPickup(place);
                      else setDropoff(place);
                      setSearchTarget(null);
                    }}
                    className="flex w-full items-start gap-2 rounded-xl bg-white px-3 py-2 text-left text-xs hover:bg-[#EEF6F7]"
                  >
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0E7C94]" />
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[#0F2027]">
                        {place.label}
                      </p>
                      {place.subtitle && (
                        <p className="truncate text-[10px] text-[#667B83]">
                          {place.subtitle}
                        </p>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Sélecteur types de véhicules (Bajaja / Taxi / Moto + ajout libre Super Admin) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-[#0F2027]">
                Type de véhicule & tarif estimé
              </p>
              {estimating && (
                <span className="text-[11px] text-[#667B83]">Calcul…</span>
              )}
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:grid-cols-1">
              {(estimates.length > 0
                ? estimates
                : categories.map((c) => ({
                    category_id: c.id,
                    category_label: c.label,
                    distance_km: 0,
                    base_fare: 0,
                    per_km_rate: 0,
                    minimum_fare: 0,
                    estimated_price: 0,
                    currency: 'MGA',
                  }))
              ).map((row) => {
                const active = selectedCategoryId === row.category_id;
                const catMeta = categories.find((c) => c.id === row.category_id);
                const iconKey =
                  catMeta?.icon_key ??
                  (catMeta?.code?.toLowerCase() === 'bajaja'
                    ? 'bajaja'
                    : catMeta?.code?.toLowerCase() === 'taxi'
                      ? 'taxi'
                      : catMeta?.code?.toLowerCase() === 'moto'
                        ? 'moto'
                        : 'car');
                return (
                  <button
                    key={row.category_id}
                    type="button"
                    onClick={() => setSelectedCategoryId(row.category_id)}
                    className={`flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-3 text-left transition-colors ${
                      active
                        ? 'border-[#043F46] bg-[#EEF6F7] shadow-sm'
                        : 'border-[#DCE6E9] bg-white hover:bg-[#F4F7F8]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                          active
                            ? 'bg-[#043F46] text-white'
                            : 'bg-[#F4F7F8] text-[#043F46]'
                        }`}
                      >
                        <VehicleIcon iconKey={iconKey} className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-[#0F2027]">
                          {row.category_label}
                        </p>
                        <p className="truncate text-[11px] text-[#667B83]">
                          {catMeta
                            ? `${catMeta.base_capacity} place${catMeta.base_capacity > 1 ? 's' : ''}`
                            : ''}
                          {row.distance_km > 0 ? ` · ${row.distance_km} km` : ''}
                        </p>
                        {catMeta?.description && (
                          <p className="truncate text-[10px] text-[#7D9199]">
                            {catMeta.description}
                          </p>
                        )}
                      </div>
                    </div>
                    <span className="font-display text-sm font-bold text-[#043F46] shrink-0">
                      {row.estimated_price > 0 ? formatMGA(row.estimated_price) : '—'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Immédiat / Planifié + Paiement */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setServiceType('immediate')}
              className={`h-10 rounded-xl border text-xs font-semibold transition-colors ${
                serviceType === 'immediate'
                  ? 'border-[#043F46] bg-[#043F46] text-white'
                  : 'border-[#CBD6DA] bg-white text-[#51666F]'
              }`}
            >
              Immédiat
            </button>
            <button
              type="button"
              onClick={() => setServiceType('scheduled')}
              className={`inline-flex h-10 items-center justify-center gap-1 rounded-xl border text-xs font-semibold transition-colors ${
                serviceType === 'scheduled'
                  ? 'border-[#043F46] bg-[#043F46] text-white'
                  : 'border-[#CBD6DA] bg-white text-[#51666F]'
              }`}
            >
              <CalendarClock className="h-3.5 w-3.5" />
              <span>Planifié</span>
            </button>
          </div>

          {serviceType === 'scheduled' && (
            <input
              type="datetime-local"
              value={scheduledAt}
              min={new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
                .toISOString()
                .slice(0, 16)}
              onChange={(e) => setScheduledAt(e.target.value)}
              className="h-11 w-full rounded-2xl border border-[#CBD6DA] px-3 text-sm"
            />
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#51666F]">
              Moyen de paiement
            </label>
            <select
              value={paymentMethod}
              onChange={(e) =>
                setPaymentMethod(e.target.value as SupabasePaymentMethod)
              }
              className="h-11 w-full rounded-2xl border border-[#CBD6DA] bg-white px-3 text-sm font-medium text-[#0F2027]"
            >
              {(Object.keys(PAYMENT_METHOD_LABELS) as SupabasePaymentMethod[]).map(
                (m) => (
                  <option key={m} value={m}>
                    {PAYMENT_METHOD_LABELS[m]}
                  </option>
                ),
              )}
            </select>
          </div>

          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Note pour le chauffeur (bagages, point précis…)"
            maxLength={300}
            className="h-11 w-full rounded-2xl border border-[#CBD6DA] px-3.5 text-sm"
          />

          {customFields.length > 0 && (
            <div className="space-y-2 rounded-2xl border border-[#E6ECEE] bg-[#F9FBFC] p-3.5">
              <p className="text-[11px] font-bold uppercase tracking-wide text-[#51666F]">
                Informations complémentaires
              </p>
              <CustomFieldsForm
                fields={customFields}
                values={customValues}
                compact
                onChange={(key, value) =>
                  setCustomValues((prev) => ({...prev, [key]: value}))
                }
              />
            </div>
          )}

          {notice && (
            <p
              role={notice.type === 'err' ? 'alert' : 'status'}
              className={`rounded-xl px-3.5 py-2.5 text-xs font-medium ${
                notice.type === 'err'
                  ? 'bg-[#FDF4F3] text-[#9F2E24]'
                  : 'bg-[#E8F6EE] text-[#145C35]'
              }`}
            >
              {notice.text}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting || !selectedCategoryId}
            className="flex h-[52px] w-full items-center justify-center rounded-full bg-[#043F46] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#06555F] disabled:opacity-50"
          >
            {submitting
              ? 'Envoi de la demande…'
              : selectedEstimate
                ? `Commander · ${formatMGA(selectedEstimate.estimated_price)}`
                : 'Commander une course'}
          </button>
        </form>

        {/* Colonne droite : carte OpenStreetMap + chauffeurs proches */}
        <div className="space-y-4 lg:col-span-7">
          <NosyBeMap
            centerLat={(pickup.lat + dropoff.lat) / 2}
            centerLng={(pickup.lng + dropoff.lng) / 2}
            zoom={12}
            markers={markers}
            routePoints={[
              {lat: pickup.lat, lng: pickup.lng},
              {lat: dropoff.lat, lng: dropoff.lng},
            ]}
            heightClass="h-[340px] sm:h-[420px] lg:h-[490px]"
            onMapClick={(lat, lng) => void handleMapClick(lat, lng)}
            onRecenter={handleLocateMe}
            locating={locating}
            hintLabel={`Cliquer sur la carte → ${mapPickTarget === 'pickup' ? 'Départ' : 'Arrivée'}`}
          />

          {nearby.length > 0 && (
            <div className="rounded-3xl border border-[#DCE6E9] bg-white p-4">
              <p className="text-xs font-bold text-[#0F2027]">
                Chauffeurs proches ({nearby.length})
              </p>
              <div className="mt-2.5 flex gap-2.5 overflow-x-auto pb-1">
                {nearby.slice(0, 8).map((v) => (
                  <div
                    key={v.driver_id}
                    className="min-w-[175px] shrink-0 rounded-2xl border border-[#E6ECEE] bg-[#F9FBFC] p-3 text-xs"
                  >
                    <p className="truncate font-bold text-[#0F2027]">
                      {v.first_name} {v.last_name}
                    </p>
                    <p className="text-[11px] text-[#667B83]">
                      {v.category_label} · {v.plate_number}
                    </p>
                    <div className="mt-1.5 flex items-center justify-between text-[11px]">
                      <span className="inline-flex items-center gap-1 font-semibold text-[#8A5A00]">
                        <Star className="h-3 w-3 fill-[#E6B24C] text-[#E6B24C]" />
                        {Number(v.rating || 0).toFixed(1)}
                      </span>
                      <span className="font-semibold text-[#043F46]">
                        {Number(v.distance_km).toFixed(1)} km
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
