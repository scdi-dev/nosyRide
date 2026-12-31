import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Building2,
  Car,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  KeyRound,
  MapPin,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {supabase} from '../lib/supabase';
import {
  fleetAssignVehicle,
  fleetGetDriverActivity,
  fleetRecordPayout,
  fleetReviewLinkRequest,
  fleetUnlinkDriver,
  fleetUpdatePayoutStatus,
  fleetUpsertVehicle,
  getMyFleetDashboard,
  listVehicleCategories,
  updateMyFleetCompany,
  type DriverAvailabilityStatus,
  type FleetDashboardData,
  type FleetDriverActivity,
  type FleetDriverRecord,
  type FleetLinkRequestRecord,
  type FleetPayoutMethod,
  type FleetVehicleRecord,
  type VehicleCategory,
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

type FleetTab = 'overview' | 'recruitment' | 'vehicles' | 'payouts';
type StatusFilter = 'all' | 'online' | 'busy' | 'offline';

const PAYOUT_METHOD_LABELS: Record<FleetPayoutMethod, string> = {
  cash: 'Espèces',
  mvola: 'MVola',
  orange_money: 'Orange Money',
  airtel_money: 'Airtel Money',
  bank_transfer: 'Virement bancaire',
};

const VEHICLE_STATUS_META: Record<
  'active' | 'maintenance' | 'inactive',
  {label: string; badge: string}
> = {
  active: {label: 'Actif', badge: 'bg-[#E8F6EE] text-[#145C35]'},
  maintenance: {label: 'Maintenance', badge: 'bg-[#FFF9EB] text-[#8A5A00]'},
  inactive: {label: 'Inactif', badge: 'bg-[#F2F5F6] text-[#51666F]'},
};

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
  const [tab, setTab] = useState<FleetTab>('overview');
  const [data, setData] = useState<FleetDashboardData | null>(null);
  const [categories, setCategories] = useState<VehicleCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{type: 'ok' | 'err'; text: string} | null>(null);

  const [copied, setCopied] = useState(false);
  const [editingCompany, setEditingCompany] = useState(false);
  const [companyDraft, setCompanyDraft] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null);
  const [confirmUnlinkId, setConfirmUnlinkId] = useState<string | null>(null);

  // Modal activité complète d'un chauffeur (courses + versements)
  const [activityDriver, setActivityDriver] = useState<FleetDriverRecord | null>(null);
  const [activity, setActivity] = useState<FleetDriverActivity | null>(null);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activitySubTab, setActivitySubTab] = useState<'rides' | 'payouts'>('rides');

  // Formulaire véhicule flotte
  const [showVehicleForm, setShowVehicleForm] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<FleetVehicleRecord | null>(null);
  const [vehCategoryId, setVehCategoryId] = useState('');
  const [vehPlate, setVehPlate] = useState('');
  const [vehBrand, setVehBrand] = useState('');
  const [vehModel, setVehModel] = useState('');
  const [vehColor, setVehColor] = useState('');
  const [vehStatus, setVehStatus] = useState<'active' | 'maintenance' | 'inactive'>('active');

  // Formulaire versement chauffeur
  const [payoutDriverId, setPayoutDriverId] = useState('');
  const [payoutAmount, setPayoutAmount] = useState('');
  const [payoutMethod, setPayoutMethod] = useState<FleetPayoutMethod>('cash');
  const [payoutRef, setPayoutRef] = useState('');
  const [payoutNote, setPayoutNote] = useState('');
  const [payoutStatus, setPayoutStatus] = useState<'recorded' | 'confirmed'>('confirmed');

  const debounceRef = useRef<number | null>(null);

  const loadDashboard = useCallback(async (silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const [res, cats] = await Promise.all([
        getMyFleetDashboard(),
        listVehicleCategories().catch(() => [] as VehicleCategory[]),
      ]);
      setData(res);
      setCategories(cats);
      setCompanyDraft(res.manager.company_name || '');
      if (cats.length > 0) {
        setVehCategoryId((prev) => prev || cats[0].id);
      }
      if (res.drivers.length > 0) {
        setPayoutDriverId((prev) => prev || res.drivers[0].id);
      }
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

  // Mises à jour temps réel : demandes de liaison, positions GPS, véhicules, versements
  useEffect(() => {
    if (!supabase) return;
    const scheduleReload = () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
      debounceRef.current = window.setTimeout(() => {
        void loadDashboard(true);
      }, 700);
    };

    const channel = supabase
      .channel('fleet-manager-full-live')
      .on('postgres_changes', {event: '*', schema: 'public', table: 'driver_locations'}, scheduleReload)
      .on('postgres_changes', {event: '*', schema: 'public', table: 'user_locations'}, scheduleReload)
      .on('postgres_changes', {event: '*', schema: 'public', table: 'drivers'}, scheduleReload)
      .on('postgres_changes', {event: '*', schema: 'public', table: 'fleet_link_requests'}, scheduleReload)
      .on('postgres_changes', {event: '*', schema: 'public', table: 'fleet_payouts'}, scheduleReload)
      .on('postgres_changes', {event: '*', schema: 'public', table: 'bookings'}, scheduleReload)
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
        text: 'Sélectionnez le code PIN manuellement pour le copier.',
      });
    }
  };

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const updated = await updateMyFleetCompany(companyDraft);
      setData((prev) => (prev ? {...prev, manager: updated} : prev));
      setEditingCompany(false);
      setNotice({type: 'ok', text: 'Nom de votre flotte mis à jour.'});
    } catch (err) {
      setNotice({
        type: 'err',
        text: formatUserError(err, 'Impossible de modifier le nom de votre flotte.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleReviewRequest = async (
    req: FleetLinkRequestRecord,
    decision: 'approved' | 'rejected',
  ) => {
    setBusy(true);
    setNotice(null);
    try {
      const next = await fleetReviewLinkRequest(req.id, decision);
      setData(next);
      setNotice({
        type: 'ok',
        text:
          decision === 'approved'
            ? `${req.driver_name} est maintenant lié à votre flotte.`
            : `Demande de ${req.driver_name} refusée.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: formatUserError(err, 'Impossible de traiter cette demande.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleUnlink = async (driver: FleetDriverRecord) => {
    setBusy(true);
    setNotice(null);
    try {
      await fleetUnlinkDriver(driver.id);
      setConfirmUnlinkId(null);
      if (selectedDriverId === driver.id) setSelectedDriverId(null);
      await loadDashboard(true);
      setNotice({type: 'ok', text: `${driver.name} a été détaché de votre flotte.`});
    } catch (err) {
      setNotice({
        type: 'err',
        text: formatUserError(err, 'Impossible de retirer ce chauffeur.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const openActivityModal = async (driver: FleetDriverRecord) => {
    setActivityDriver(driver);
    setActivity(null);
    setActivitySubTab('rides');
    setActivityLoading(true);
    try {
      const res = await fleetGetDriverActivity(driver.id);
      setActivity(res);
    } catch (err) {
      setNotice({
        type: 'err',
        text: formatUserError(err, 'Impossible de charger l’activité de ce chauffeur.'),
      });
      setActivityDriver(null);
    } finally {
      setActivityLoading(false);
    }
  };

  const openNewVehicleForm = () => {
    setEditingVehicle(null);
    setVehCategoryId(categories[0]?.id ?? '');
    setVehPlate('');
    setVehBrand('');
    setVehModel('');
    setVehColor('');
    setVehStatus('active');
    setShowVehicleForm(true);
  };

  const openEditVehicleForm = (v: FleetVehicleRecord) => {
    setEditingVehicle(v);
    setVehCategoryId(v.category_id);
    setVehPlate(v.plate_number);
    setVehBrand(v.brand);
    setVehModel(v.model);
    setVehColor(v.color);
    setVehStatus(v.status);
    setShowVehicleForm(true);
  };

  const handleSaveVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vehCategoryId || !vehPlate.trim()) {
      setNotice({type: 'err', text: 'Veuillez choisir un type et saisir la plaque.'});
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      await fleetUpsertVehicle({
        id: editingVehicle?.id ?? null,
        categoryId: vehCategoryId,
        plateNumber: vehPlate,
        brand: vehBrand,
        model: vehModel,
        color: vehColor,
        status: vehStatus,
      });
      setShowVehicleForm(false);
      await loadDashboard(true);
      setNotice({
        type: 'ok',
        text: editingVehicle ? 'Véhicule mis à jour.' : 'Véhicule ajouté à votre flotte.',
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: formatUserError(err, 'Impossible d’enregistrer ce véhicule.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleAssignVehicle = async (vehicleId: string, driverId: string) => {
    setBusy(true);
    setNotice(null);
    try {
      const next = await fleetAssignVehicle(vehicleId, driverId || null);
      setData(next);
      setNotice({type: 'ok', text: 'Affectation du véhicule mise à jour.'});
    } catch (err) {
      setNotice({
        type: 'err',
        text: formatUserError(err, 'Impossible d’affecter ce véhicule.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRecordPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(payoutAmount.replace(/\s/g, '').replace(',', '.'));
    if (!payoutDriverId) {
      setNotice({type: 'err', text: 'Sélectionnez un chauffeur lié.'});
      return;
    }
    if (!Number.isFinite(num) || num <= 0) {
      setNotice({type: 'err', text: 'Entrez un montant valide supérieur à 0 Ar.'});
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const next = await fleetRecordPayout({
        driverId: payoutDriverId,
        amount: num,
        paymentMethod: payoutMethod,
        reference: payoutRef,
        note: payoutNote,
        status: payoutStatus,
      });
      setData(next);
      setPayoutAmount('');
      setPayoutRef('');
      setPayoutNote('');
      setNotice({type: 'ok', text: `Versement de ${formatMGA(num)} enregistré.`});
    } catch (err) {
      setNotice({
        type: 'err',
        text: formatUserError(err, 'Impossible d’enregistrer ce versement.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handlePayoutStatus = async (
    payoutId: string,
    status: 'confirmed' | 'cancelled',
  ) => {
    setBusy(true);
    setNotice(null);
    try {
      const next = await fleetUpdatePayoutStatus(payoutId, status);
      setData(next);
      setNotice({
        type: 'ok',
        text: status === 'confirmed' ? 'Versement confirmé.' : 'Versement annulé.',
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: formatUserError(err, 'Impossible de modifier ce versement.'),
      });
    } finally {
      setBusy(false);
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
        active: d.id === selectedDriverId,
      }));
  }, [data, selectedDriverId]);

  const selectedDriver = useMemo(
    () => data?.drivers.find((d) => d.id === selectedDriverId) ?? null,
    [data, selectedDriverId],
  );

  const mapCenter = useMemo(() => {
    if (selectedDriver && selectedDriver.lat !== null && selectedDriver.lng !== null) {
      return {lat: selectedDriver.lat, lng: selectedDriver.lng, zoom: 15};
    }
    if (mapMarkers[0]) {
      return {lat: mapMarkers[0].lat, lng: mapMarkers[0].lng, zoom: 13};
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
  const pendingRequests = data.pending_requests ?? [];
  const vehicles = data.vehicles ?? [];
  const payouts = data.payouts ?? [];

  const tabs: Array<{id: FleetTab; label: string; icon: typeof Users; badge?: number}> = [
    {id: 'overview', label: 'Chauffeurs & Carte', icon: Users, badge: drivers.length},
    {
      id: 'recruitment',
      label: 'Recrutement',
      icon: UserPlus,
      badge: pendingRequests.length || undefined,
    },
    {id: 'vehicles', label: 'Mes véhicules', icon: Car, badge: vehicles.length},
    {id: 'payouts', label: 'Versements', icon: Wallet},
  ];

  return (
    <div className="space-y-5">
      {/* === EN-TÊTE FLOTTE + CODE PIN PERMANENT === */}
      <div className="rounded-3xl bg-[#0B3138] p-5 text-white shadow-lg sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <Building2 className="h-5 w-5 shrink-0 text-[#5ED1E5]" />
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
                    disabled={busy}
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
                  <h1 className="truncate font-display text-xl font-bold">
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
              Gérez vos véhicules, validez vos chauffeurs et suivez les versements et
              activités en temps réel.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#5ED1E5]/30 bg-white/10 px-4 py-2.5 backdrop-blur">
            <KeyRound className="h-4 w-4 shrink-0 text-[#5ED1E5]" />
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#A9E8F2]">
                Code PIN de liaison (permanent)
              </p>
              <p className="select-all font-mono text-base font-bold tracking-wider text-white">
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
                  Copié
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
            <p className="text-[11px] text-slate-300">Chauffeurs validés</p>
            <p className="mt-0.5 font-display text-2xl font-bold text-white tabular-nums">
              {stats.total_drivers}
              <span className="ms-1.5 text-xs font-medium text-emerald-300">
                {stats.online_drivers + stats.busy_drivers} actifs
              </span>
            </p>
          </div>
          <div className="rounded-2xl bg-white/8 p-3">
            <p className="text-[11px] text-slate-300">Véhicules flotte</p>
            <p className="mt-0.5 font-display text-2xl font-bold text-[#5ED1E5] tabular-nums">
              {stats.vehicles_count ?? vehicles.length}
            </p>
          </div>
          <div className="rounded-2xl bg-white/8 p-3">
            <p className="text-[11px] text-slate-300">Courses aujourd’hui</p>
            <p className="mt-0.5 font-display text-2xl font-bold text-white tabular-nums">
              {stats.today_rides}
              <span className="ms-1.5 text-xs font-medium text-slate-300">
                / {stats.total_rides}
              </span>
            </p>
          </div>
          <div className="rounded-2xl bg-white/8 p-3">
            <p className="text-[11px] text-slate-300">Versements enregistrés</p>
            <p className="mt-0.5 font-display text-xl font-bold text-emerald-300 tabular-nums">
              {formatMGA(stats.total_payouts ?? 0)}
            </p>
            <p className="text-[10px] text-slate-300 tabular-nums">
              Revenus nets : {formatMGA(stats.net_earnings)}
            </p>
          </div>
        </div>
      </div>

      {/* Onglets dédiés Flotte */}
      <div className="flex gap-1.5 overflow-x-auto rounded-2xl border border-[#DCE6E9] bg-white p-1.5">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-[#0B3138] text-white'
                  : 'text-[#51666F] hover:bg-[#F4F7F8]'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
              {typeof item.badge === 'number' && item.badge > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    item.id === 'recruitment'
                      ? 'bg-amber-400 text-[#0F2027]'
                      : active
                        ? 'bg-white/20 text-white'
                        : 'bg-[#EEF6F7] text-[#0B3138]'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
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

      {/* === TAB 1 : CHAUFFEURS & CARTE === */}
      {tab === 'overview' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <section className="space-y-3 lg:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[#0F2027]">
                Chauffeurs liés ({filteredDrivers.length})
              </h2>
              <button
                type="button"
                disabled={refreshing}
                onClick={() => void loadDashboard(false)}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#CBD6DA] bg-white px-3 text-xs font-semibold text-[#0F2027] hover:bg-[#F4F7F8]"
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
                    placeholder="Rechercher nom, plaque, type…"
                    className="h-10 w-full rounded-xl border border-[#CBD6DA] bg-white ps-10 pe-3 text-xs focus:border-[#0B3138] focus:outline-none"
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
                          : 'border border-[#DCE6E9] bg-white text-[#51666F]'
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
                  Aucun chauffeur validé
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#51666F]">
                  Communiquez votre code PIN{' '}
                  <span className="font-mono font-bold text-[#0B3138]">
                    {manager.fleet_key}
                  </span>{' '}
                  à vos chauffeurs. Dès qu’ils font la demande, validez-les dans l’onglet{' '}
                  <strong>Recrutement</strong>.
                </p>
                {pendingRequests.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setTab('recruitment')}
                    className="mt-4 inline-flex h-10 items-center gap-2 rounded-full bg-amber-500 px-5 text-xs font-bold text-[#0F2027]"
                  >
                    <UserPlus className="h-4 w-4" />
                    Voir {pendingRequests.length} demande
                    {pendingRequests.length > 1 ? 's' : ''} en attente
                  </button>
                )}
              </div>
            ) : filteredDrivers.length === 0 ? (
              <div className="rounded-2xl border border-[#DCE6E9] bg-white p-6 text-center text-xs text-[#667B83]">
                Aucun chauffeur ne correspond à ce filtre.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredDrivers.map((d) => {
                  const statusMeta =
                    DRIVER_STATUS_META[d.status as DriverAvailabilityStatus] ??
                    DRIVER_STATUS_META.offline;
                  const hasCoords = d.lat !== null && d.lng !== null;
                  return (
                    <article
                      key={d.id}
                      className={`rounded-2xl border bg-white p-4 transition-colors ${
                        selectedDriverId === d.id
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
                              {d.rating_count > 0 && (
                                <span className="ms-1.5 inline-flex items-center gap-0.5 text-[#8A5A00]">
                                  <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                                  {Number(d.rating).toFixed(1)}
                                </span>
                              )}
                            </p>
                            {d.phone && (
                              <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-[#667B83]">
                                <Phone className="h-3 w-3" />
                                {d.phone}
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-sm font-bold text-[#0B3138] tabular-nums">
                            {formatMGA(d.net_earnings)}
                          </p>
                          <p className="text-[10px] text-[#667B83]">
                            Versé : {formatMGA(d.total_payouts ?? 0)}
                          </p>
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#EEF2F3] pt-2.5 text-[11px]">
                        <span className="inline-flex items-center gap-1 text-[#667B83]">
                          <MapPin className="h-3.5 w-3.5 text-[#0E7C94]" />
                          {hasCoords
                            ? formatRelativeTime(d.location_updated_at)
                            : 'GPS hors ligne'}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {hasCoords && (
                            <button
                              type="button"
                              onClick={() => setSelectedDriverId(d.id)}
                              className="rounded-full border border-[#CBD6DA] px-2.5 py-1 text-[11px] font-semibold text-[#0B3138] hover:bg-[#EEF6F7]"
                            >
                              Localiser
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void openActivityModal(d)}
                            className="rounded-full border border-[#CBD6DA] px-2.5 py-1 text-[11px] font-semibold text-[#0F2027] hover:bg-[#F4F7F8]"
                          >
                            Activité
                          </button>
                          {confirmUnlinkId === d.id ? (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleUnlink(d)}
                                className="rounded-full bg-[#B9382C] px-2.5 py-1 text-[11px] font-semibold text-white"
                              >
                                Confirmer
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmUnlinkId(null)}
                                className="rounded-full border border-[#CBD6DA] px-2 py-1 text-[11px] text-[#51666F]"
                              >
                                Non
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmUnlinkId(d.id)}
                              aria-label={`Détacher ${d.name}`}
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

          <section className="space-y-3 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-[#0F2027]">
                  Carte en direct de la flotte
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
            <NosyBeMap
              centerLat={mapCenter.lat}
              centerLng={mapCenter.lng}
              zoom={mapCenter.zoom}
              markers={mapMarkers}
              onMarkerClick={(m) => setSelectedDriverId(m.id)}
              heightClass="h-[460px] lg:h-[560px]"
              showLiveBadge
              hintLabel={
                mapMarkers.length === 0
                  ? 'Positions affichées dès que vos chauffeurs partagent leur GPS'
                  : undefined
              }
            />
          </section>
        </div>
      )}

      {/* === TAB 2 : RECRUTEMENT (Validation des demandes PIN) === */}
      {tab === 'recruitment' && (
        <section className="space-y-4">
          <div className="rounded-3xl border border-[#DCE6E9] bg-white p-5">
            <h2 className="font-display text-base font-bold text-[#0F2027]">
              Demandes de liaison en attente ({pendingRequests.length})
            </h2>
            <p className="mt-0.5 text-xs text-[#667B83]">
              Un chauffeur qui saisit votre code PIN{' '}
              <span className="font-mono font-bold text-[#0B3138]">
                {manager.fleet_key}
              </span>{' '}
              apparaît ici. Il rejoint votre flotte uniquement après votre validation.
            </p>
          </div>

          {pendingRequests.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-[#CBD6DA] bg-white p-8 text-center text-xs text-[#667B83]">
              Aucune demande en attente pour le moment.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {pendingRequests.map((req) => (
                <article
                  key={req.id}
                  className="flex flex-col justify-between gap-4 rounded-3xl border border-[#DCE6E9] bg-white p-5"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-display text-base font-bold text-[#0F2027]">
                          {req.driver_name}
                        </h3>
                        <p className="text-xs text-[#667B83]">
                          {req.email}
                          {req.phone ? ` · ${req.phone}` : ''}
                        </p>
                      </div>
                      <span className="rounded-full bg-[#FFF9EB] px-2.5 py-0.5 text-[10px] font-bold text-[#8A5A00]">
                        En attente
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-[#51666F]">
                      Permis : <strong>{req.license_number}</strong> · Demandé le{' '}
                      {formatDateTimeFR(req.created_at)}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleReviewRequest(req, 'approved')}
                      className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-[#145C35] px-4 text-xs font-bold text-white hover:bg-[#0F4729] disabled:opacity-50"
                    >
                      <UserCheck className="h-4 w-4" />
                      Valider et lier
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleReviewRequest(req, 'rejected')}
                      className="inline-flex h-10 items-center justify-center gap-1 rounded-full border border-[#D4A09B] px-4 text-xs font-semibold text-[#9A2C22] hover:bg-[#FDF4F3] disabled:opacity-50"
                    >
                      Refuser
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* === TAB 3 : VÉHICULES DE LA FLOTTE === */}
      {tab === 'vehicles' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-[#0F2027]">
                Mes véhicules ({vehicles.length})
              </h2>
              <p className="text-xs text-[#667B83]">
                Ajoutez vos véhicules et affectez-les uniquement à vos chauffeurs validés.
              </p>
            </div>
            <button
              type="button"
              onClick={openNewVehicleForm}
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#0B3138] px-4 text-xs font-semibold text-white hover:bg-[#12454E]"
            >
              <Plus className="h-4 w-4" />
              Ajouter un véhicule
            </button>
          </div>

          {showVehicleForm && (
            <form
              onSubmit={(e) => void handleSaveVehicle(e)}
              className="space-y-3 rounded-3xl border border-[#0E7C94]/40 bg-white p-5"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-[#0F2027]">
                  {editingVehicle ? 'Modifier le véhicule' : 'Nouveau véhicule'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowVehicleForm(false)}
                  className="rounded-full p-1 text-[#667B83] hover:bg-[#F4F7F8]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#51666F]">
                    Type *
                  </label>
                  <select
                    value={vehCategoryId}
                    onChange={(e) => setVehCategoryId(e.target.value)}
                    required
                    className="h-10 w-full rounded-xl border border-[#CBD6DA] px-3 text-xs"
                  >
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#51666F]">
                    Plaque *
                  </label>
                  <input
                    type="text"
                    value={vehPlate}
                    onChange={(e) => setVehPlate(e.target.value.toUpperCase())}
                    placeholder="EX: 1234 TAA"
                    required
                    className="h-10 w-full rounded-xl border border-[#CBD6DA] px-3 text-xs uppercase"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#51666F]">
                    Statut
                  </label>
                  <select
                    value={vehStatus}
                    onChange={(e) =>
                      setVehStatus(e.target.value as 'active' | 'maintenance' | 'inactive')
                    }
                    className="h-10 w-full rounded-xl border border-[#CBD6DA] px-3 text-xs"
                  >
                    <option value="active">Actif</option>
                    <option value="maintenance">Maintenance</option>
                    <option value="inactive">Inactif</option>
                  </select>
                </div>
                <input
                  type="text"
                  value={vehBrand}
                  onChange={(e) => setVehBrand(e.target.value)}
                  placeholder="Marque (ex: Bajaj, Toyota)"
                  className="h-10 rounded-xl border border-[#CBD6DA] px-3 text-xs"
                />
                <input
                  type="text"
                  value={vehModel}
                  onChange={(e) => setVehModel(e.target.value)}
                  placeholder="Modèle (ex: RE Compact)"
                  className="h-10 rounded-xl border border-[#CBD6DA] px-3 text-xs"
                />
                <input
                  type="text"
                  value={vehColor}
                  onChange={(e) => setVehColor(e.target.value)}
                  placeholder="Couleur (ex: Jaune)"
                  className="h-10 rounded-xl border border-[#CBD6DA] px-3 text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex h-10 items-center rounded-full bg-[#0B3138] px-5 text-xs font-semibold text-white disabled:opacity-50"
              >
                {editingVehicle ? 'Mettre à jour' : 'Enregistrer le véhicule'}
              </button>
            </form>
          )}

          {vehicles.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-[#CBD6DA] bg-white p-8 text-center text-xs text-[#667B83]">
              Aucun véhicule enregistré dans votre flotte.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {vehicles.map((v) => (
                <article
                  key={v.id}
                  className="rounded-3xl border border-[#DCE6E9] bg-white p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EEF6F7] text-[#0B3138]">
                        <VehicleIcon iconKey={v.category_icon ?? 'car'} className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="font-mono text-sm font-bold text-[#0F2027]">
                          {v.plate_number}
                        </p>
                        <p className="text-xs text-[#667B83]">
                          {v.category_label}
                          {v.brand || v.model ? ` · ${v.brand} ${v.model}`.trim() : ''}
                          {v.color ? ` · ${v.color}` : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${VEHICLE_STATUS_META[v.status].badge}`}
                      >
                        {VEHICLE_STATUS_META[v.status].label}
                      </span>
                      <button
                        type="button"
                        onClick={() => openEditVehicleForm(v)}
                        aria-label="Modifier"
                        className="rounded-full p-1.5 text-[#51666F] hover:bg-[#F4F7F8]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 border-t border-[#EEF2F3] pt-3">
                    <label className="text-[11px] font-semibold text-[#51666F]">
                      Chauffeur affecté :
                    </label>
                    <select
                      disabled={busy}
                      value={v.driver_id ?? ''}
                      onChange={(e) => void handleAssignVehicle(v.id, e.target.value)}
                      className="h-9 flex-1 rounded-xl border border-[#CBD6DA] px-2.5 text-xs"
                    >
                      <option value="">Non affecté</option>
                      {drivers.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* === TAB 4 : VERSEMENTS CHAUFFEURS === */}
      {tab === 'payouts' && (
        <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <form
            onSubmit={(e) => void handleRecordPayout(e)}
            className="space-y-3 rounded-3xl border border-[#DCE6E9] bg-white p-5 lg:col-span-5"
          >
            <h2 className="font-display text-base font-bold text-[#0F2027]">
              Enregistrer un versement
            </h2>
            {drivers.length === 0 ? (
              <p className="text-xs text-[#667B83]">
                Validez d’abord un chauffeur dans l’onglet Recrutement pour suivre ses
                versements.
              </p>
            ) : (
              <>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#51666F]">
                    Chauffeur *
                  </label>
                  <select
                    value={payoutDriverId}
                    onChange={(e) => setPayoutDriverId(e.target.value)}
                    required
                    className="h-10 w-full rounded-xl border border-[#CBD6DA] px-3 text-xs"
                  >
                    {drivers.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#51666F]">
                      Montant (Ar) *
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={payoutAmount}
                      onChange={(e) => setPayoutAmount(e.target.value)}
                      placeholder="50000"
                      required
                      className="h-10 w-full rounded-xl border border-[#CBD6DA] px-3 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#51666F]">
                      Mode
                    </label>
                    <select
                      value={payoutMethod}
                      onChange={(e) =>
                        setPayoutMethod(e.target.value as FleetPayoutMethod)
                      }
                      className="h-10 w-full rounded-xl border border-[#CBD6DA] px-3 text-xs"
                    >
                      {Object.entries(PAYOUT_METHOD_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={payoutRef}
                    onChange={(e) => setPayoutRef(e.target.value)}
                    placeholder="Référence (optionnel)"
                    className="h-10 rounded-xl border border-[#CBD6DA] px-3 text-xs"
                  />
                  <select
                    value={payoutStatus}
                    onChange={(e) =>
                      setPayoutStatus(e.target.value as 'recorded' | 'confirmed')
                    }
                    className="h-10 rounded-xl border border-[#CBD6DA] px-3 text-xs"
                  >
                    <option value="confirmed">Confirmé</option>
                    <option value="recorded">Enregistré (à vérifier)</option>
                  </select>
                </div>
                <input
                  type="text"
                  value={payoutNote}
                  onChange={(e) => setPayoutNote(e.target.value)}
                  placeholder="Note / période (ex: Semaine 1)"
                  className="h-10 w-full rounded-xl border border-[#CBD6DA] px-3 text-xs"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#0B3138] px-5 text-xs font-bold text-white hover:bg-[#12454E] disabled:opacity-50"
                >
                  <Wallet className="h-4 w-4" />
                  Valider le versement
                </button>
              </>
            )}
          </form>

          <div className="space-y-3 lg:col-span-7">
            <h2 className="font-display text-base font-bold text-[#0F2027]">
              Historique des versements ({payouts.length})
            </h2>
            {payouts.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-[#CBD6DA] bg-white p-8 text-center text-xs text-[#667B83]">
                Aucun versement enregistré pour le moment.
              </div>
            ) : (
              <div className="space-y-2.5">
                {payouts.map((p) => (
                  <article
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#DCE6E9] bg-white p-4 text-xs"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-[#0F2027]">
                          {p.driver_name || 'Chauffeur'}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            p.status === 'confirmed'
                              ? 'bg-[#E8F6EE] text-[#145C35]'
                              : p.status === 'cancelled'
                                ? 'bg-[#FDECEB] text-[#9A2C22]'
                                : 'bg-[#FFF9EB] text-[#8A5A00]'
                          }`}
                        >
                          {p.status === 'confirmed'
                            ? 'Confirmé'
                            : p.status === 'cancelled'
                              ? 'Annulé'
                              : 'Enregistré'}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#667B83]">
                        {PAYOUT_METHOD_LABELS[p.payment_method]} ·{' '}
                        {formatDateTimeFR(p.paid_at)}
                        {p.reference ? ` · Réf. ${p.reference}` : ''}
                      </p>
                      {p.note && <p className="mt-0.5 text-[11px] text-[#51666F]">{p.note}</p>}
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="font-display text-sm font-bold text-[#0B3138] tabular-nums">
                        {formatMGA(p.amount)}
                      </span>
                      {p.status === 'recorded' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handlePayoutStatus(p.id, 'confirmed')}
                          className="inline-flex h-8 items-center gap-1 rounded-full bg-[#145C35] px-2.5 text-[10px] font-bold text-white"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          Confirmer
                        </button>
                      )}
                      {p.status !== 'cancelled' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handlePayoutStatus(p.id, 'cancelled')}
                          className="rounded-full border border-[#D4A09B] px-2.5 py-1 text-[10px] font-semibold text-[#9A2C22]"
                        >
                          Annuler
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* === MODAL ACTIVITÉ COMPLÈTE D'UN CHAUFFEUR === */}
      {activityDriver && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F2027]/55 p-4 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label={`Activité de ${activityDriver.name}`}
        >
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-3xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#EEF2F3] px-5 py-4">
              <div>
                <h2 className="font-display text-base font-bold text-[#0F2027]">
                  Activité de {activityDriver.name}
                </h2>
                <p className="text-xs text-[#667B83]">
                  Revenus nets :{' '}
                  <strong className="text-[#0B3138]">
                    {formatMGA(activityDriver.net_earnings)}
                  </strong>{' '}
                  · Versements : {formatMGA(activityDriver.total_payouts ?? 0)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActivityDriver(null)}
                aria-label="Fermer"
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#51666F] hover:bg-[#F4F7F8]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex gap-2 border-b border-[#EEF2F3] px-5 py-2.5">
              <button
                type="button"
                onClick={() => setActivitySubTab('rides')}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                  activitySubTab === 'rides'
                    ? 'bg-[#0B3138] text-white'
                    : 'bg-[#F4F7F8] text-[#51666F]'
                }`}
              >
                Courses ({activity?.rides.length ?? 0})
              </button>
              <button
                type="button"
                onClick={() => setActivitySubTab('payouts')}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                  activitySubTab === 'payouts'
                    ? 'bg-[#0B3138] text-white'
                    : 'bg-[#F4F7F8] text-[#51666F]'
                }`}
              >
                Versements ({activity?.payouts.length ?? 0})
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              {activityLoading || !activity ? (
                <p className="py-8 text-center text-xs text-[#667B83]">
                  Chargement de l’activité…
                </p>
              ) : activitySubTab === 'rides' ? (
                activity.rides.length === 0 ? (
                  <p className="py-8 text-center text-xs text-[#667B83]">
                    Aucune course enregistrée.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {activity.rides.map((r) => (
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
                )
              ) : activity.payouts.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#667B83]">
                  Aucun versement enregistré pour ce chauffeur.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {activity.payouts.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-[#DCE6E9] p-3.5 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-[#0F2027]">
                          {PAYOUT_METHOD_LABELS[p.payment_method]}
                        </p>
                        <p className="text-[11px] text-[#667B83]">
                          {formatDateTimeFR(p.paid_at)}
                          {p.reference ? ` · Réf. ${p.reference}` : ''}
                        </p>
                        {p.note && <p className="text-[11px] text-[#51666F]">{p.note}</p>}
                      </div>
                      <p className="font-display text-sm font-bold text-[#0B3138] tabular-nums">
                        {formatMGA(p.amount)}
                      </p>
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
