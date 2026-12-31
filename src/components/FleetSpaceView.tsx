import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Building2,
  Check,
  Clock,
  Copy,
  KeyRound,
  MapPin,
  Pencil,
  Phone,
  RefreshCw,
  Search,
  Star,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {supabase} from '../lib/supabase';
import {
  fleetGetDriverRides,
  fleetUnlinkDriver,
  getMyFleetDashboard,
  updateMyFleetCompany,
  type DriverAvailabilityStatus,
  type FleetDashboardData,
  type FleetDriverRecord,
  type FleetDriverRide,
} from '../services/api';
import {
  BOOKING_STATUS_META,
  DRIVER_STATUS_META,
  formatDateTimeFR,
  formatMGA,
  PAYMENT_METHOD_LABELS,
} from '../services/bookingLabels';
import {formatUserError} from '../utils/errorMessages';
import {NosyBeMap, type MapMarker} from './NosyBeMap';
import {VehicleIcon} from './VehicleIcon';

type StatusFilter = 'all' | 'online' | 'busy' | 'offline';

function formatRelativeTime(iso: string | null): string {
  if (!iso) return 'Jamais localisé';
  const diffSec = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'À l’instant';
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `Il y a ${diffMin} min`;
  const diffH = Math.round(diffMin / 60);
  if (diffH < 24) return `Il y a ${diffH} h`;
  return formatDateTimeFR(iso);
}

