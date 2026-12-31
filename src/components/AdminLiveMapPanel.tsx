import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Building2,
  MapPin,
  Navigation,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react';
import {supabase} from '../lib/supabase';
import {adminGetLiveLocations, type LiveUserLocation} from '../services/api';
import {DRIVER_STATUS_META, formatDateTimeFR, ROLE_LABELS} from '../services/bookingLabels';
import {formatUserError} from '../utils/errorMessages';
import {NosyBeMap, type MapMarker} from './NosyBeMap';

type RoleFilter = 'ALL' | 'ADMIN' | 'FLEET_MANAGER' | 'DRIVER' | 'CLIENT';

interface AdminLiveMapPanelProps {
  isSuperAdmin: boolean;
  initialSelectedId?: string | null;
  initialRoleFilter?: RoleFilter;
}

function formatAgo(iso: string): string {
  const diffSec = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'À l’instant';
  const min = Math.round(diffSec / 60);
  if (min < 60) return `Il y a ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `Il y a ${h} h`;
  return formatDateTimeFR(iso);
}

export function AdminLiveMapPanel({
  isSuperAdmin,
  initialSelectedId = null,
  initialRoleFilter = 'ALL',
}: AdminLiveMapPanelProps) {
  const [locations, setLocations] = useState<LiveUserLocation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [roleFilter, setRoleFilter] = useState<RoleFilter>(initialRoleFilter);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId);
  const debounceRef = useRef<number | null>(null);

  useEffect(() => {
    if (initialSelectedId) setSelectedId(initialSelectedId);
  }, [initialSelectedId]);

  useEffect(() => {
    if (initialRoleFilter) {
      setRoleFilter(
        !isSuperAdmin && initialRoleFilter === 'ADMIN' ? 'ALL' : initialRoleFilter,
      );
    }
  }, [initialRoleFilter, isSuperAdmin]);

  const loadLocations = useCallback(
    async (silent = false) => {
      if (!silent) setRefreshing(true);
      try {
        const rows = await adminGetLiveLocations();
        // Défense en profondeur : un administrateur ne voit jamais Super Admin ni autres Admins
        const visible = isSuperAdmin
          ? rows
          : rows.filter(
              (r) =>
                r.role === 'CLIENT' || r.role === 'DRIVER' || r.role === 'FLEET_MANAGER',
            );
        setLocations(visible);
        setError(null);
      } catch (err) {
        setError(
          formatUserError(
            err,
            'Impossible de charger les positions temps réel pour le moment.',
          ),
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [isSuperAdmin],
  );

  useEffect(() => {
    void loadLocations(true);
  }, [loadLocations]);

  useEffect(() => {
    if (!supabase) return;
    const schedule = () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
      debounceRef.current = window.setTimeout(() => {
        void loadLocations(true);
      }, 800);
    };

    const channel = supabase
      .channel('admin-live-locations')
      .on(
        'postgres_changes',
        {event: '*', schema: 'public', table: 'user_locations'},
        schedule,
      )
      .on(
        'postgres_changes',
        {event: '*', schema: 'public', table: 'driver_locations'},
        schedule,
      )
      .subscribe();

    const interval = window.setInterval(() => {
      void loadLocations(true);
    }, 10000);

    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
      window.clearInterval(interval);
      void supabase?.removeChannel(channel);
    };
  }, [loadLocations]);

  const counts = useMemo(() => {
    return {
      ALL: locations.length,
      ADMIN: locations.filter((l) => l.role === 'ADMIN').length,
      FLEET_MANAGER: locations.filter((l) => l.role === 'FLEET_MANAGER').length,
      DRIVER: locations.filter((l) => l.role === 'DRIVER').length,
      CLIENT: locations.filter((l) => l.role === 'CLIENT').length,
    };
  }, [locations]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return locations.filter((l) => {
      if (roleFilter !== 'ALL' && l.role !== roleFilter) return false;
      if (!q) return true;
      return (
        l.name.toLowerCase().includes(q) ||
        l.email.toLowerCase().includes(q) ||
        (l.phone ?? '').toLowerCase().includes(q) ||
        (l.vehicle_plate ?? '').toLowerCase().includes(q)
      );
    });
  }, [locations, roleFilter, search]);

  const selected = useMemo(
    () => locations.find((l) => l.id === selectedId) ?? null,
    [locations, selectedId],
  );

  const markers = useMemo<MapMarker[]>(() => {
    return filtered.map((l) => ({
      id: l.id,
      lat: l.lat,
      lng: l.lng,
      kind:
        l.role === 'ADMIN' || l.role === 'SUPER_ADMIN'
          ? 'admin'
          : l.role === 'FLEET_MANAGER'
            ? 'fleet'
            : l.role === 'DRIVER'
              ? l.driver_status === 'offline'
                ? 'vehicle'
                : 'driver'
              : 'client',
      label: l.first_name || l.name.split(' ')[0] || l.email,
      active: l.id === selectedId,
    }));
  }, [filtered, selectedId]);

  const mapCenter = useMemo(() => {
    if (selected) {
      return {lat: selected.lat, lng: selected.lng, zoom: 15};
    }
    if (filtered[0]) {
      return {lat: filtered[0].lat, lng: filtered[0].lng, zoom: 12};
    }
    return {lat: -13.3688, lng: 48.245, zoom: 12};
  }, [filtered, selected]);

  const roleFilters: Array<{id: RoleFilter; label: string; dot: string}> = [
    {id: 'ALL', label: `Tous (${counts.ALL})`, dot: 'bg-[#043F46]'},
    ...(isSuperAdmin
      ? [{id: 'ADMIN' as const, label: `Admins (${counts.ADMIN})`, dot: 'bg-indigo-600'}]
      : []),
    {id: 'DRIVER', label: `Chauffeurs (${counts.DRIVER})`, dot: 'bg-[#0E7C94]'},
    {id: 'FLEET_MANAGER', label: `Flottes (${counts.FLEET_MANAGER})`, dot: 'bg-sky-600'},
    {id: 'CLIENT', label: `Clients (${counts.CLIENT})`, dot: 'bg-emerald-600'},
  ];

  return (
    <div className="space-y-4">
      {/* En-tête et filtres */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[#DCE6E9] bg-white p-4">
        <div>
          <h2 className="font-display text-base font-bold text-[#0F2027]">
            Suivi GPS temps réel des chauffeurs & utilisateurs
          </h2>
          <p className="text-xs text-[#667B83]">
            {isSuperAdmin
              ? 'Suivez en direct les chauffeurs, administrateurs, gestionnaires de flotte et clients sur carte interactive gratuite.'
              : 'Suivez en direct les chauffeurs, gestionnaires de flotte et clients sur carte interactive gratuite.'}
          </p>
        </div>
        <button
          type="button"
          disabled={refreshing}
          onClick={() => void loadLocations(false)}
          className="inline-flex h-10 items-center gap-1.5 rounded-full border border-[#DCE6E9] bg-white px-4 text-xs font-semibold text-[#0F2027] hover:bg-[#F4F7F8] disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          Actualiser
        </button>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-2xl bg-[#FDF4F3] px-4 py-3 text-xs font-medium text-[#9F2E24]"
        >
          {error}
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Colonne gauche : filtres + liste */}
        <aside className="space-y-3 lg:col-span-4">
          <div className="rounded-3xl border border-[#DCE6E9] bg-white p-4 space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#667B83]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher nom, e-mail, plaque…"
                className="h-10 w-full rounded-xl border border-[#CBD6DA] bg-white ps-9 pe-3 text-xs text-[#0F2027] placeholder:text-[#667B83] focus:border-[#043F46] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {roleFilters.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setRoleFilter(f.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                    roleFilter === f.id
                      ? 'bg-[#043F46] text-white'
                      : 'border border-[#DCE6E9] bg-white text-[#51666F] hover:bg-[#F4F7F8]'
                  }`}
                >
                  <span className={`h-2 w-2 rounded-full ${f.dot}`} />
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-[460px] space-y-2 overflow-y-auto pr-1">
            {loading ? (
              <div className="rounded-2xl border border-[#DCE6E9] bg-white p-6 text-center text-xs text-[#667B83]">
                Chargement des positions…
              </div>
            ) : filtered.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#CBD6DA] bg-white p-6 text-center text-xs text-[#667B83]">
                Aucune position partagée pour le moment.
                <br />
                Les repères apparaissent dès que les utilisateurs autorisent la localisation.
              </div>
            ) : (
              filtered.map((loc) => {
                const active = loc.id === selectedId;
                const badgeClass =
                  loc.role === 'ADMIN'
                    ? 'bg-indigo-100 text-indigo-800'
                    : loc.role === 'FLEET_MANAGER'
                      ? 'bg-sky-100 text-sky-800'
                      : loc.role === 'DRIVER'
                        ? 'bg-[#EEF6F7] text-[#043F46]'
                        : 'bg-[#E8F6EE] text-[#145C35]';

                return (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() => setSelectedId(loc.id)}
                    className={`w-full rounded-2xl border bg-white p-3.5 text-left transition-colors ${
                      active
                        ? 'border-[#0E7C94] ring-2 ring-[#0E7C94]/20'
                        : 'border-[#DCE6E9] hover:border-[#0E7C94]/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        {loc.role === 'ADMIN' || loc.role === 'SUPER_ADMIN' ? (
                          <ShieldCheck className="h-4 w-4 shrink-0 text-indigo-600" />
                        ) : loc.role === 'FLEET_MANAGER' ? (
                          <Building2 className="h-4 w-4 shrink-0 text-sky-600" />
                        ) : loc.role === 'DRIVER' ? (
                          <Navigation className="h-4 w-4 shrink-0 text-[#043F46]" />
                        ) : (
                          <UserRound className="h-4 w-4 shrink-0 text-emerald-600" />
                        )}
                        <span className="truncate text-xs font-bold text-[#0F2027]">
                          {loc.name}
                        </span>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${badgeClass}`}
                      >
                        {ROLE_LABELS[loc.role]}
                      </span>
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#667B83]">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3 text-[#0E7C94]" />
                        {formatAgo(loc.updated_at)}
                      </span>
                      {loc.driver_status && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${DRIVER_STATUS_META[loc.driver_status].badgeClass}`}
                        >
                          {DRIVER_STATUS_META[loc.driver_status].label}
                        </span>
                      )}
                      {loc.vehicle_plate && (
                        <span className="font-mono text-[10px] font-semibold text-[#51666F]">
                          {loc.vehicle_plate}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Colonne droite : Grande carte interactive gratuite */}
        <section className="space-y-3 lg:col-span-8">
          <div className="overflow-hidden rounded-3xl border border-[#DCE6E9] bg-white shadow-sm">
            <NosyBeMap
              centerLat={mapCenter.lat}
              centerLng={mapCenter.lng}
              zoom={mapCenter.zoom}
              markers={markers}
              onMarkerClick={(m) => setSelectedId(m.id)}
              heightClass="h-[460px] lg:h-[580px]"
              showLiveBadge
              hintLabel={
                markers.length === 0
                  ? 'En attente de positions GPS'
                  : `${markers.length} personne${markers.length > 1 ? 's' : ''} localisée${markers.length > 1 ? 's' : ''}`
              }
            />
          </div>

          {/* Fiche rapide de l'utilisateur sélectionné */}
          {selected && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#0E7C94]/40 bg-white px-4 py-3 text-xs">
              <div className="min-w-0">
                <p className="font-bold text-[#0F2027]">
                  {selected.name}{' '}
                  <span className="font-normal text-[#667B83]">
                    · {ROLE_LABELS[selected.role]}
                  </span>
                </p>
                <p className="mt-0.5 text-[11px] text-[#51666F]">
                  {selected.email}
                  {selected.phone ? (
                    <span className="ms-2 inline-flex items-center gap-1">
                      <Phone className="h-3 w-3" />
                      {selected.phone}
                    </span>
                  ) : null}
                  {selected.vehicle_type
                    ? ` · ${selected.vehicle_type}${selected.vehicle_plate ? ` (${selected.vehicle_plate})` : ''}`
                    : ''}
                </p>
                <p className="mt-0.5 font-mono text-[10px] text-[#667B83]">
                  {selected.lat.toFixed(5)}, {selected.lng.toFixed(5)}
                  {selected.accuracy_m ? ` · ±${Math.round(selected.accuracy_m)} m` : ''}
                  {typeof selected.speed_kmh === 'number' && selected.speed_kmh >= 1
                    ? ` · ${Math.round(selected.speed_kmh)} km/h`
                    : ''}
                  {' · '}
                  {formatAgo(selected.updated_at)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                aria-label="Fermer la fiche"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[#51666F] hover:bg-[#F4F7F8]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