export function FleetSpaceView() {
  const [data, setData] = useState<FleetDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<{type: 'ok' | 'err'; text: string} | null>(null);

  const [copied, setCopied] = useState(false);
  const [editingCompany, setEditingCompany] = useState(false);
  const [companyDraft, setCompanyDraft] = useState('');
  const [savingCompany, setSavingCompany] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null);
  const [confirmUnlinkId, setConfirmUnlinkId] = useState<string | null>(null);
  const [busyDriverId, setBusyDriverId] = useState<string | null>(null);

  const [ridesModalDriver, setRidesModalDriver] = useState<FleetDriverRecord | null>(null);
  const [rides, setRides] = useState<FleetDriverRide[]>([]);
  const [ridesLoading, setRidesLoading] = useState(false);

  const [mobilePanel, setMobilePanel] = useState<'drivers' | 'map'>('drivers');
  const debounceRef = useRef<number | null>(null);

  const loadDashboard = useCallback(async (silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const res = await getMyFleetDashboard();
      setData(res);
      setCompanyDraft(res.manager.company_name || '');
    } catch (err) {
      setNotice({
        type: 'err',
        text: formatUserError(
          err,
          'Impossible de charger votre espace flotte pour le moment.',
        ),
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard(true);
  }, [loadDashboard]);

  // Actualisation temps réel des positions GPS, statuts et courses des chauffeurs liés
  useEffect(() => {
    if (!supabase) return;
    const scheduleReload = () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
      debounceRef.current = window.setTimeout(() => {
        void loadDashboard(true);
      }, 600);
    };

    const channel = supabase
      .channel('fleet-manager-live')
      .on(
        'postgres_changes',
        {event: '*', schema: 'public', table: 'driver_locations'},
        scheduleReload,
      )
      .on(
        'postgres_changes',
        {event: '*', schema: 'public', table: 'drivers'},
        scheduleReload,
      )
      .on(
        'postgres_changes',
        {event: '*', schema: 'public', table: 'bookings'},
        scheduleReload,
      )
      .subscribe();

    const interval = window.setInterval(() => {
      void loadDashboard(true);
    }, 15000);

    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
      window.clearInterval(interval);
      void supabase?.removeChannel(channel);
    };
  }, [loadDashboard]);

  const handleCopyKey = async () => {
    if (!data?.manager.fleet_key) return;
    try {
      await navigator.clipboard.writeText(data.manager.fleet_key);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setNotice({
        type: 'err',
        text: 'Sélectionnez la clé manuellement pour la copier.',
      });
    }
  };

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCompany(true);
    setNotice(null);
    try {
      const updated = await updateMyFleetCompany(companyDraft);
      setData((prev) => (prev ? {...prev, manager: updated} : prev));
      setEditingCompany(false);
      setNotice({type: 'ok', text: 'Nom de la flotte mis à jour.'});
    } catch (err) {
      setNotice({
        type: 'err',
        text: formatUserError(err, 'Impossible de mettre à jour le nom de la flotte.'),
      });
    } finally {
      setSavingCompany(false);
    }
  };

  const handleUnlink = async (driver: FleetDriverRecord) => {
    setBusyDriverId(driver.id);
    setNotice(null);
    try {
      await fleetUnlinkDriver(driver.id);
      setConfirmUnlinkId(null);
      if (selectedDriverId === driver.id) setSelectedDriverId(null);
      await loadDashboard(true);
      setNotice({
        type: 'ok',
        text: `${driver.name} a été retiré de votre flotte.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: formatUserError(err, 'Impossible de retirer ce chauffeur.'),
      });
    } finally {
      setBusyDriverId(null);
    }
  };

  const openDriverRides = async (driver: FleetDriverRecord) => {
    setRidesModalDriver(driver);
    setRides([]);
    setRidesLoading(true);
    try {
      const rows = await fleetGetDriverRides(driver.id);
      setRides(rows);
    } catch (err) {
      setNotice({
        type: 'err',
        text: formatUserError(
          err,
          'Impossible de charger l’historique de ce chauffeur.',
        ),
      });
      setRidesModalDriver(null);
    } finally {
      setRidesLoading(false);
    }
  };

  const filteredDrivers = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.drivers.filter((d) => {
      if (statusFilter === 'online' && d.status !== 'online') return false;
      if (statusFilter === 'busy' && d.status !== 'busy') return false;
      if (
        statusFilter === 'offline' &&
        d.status !== 'offline' &&
        d.status !== 'suspended'
      ) {
        return false;
      }
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.email.toLowerCase().includes(q) ||
        (d.vehicle_plate ?? '').toLowerCase().includes(q) ||
        (d.category_label ?? '').toLowerCase().includes(q) ||
        (d.phone ?? '').toLowerCase().includes(q)
      );
    });
  }, [data, search, statusFilter]);

  const mapMarkers = useMemo<MapMarker[]>(() => {
    if (!data) return [];
    return data.drivers
      .filter((d) => d.lat !== null && d.lng !== null)
      .map((d) => ({
        id: d.id,
        lat: d.lat as number,
        lng: d.lng as number,
        kind: d.status === 'busy' || d.status === 'online' ? 'driver' : 'vehicle',
        label: `${d.first_name || d.name}${d.vehicle_plate ? ` · ${d.vehicle_plate}` : ''}`,
      }));
  }, [data]);

  const selectedDriver = useMemo(
    () => data?.drivers.find((d) => d.id === selectedDriverId) ?? null,
    [data, selectedDriverId],
  );

  const mapCenter = useMemo(() => {
    if (selectedDriver && selectedDriver.lat !== null && selectedDriver.lng !== null) {
      return {lat: selectedDriver.lat, lng: selectedDriver.lng, zoom: 15};
    }
    const firstLocated = mapMarkers[0];
    if (firstLocated) {
      return {lat: firstLocated.lat, lng: firstLocated.lng, zoom: 13};
    }
    return {lat: -13.3688, lng: 48.245, zoom: 12};
  }, [selectedDriver, mapMarkers]);

  if (loading) {
    return (
      <div className="rounded-3xl border border-[#DCE6E9] bg-white p-10 text-center text-sm text-[#51666F]">
        Chargement de votre espace flotte…
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-3xl border border-[#DCE6E9] bg-white p-8 text-center">
        <p className="text-sm font-medium text-[#9F2E24]">
          {notice?.text || 'Impossible de charger votre flotte.'}
        </p>
        <button
          type="button"
          onClick={() => void loadDashboard(false)}
          className="mt-4 inline-flex h-10 items-center gap-2 rounded-full bg-[#0B3138] px-5 text-xs font-semibold text-white"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Réessayer
        </button>
      </div>
    );
  }

  const {manager, stats, drivers} = data;

  return (
    <div className="space-y-5">
      {/* === EN-TÊTE FLOTTE + CLÉ PERMANENTE === */}
      <div className="rounded-3xl bg-[#0B3138] p-5 text-white shadow-lg sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <Building2 className="h-5 w-5 text-[#5ED1E5] shrink-0" />
              {editingCompany ? (
                <form
                  onSubmit={(e) => void handleSaveCompany(e)}
                  className="flex flex-wrap items-center gap-2"
                >
                  <input
                    type="text"
                    value={companyDraft}
                    onChange={(e) => setCompanyDraft(e.target.value)}
                    placeholder="Nom de votre flotte"
                    maxLength={80}
                    autoFocus
                    className="h-9 rounded-xl border border-white/25 bg-white/10 px-3 text-sm font-semibold text-white placeholder:text-slate-300 focus:border-[#5ED1E5] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={savingCompany}
                    className="inline-flex h-9 items-center gap-1 rounded-full bg-[#0E7C94] px-3.5 text-xs font-semibold text-white hover:bg-[#0B667A]"
                  >
                    <Check className="h-3.5 w-3.5" />
                    OK
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCompany(false);
                      setCompanyDraft(manager.company_name || '');
                    }}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-slate-200 hover:bg-white/20"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </form>
              ) : (
                <>
                  <h1 className="font-display text-xl font-bold truncate">
                    {manager.company_name || 'Ma flotte nosyRide'}
                  </h1>
                  <button
                    type="button"
                    onClick={() => setEditingCompany(true)}
                    aria-label="Modifier le nom de la flotte"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-slate-200 transition-colors hover:bg-white/20"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-300">
              Suivez vos chauffeurs, leurs revenus et leurs positions en temps réel.
            </p>
          </div>

          {/* Carte clé permanente de flotte */}
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#5ED1E5]/30 bg-white/10 px-4 py-2.5 backdrop-blur">
            <KeyRound className="h-4 w-4 text-[#5ED1E5] shrink-0" />
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#A9E8F2]">
                Clé permanente de flotte
              </p>
              <p className="font-mono text-base font-bold tracking-wider text-white select-all">
                {manager.fleet_key}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyKey()}
              className="ms-1 inline-flex h-9 items-center gap-1.5 rounded-full bg-[#5ED1E5] px-3.5 text-xs font-bold text-[#0B3138] transition-colors hover:bg-[#82DEF0]"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Copiée
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copier
                </>
              )}
            </button>
          </div>
        </div>

        {/* KPIs compacts */}
        <div className="mt-5 grid grid-cols-2 gap-3 border-t border-white/15 pt-4 sm:grid-cols-4">
          <div className="rounded-2xl bg-white/8 p-3">
            <p className="inline-flex items-center gap-1.5 text-[11px] text-slate-300">
              <Users className="h-3.5 w-3.5 text-[#5ED1E5]" />
              Chauffeurs liés
            </p>
            <p className="mt-0.5 font-display text-2xl font-bold text-white tabular-nums">
              {stats.total_drivers}
            </p>
          </div>
          <div className="rounded-2xl bg-white/8 p-3">
            <p className="text-[11px] text-slate-300">En ligne / En course</p>
            <p className="mt-0.5 font-display text-2xl font-bold text-emerald-300 tabular-nums">
              {stats.online_drivers + stats.busy_drivers}
              <span className="ms-1.5 text-xs font-medium text-slate-300">
                ({stats.online_drivers} disp. · {stats.busy_drivers} course)
              </span>
            </p>
          </div>
          <div className="rounded-2xl bg-white/8 p-3">
            <p className="text-[11px] text-slate-300">Courses aujourd’hui</p>
            <p className="mt-0.5 font-display text-2xl font-bold text-white tabular-nums">
              {stats.today_rides}
              <span className="ms-1.5 text-xs font-medium text-slate-300">
                / {stats.total_rides} total
              </span>
            </p>
          </div>
          <div className="rounded-2xl bg-white/8 p-3">
            <p className="inline-flex items-center gap-1.5 text-[11px] text-slate-300">
              <Wallet className="h-3.5 w-3.5 text-emerald-300" />
              Revenus nets
            </p>
            <p className="mt-0.5 font-display text-xl font-bold text-emerald-300 tabular-nums">
              {formatMGA(stats.net_earnings)}
            </p>
            <p className="text-[10px] text-slate-300 tabular-nums">
              Brut : {formatMGA(stats.gross_revenue)}
            </p>
          </div>
        </div>
      </div>

      {notice && (
        <div
          role={notice.type === 'err' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-xs font-medium ${
            notice.type === 'err'
              ? 'bg-[#FDF4F3] text-[#9F2E24]'
              : 'bg-[#E8F6EE] text-[#145C35]'
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Fermer"
            className="rounded-full p-1 hover:bg-black/5"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Bascule simple sur mobile */}
      <div className="grid grid-cols-2 gap-2 rounded-2xl bg-white p-1.5 border border-[#DCE6E9] lg:hidden">
        <button
          type="button"
          onClick={() => setMobilePanel('drivers')}
          className={`h-10 rounded-xl text-xs font-semibold transition-colors ${
            mobilePanel === 'drivers'
              ? 'bg-[#0B3138] text-white'
              : 'text-[#51666F]'
          }`}
        >
          Mes chauffeurs ({drivers.length})
        </button>
        <button
          type="button"
          onClick={() => setMobilePanel('map')}
          className={`h-10 rounded-xl text-xs font-semibold transition-colors ${
            mobilePanel === 'map'
              ? 'bg-[#0B3138] text-white'
              : 'text-[#51666F]'
          }`}
        >
          Carte en direct ({mapMarkers.length})
        </button>
      </div>

      {/* === CONTENU PRINCIPAL : LISTE CHAUFFEURS + CARTE EN TEMPS RÉEL === */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Colonne gauche : Mes chauffeurs */}
        <section
          className={`space-y-3 lg:col-span-5 ${
            mobilePanel === 'map' ? 'hidden lg:block' : 'block'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold text-[#0F2027]">
              Chauffeurs liés ({filteredDrivers.length})
            </h2>
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void loadDashboard(false)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#CBD6DA] bg-white px-3 text-xs font-semibold text-[#0F2027] hover:bg-[#F4F7F8] disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Actualiser
            </button>
          </div>

          {drivers.length > 0 && (
            <div className="space-y-2">
              <div className="relative">
                <Search className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#667B83]" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Rechercher un chauffeur, plaque, type…"
                  className="h-10 w-full rounded-xl border border-[#CBD6DA] bg-white ps-10 pe-3 text-xs text-[#0F2027] placeholder:text-[#667B83] focus:border-[#0B3138] focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    {id: 'all', label: 'Tous'},
                    {id: 'online', label: 'En ligne'},
                    {id: 'busy', label: 'En course'},
                    {id: 'offline', label: 'Hors ligne'},
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setStatusFilter(f.id)}
                    className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
                      statusFilter === f.id
                        ? 'bg-[#0B3138] text-white'
                        : 'border border-[#DCE6E9] bg-white text-[#51666F] hover:text-[#0F2027]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {drivers.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-[#CBD6DA] bg-white p-6 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EEF6F7] text-[#0B3138]">
                <KeyRound className="h-6 w-6" />
              </div>
              <h3 className="mt-3 font-display text-base font-bold text-[#0F2027]">
                Aucun chauffeur lié pour le moment
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#51666F]">
                Partagez votre clé permanente{' '}
                <span className="font-mono font-bold text-[#0B3138]">
                  {manager.fleet_key}
                </span>{' '}
                à vos chauffeurs. Ils peuvent la saisir dans leur{' '}
                <strong>Cockpit Chauffeur → Gestionnaire de flotte</strong> (ou dès
                l’inscription).
              </p>
              <button
                type="button"
                onClick={() => void handleCopyKey()}
                className="mt-4 inline-flex h-10 items-center gap-2 rounded-full bg-[#0B3138] px-5 text-xs font-semibold text-white hover:bg-[#12454E]"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Clé copiée !' : 'Copier ma clé de flotte'}
              </button>
            </div>
          ) : filteredDrivers.length === 0 ? (
            <div className="rounded-2xl border border-[#DCE6E9] bg-white p-6 text-center text-xs text-[#667B83]">
              Aucun chauffeur ne correspond à votre filtre.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredDrivers.map((d) => {
                const statusMeta =
                  DRIVER_STATUS_META[d.status as DriverAvailabilityStatus] ??
                  DRIVER_STATUS_META.offline;
                const isSelected = selectedDriverId === d.id;
                const hasCoords = d.lat !== null && d.lng !== null;
                return (
                  <article
                    key={d.id}
                    className={`rounded-2xl border bg-white p-4 transition-colors ${
                      isSelected
                        ? 'border-[#0E7C94] ring-2 ring-[#0E7C94]/15'
                        : 'border-[#DCE6E9]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EEF6F7] text-[#0B3138]">
                          <VehicleIcon
                            iconKey={d.category_icon ?? 'car'}
                            className="h-5 w-5"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="truncate text-sm font-bold text-[#0F2027]">
                              {d.name}
                            </h3>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${statusMeta.badgeClass}`}
                            >
                              {statusMeta.label}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-[#51666F]">
                            {d.category_label || 'Véhicule non assigné'}
                            {d.vehicle_plate ? ` · ${d.vehicle_plate}` : ''}
                            {d.rating_count > 0 ? (
                              <span className="ms-1.5 inline-flex items-center gap-0.5 text-[#8A5A00]">
                                <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                                {Number(d.rating).toFixed(1)}
                              </span>
                            ) : null}
                          </p>
                          {d.phone && (
                            <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-[#667B83]">
                              <Phone className="h-3 w-3" />
                              {d.phone}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-sm font-bold text-[#0B3138] tabular-nums">
                          {formatMGA(d.net_earnings)}
                        </p>
                        <p className="text-[10px] text-[#667B83]">
                          {d.completed_rides} courses
                        </p>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#EEF2F3] pt-2.5 text-[11px]">
                      <span className="inline-flex items-center gap-1 text-[#667B83]">
                        <MapPin className="h-3.5 w-3.5 text-[#0E7C94]" />
                        {hasCoords
                          ? formatRelativeTime(d.location_updated_at)
                          : 'Position indisponible'}
                      </span>

                      <div className="flex items-center gap-1.5">
                        {hasCoords && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedDriverId(d.id);
                              setMobilePanel('map');
                            }}
                            className="rounded-full border border-[#CBD6DA] px-2.5 py-1 text-[11px] font-semibold text-[#0B3138] hover:bg-[#EEF6F7]"
                          >
                            Localiser
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void openDriverRides(d)}
                          className="rounded-full border border-[#CBD6DA] px-2.5 py-1 text-[11px] font-semibold text-[#0F2027] hover:bg-[#F4F7F8]"
                        >
                          Courses
                        </button>
                        {confirmUnlinkId === d.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={busyDriverId === d.id}
                              onClick={() => void handleUnlink(d)}
                              className="rounded-full bg-[#B9382C] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#9F2E24] disabled:opacity-50"
                            >
                              Confirmer
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmUnlinkId(null)}
                              className="rounded-full border border-[#CBD6DA] px-2 py-1 text-[11px] text-[#51666F]"
                            >
                              Annuler
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmUnlinkId(d.id)}
                            aria-label={`Retirer ${d.name}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[#667B83] hover:bg-[#FDF4F3] hover:text-[#9F2E24]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Colonne droite : Carte en temps réel */}
        <section
          className={`space-y-3 lg:col-span-7 ${
            mobilePanel === 'drivers' ? 'hidden lg:block' : 'block'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-[#0F2027]">
                Localisation en temps réel
              </h2>
              <p className="text-[11px] text-[#667B83]">
                {mapMarkers.length} chauffeur{mapMarkers.length > 1 ? 's' : ''} localisé
                {mapMarkers.length > 1 ? 's' : ''} · mise à jour automatique
              </p>
            </div>
            {selectedDriver && (
              <button
                type="button"
                onClick={() => setSelectedDriverId(null)}
                className="inline-flex h-8 items-center gap-1 rounded-full bg-[#EEF6F7] px-3 text-[11px] font-semibold text-[#0B3138]"
              >
                Centré sur {selectedDriver.first_name || selectedDriver.name}
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          <div className="overflow-hidden rounded-3xl border border-[#DCE6E9] bg-white shadow-sm">
            <NosyBeMap
              centerLat={mapCenter.lat}
              centerLng={mapCenter.lng}
              zoom={mapCenter.zoom}
              markers={mapMarkers}
              heightClass="h-[460px] lg:h-[560px]"
              hintLabel={
                mapMarkers.length === 0
                  ? 'Les positions apparaîtront dès que vos chauffeurs seront en ligne'
                  : undefined
              }
            />
          </div>
        </section>
      </div>

      {/* === MODAL HISTORIQUE DES COURSES D'UN CHAUFFEUR === */}
      {ridesModalDriver && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F2027]/45 p-4 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label={`Courses de ${ridesModalDriver.name}`}
        >
          <div className="flex max-h-[85vh] w-full max-w-xl flex-col rounded-3xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#EEF2F3] px-5 py-4">
              <div>
                <h2 className="font-display text-base font-bold text-[#0F2027]">
                  Courses de {ridesModalDriver.name}
                </h2>
                <p className="text-xs text-[#667B83]">
                  Revenus nets cumulés :{' '}
                  <span className="font-semibold text-[#0B3138]">
                    {formatMGA(ridesModalDriver.net_earnings)}
                  </span>{' '}
                  · Brut : {formatMGA(ridesModalDriver.gross_revenue)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRidesModalDriver(null)}
                aria-label="Fermer"
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#51666F] hover:bg-[#F4F7F8]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              {ridesLoading ? (
                <p className="py-8 text-center text-xs text-[#667B83]">
                  Chargement des courses…
                </p>
              ) : rides.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#667B83]">
                  Aucune course enregistrée pour ce chauffeur.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {rides.map((r) => (
                    <div
                      key={r.id}
                      className="rounded-2xl border border-[#DCE6E9] p-3.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span
                            className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${BOOKING_STATUS_META[r.status].badgeClass}`}
                          >
                            {BOOKING_STATUS_META[r.status].label}
                          </span>
                          <p className="mt-1.5 font-medium text-[#0F2027]">
                            {r.pickup_address || 'Départ'} →{' '}
                            {r.dropoff_address || 'Arrivée'}
                          </p>
                          <p className="mt-0.5 inline-flex items-center gap-1.5 text-[11px] text-[#667B83]">
                            <Clock className="h-3 w-3" />
                            {formatDateTimeFR(r.completed_at || r.created_at)} ·{' '}
                            {r.category_label} ·{' '}
                            {PAYMENT_METHOD_LABELS[r.payment_method]}
                          </p>
                        </div>
                        <p className="shrink-0 text-sm font-bold text-[#0F2027] tabular-nums">
                          {formatMGA(r.price)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
