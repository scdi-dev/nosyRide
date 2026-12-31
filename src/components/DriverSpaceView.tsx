import {useCallback, useEffect, useRef, useState} from 'react';
import {
  AlertTriangle,
  Building2,
  CarFront,
  Check,
  KeyRound,
  Link2,
  MapPin,
  MessageSquare,
  Navigation,
  Power,
  RefreshCw,
  ShieldCheck,
  Star,
  Unlink,
  Wallet,
  X,
} from 'lucide-react';
import {supabase} from '../lib/supabase';
import {
  acceptBooking,
  driverCancelFleetRequest,
  driverLinkFleetByKey,
  driverUnlinkFleet,
  driverUpsertOwnVehicle,
  getAvailableBookings,
  getDriverProfile,
  getDriverStats,
  getMyBookings,
  listCustomFields,
  listVehicleCategories,
  rejectBookingOffer,
  saveMyDriverCustomData,
  setDriverAvailability,
  updateBookingStatus,
  updateDriverLocation,
  updateDriverProfile,
  type AvailableBooking,
  type BookingSummary,
  type CustomFieldDefinition,
  type DriverProfile,
  type DriverStats,
  type VehicleCategory,
} from '../services/api';
import {
  BOOKING_STATUS_META,
  DRIVER_STATUS_META,
  formatDateTimeFR,
  formatMGA,
  PAYMENT_METHOD_LABELS,
} from '../services/bookingLabels';
import {VehicleIcon} from './VehicleIcon';
import {
  CustomFieldsForm,
  CustomFieldsSummary,
  validateCustomFields,
} from './CustomFieldsForm';
import {formatUserError} from '../utils/errorMessages';

interface DriverSpaceViewProps {
  onRefreshContext: () => Promise<void>;
  onOpenBooking: (bookingId: string) => void;
}

export function DriverSpaceView({
  onRefreshContext,
  onOpenBooking,
}: DriverSpaceViewProps) {
  const [profile, setProfile] = useState<DriverProfile | null>(null);
  const [stats, setStats] = useState<DriverStats | null>(null);
  const [available, setAvailable] = useState<AvailableBooking[]>([]);
  const [activeBookings, setActiveBookings] = useState<BookingSummary[]>([]);
  const [bookingFieldDefs, setBookingFieldDefs] = useState<CustomFieldDefinition[]>([]);
  const [driverFieldDefs, setDriverFieldDefs] = useState<CustomFieldDefinition[]>([]);
  const [driverCustomValues, setDriverCustomValues] = useState<Record<string, unknown>>({});

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{type: 'ok' | 'err'; text: string} | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);

  const [licenseNumber, setLicenseNumber] = useState('');
  const [plateNumber, setPlateNumber] = useState('');
  const [editingSheet, setEditingSheet] = useState(false);

  const [fleetModeChoice, setFleetModeChoice] = useState<'independent' | 'fleet'>('independent');
  const [fleetKeyInput, setFleetKeyInput] = useState('');
  const [fleetBusy, setFleetBusy] = useState(false);
  const [confirmUnlinkFleet, setConfirmUnlinkFleet] = useState(false);

  const [vehicleCategories, setVehicleCategories] = useState<VehicleCategory[]>([]);
  const [editingVehicle, setEditingVehicle] = useState(false);
  const [vehCategoryId, setVehCategoryId] = useState('');
  const [vehPlate, setVehPlate] = useState('');
  const [vehBrand, setVehBrand] = useState('');
  const [vehModel, setVehModel] = useState('');
  const [vehColor, setVehColor] = useState('');
  const [vehBusy, setVehBusy] = useState(false);

  const watchIdRef = useRef<number | null>(null);
  const lastPushRef = useRef<number>(0);
  const debounceRef = useRef<number | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [prof, bookDefs, drvDefs, cats] = await Promise.all([
        getDriverProfile(),
        listCustomFields('CLIENT', 'booking'),
        listCustomFields('DRIVER', 'profile'),
        listVehicleCategories().catch(() => [] as VehicleCategory[]),
      ]);
      setProfile(prof);
      setBookingFieldDefs(bookDefs);
      setDriverFieldDefs(drvDefs);
      setVehicleCategories(cats);

      if (prof) {
        setLicenseNumber(prof.license_number || '');
        setPlateNumber(prof.vehicle?.plate_number || '');
        setDriverCustomValues(prof.custom_data ?? {});
        setVehCategoryId(prof.category_id || cats[0]?.id || '');
        setVehPlate(prof.vehicle?.plate_number || '');
        setVehBrand(prof.vehicle?.brand || '');
        setVehModel(prof.vehicle?.model || '');
        setVehColor(prof.vehicle?.color || '');

        const [st, avail, my] = await Promise.all([
          getDriverStats(),
          getAvailableBookings().catch(() => []),
          getMyBookings().catch(() => []),
        ]);
        setStats(st);
        setAvailable(
          prof.category_id
            ? avail.filter((a) => a.category_id === prof.category_id)
            : avail,
        );
        setActiveBookings(
          my.filter(
            (b) =>
              b.is_driver && ['accepted', 'in_progress'].includes(b.status),
          ),
        );
      } else {
        setStats(null);
        setAvailable([]);
        setActiveBookings([]);
      }
    } catch (err) {
      setNotice({
        type: 'err',
        text: formatUserError(err, 'Impossible de charger votre cockpit chauffeur pour le moment.'),
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!profile || !supabase) return;
    const channel = supabase
      .channel('driver-live')
      .on('postgres_changes', {event: '*', schema: 'public', table: 'bookings'}, () => {
        if (debounceRef.current) window.clearTimeout(debounceRef.current);
        debounceRef.current = window.setTimeout(() => {
          void loadAll();
        }, 400);
      })
      .subscribe();
    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
      void supabase?.removeChannel(channel);
    };
  }, [profile, loadAll]);

  const driverId = profile?.id ?? null;
  const driverStatus = profile?.status ?? null;

  useEffect(() => {
    const shouldTrack =
      Boolean(driverId) && (driverStatus === 'online' || driverStatus === 'busy');
    if (!shouldTrack || typeof navigator === 'undefined' || !navigator.geolocation) {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      setGpsStatus(null);
      return;
    }

    setGpsStatus('Partage GPS actif…');
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const now = Date.now();
        if (now - lastPushRef.current < 7000) return;
        lastPushRef.current = now;
        const {latitude, longitude} = pos.coords;
        void updateDriverLocation(latitude, longitude)
          .then(() => {
            setGpsStatus(
              `GPS actif (${latitude.toFixed(4)}, ${longitude.toFixed(4)})`,
            );
          })
          .catch(() => {
            setGpsStatus('Erreur d’envoi GPS');
          });
      },
      () => {
        setGpsStatus('Localisation refusée ou indisponible');
      },
      {enableHighAccuracy: true, maximumAge: 5000, timeout: 10000},
    );

    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [driverId, driverStatus]);

  const handleSaveDriverSheet = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const customErr = validateCustomFields(driverFieldDefs, driverCustomValues);
    if (customErr) {
      setNotice({type: 'err', text: customErr});
      return;
    }
    setBusy(true);
    try {
      await updateDriverProfile({
        licenseNumber: licenseNumber.trim() || null,
        plateNumber: plateNumber.trim().toUpperCase() || null,
      });
      if (driverFieldDefs.length > 0) {
        await saveMyDriverCustomData(driverCustomValues);
      }
      setEditingSheet(false);
      await loadAll();
      setNotice({type: 'ok', text: 'Fiche chauffeur mise à jour.'});
    } catch (err) {
      setNotice({
        type: 'err',
        text: formatUserError(err, 'Impossible de mettre à jour votre fiche chauffeur pour le moment.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveOwnVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    if (!vehCategoryId) {
      setNotice({type: 'err', text: 'Veuillez sélectionner un type de véhicule (Bajaja, Taxi, Moto…).'});
      return;
    }
    if (!vehPlate.trim()) {
      setNotice({type: 'err', text: 'Veuillez saisir la plaque d’immatriculation de votre véhicule.'});
      return;
    }
    setVehBusy(true);
    try {
      const updated = await driverUpsertOwnVehicle({
        categoryId: vehCategoryId,
        plateNumber: vehPlate.trim().toUpperCase(),
        brand: vehBrand.trim(),
        model: vehModel.trim(),
        color: vehColor.trim(),
      });
      setProfile(updated);
      setEditingVehicle(false);
      await loadAll();
      await onRefreshContext();
      setNotice({
        type: 'ok',
        text: 'Votre véhicule a été enregistré. L’administration peut maintenant vérifier et contrôler vos informations.',
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: formatUserError(err, 'Impossible d’enregistrer votre véhicule pour le moment.'),
      });
    } finally {
      setVehBusy(false);
    }
  };

  const handleLinkFleet = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = fleetKeyInput.trim().toUpperCase();
    if (!clean) {
      setNotice({
        type: 'err',
        text: 'Veuillez saisir le code PIN fourni par votre gestionnaire de flotte.',
      });
      return;
    }
    setFleetBusy(true);
    setNotice(null);
    try {
      const updated = await driverLinkFleetByKey(clean);
      setProfile(updated);
      setFleetKeyInput('');
      setNotice({
        type: 'ok',
        text: `Demande envoyée à ${
          updated.pending_fleet_request?.company_name ||
          updated.pending_fleet_request?.manager_name ||
          'ce gestionnaire de flotte'
        }. En attente de validation.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: formatUserError(err, 'Impossible d’envoyer cette demande de liaison.'),
      });
    } finally {
      setFleetBusy(false);
    }
  };

  const handleCancelFleetRequest = async () => {
    setFleetBusy(true);
    setNotice(null);
    try {
      const updated = await driverCancelFleetRequest();
      setProfile(updated);
      setFleetModeChoice('independent');
      setNotice({
        type: 'ok',
        text: 'Demande de liaison annulée. Vous restez chauffeur indépendant.',
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: formatUserError(err, 'Impossible d’annuler cette demande.'),
      });
    } finally {
      setFleetBusy(false);
    }
  };

  const handleUnlinkFleet = async () => {
    setFleetBusy(true);
    setNotice(null);
    try {
      const updated = await driverUnlinkFleet();
      setProfile(updated);
      setConfirmUnlinkFleet(false);
      setFleetModeChoice('independent');
      setNotice({
        type: 'ok',
        text: 'Vous êtes désormais chauffeur indépendant.',
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: formatUserError(err, 'Impossible de vous détacher de cette flotte.'),
      });
    } finally {
      setFleetBusy(false);
    }
  };

  const toggleAvailability = async () => {
    if (!profile) return;
    setBusy(true);
    setNotice(null);
    const next = profile.status === 'online' ? 'offline' : 'online';
    try {
      let coords: {lat: number; lng: number} | null = null;
      if (next === 'online' && navigator.geolocation) {
        coords = await new Promise<{lat: number; lng: number} | null>((resolve) => {
          navigator.geolocation.getCurrentPosition(
            (p) => resolve({lat: p.coords.latitude, lng: p.coords.longitude}),
            () => resolve(null),
            {enableHighAccuracy: true, timeout: 6000},
          );
        });
      }
      await setDriverAvailability(next, coords);
      await onRefreshContext();
      await loadAll();
      setNotice({
        type: 'ok',
        text: next === 'online' ? 'Vous êtes en ligne.' : 'Vous êtes hors ligne.',
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: formatUserError(err, 'Impossible de modifier votre disponibilité pour le moment.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleAccept = async (bookingId: string) => {
    setBusy(true);
    setNotice(null);
    try {
      await acceptBooking(bookingId);
      await loadAll();
      setNotice({type: 'ok', text: 'Course acceptée !'});
    } catch (err) {
      setNotice({
        type: 'err',
        text: formatUserError(err, 'Impossible d’accepter cette course pour le moment.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async (bookingId: string) => {
    setBusy(true);
    setNotice(null);
    try {
      await rejectBookingOffer(bookingId);
      await loadAll();
    } catch (err) {
      setNotice({
        type: 'err',
        text: formatUserError(err, 'Impossible de traiter cette demande pour le moment.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleTransition = async (
    bookingId: string,
    status: 'in_progress' | 'completed' | 'cancelled',
  ) => {
    setBusy(true);
    setNotice(null);
    try {
      await updateBookingStatus(bookingId, status);
      await loadAll();
      setNotice({
        type: 'ok',
        text:
          status === 'in_progress'
            ? 'Course démarrée.'
            : status === 'completed'
              ? 'Course terminée.'
              : 'Course annulée.',
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: formatUserError(err, 'Impossible de mettre à jour le statut de la course.'),
      });
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-3xl border border-[#DCE6E9] bg-white p-10 text-center text-sm text-[#51666F]">
        Chargement du cockpit chauffeur…
      </div>
    );
  }

  // Aucun formulaire "Devenir chauffeur" : seul un administrateur crée / active un chauffeur
  if (!profile) {
    return (
      <div className="mx-auto max-w-lg rounded-3xl border border-[#DCE6E9] bg-white p-8 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FFF5E0] text-[#8A5A00]">
          <AlertTriangle className="h-7 w-7" />
        </div>
        <h1 className="mt-4 font-display text-xl font-bold text-[#0F2027]">
          Fiche chauffeur non configurée
        </h1>
        <p className="mt-2 text-sm text-[#51666F]">
          Votre compte chauffeur doit être activé et associé à un véhicule
          (Bajaja, Taxi, Moto…) par un administrateur nosyRide.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Cockpit sombre distinct de l'espace client */}
      <div className="rounded-3xl bg-[#0F2027] p-5 text-white shadow-lg sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl bg-[#0E7C94]/25 text-[#5ED1E5] ring-1 ring-[#5ED1E5]/30">
              <VehicleIcon
                iconKey={profile.category_icon ?? 'car'}
                className="h-7 w-7"
              />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-xl font-bold">
                  Cockpit Chauffeur
                </h1>
                <span
                  className={`rounded-full px-3 py-0.5 text-[11px] font-bold ${DRIVER_STATUS_META[profile.status].badgeClass}`}
                >
                  {DRIVER_STATUS_META[profile.status].label}
                </span>
                {profile.is_verified ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Vérifié
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Validation requise
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-slate-300">
                {profile.category_label || 'Véhicule non renseigné'} ·{' '}
                <span className="font-mono font-semibold text-white">
                  {profile.vehicle?.plate_number || 'Sans plaque'}
                </span>
                {profile.vehicle?.brand || profile.vehicle?.model
                  ? ` · ${profile.vehicle.brand} ${profile.vehicle.model}`.trimEnd()
                  : ''}
                {' · '}Permis {profile.license_number}
              </p>
              {gpsStatus && (
                <p className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-medium text-[#5ED1E5]">
                  <Navigation className="h-3 w-3" />
                  {gpsStatus}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setEditingSheet((v) => !v)}
              className="h-10 rounded-full border border-white/20 bg-white/10 px-4 text-xs font-semibold text-white transition-colors hover:bg-white/15"
            >
              {editingSheet ? 'Fermer ma fiche' : 'Ma fiche chauffeur'}
            </button>
            <button
              type="button"
              disabled={busy || profile.status === 'suspended' || profile.status === 'busy'}
              onClick={() => void toggleAvailability()}
              className={`inline-flex h-10 items-center gap-2 rounded-full px-5 text-xs font-bold text-white shadow-sm transition-colors disabled:opacity-50 ${
                profile.status === 'online'
                  ? 'bg-[#B9382C] hover:bg-[#9F2E24]'
                  : 'bg-[#0E7C94] hover:bg-[#0B667A]'
              }`}
            >
              <Power className="h-4 w-4" />
              <span>
                {profile.status === 'online' ? 'Passer hors ligne' : 'Passer en ligne'}
              </span>
            </button>
          </div>
        </div>

        {/* KPIs compacts intégrés dans le cockpit */}
        {stats && (
          <div className="mt-5 grid grid-cols-2 gap-3 border-t border-white/10 pt-4 sm:grid-cols-4">
            <div className="rounded-2xl bg-white/5 p-3">
              <p className="text-[11px] text-slate-300">Courses aujourd’hui</p>
              <p className="mt-0.5 font-display text-2xl font-bold text-white">
                {stats.today_rides}
              </p>
            </div>
            <div className="rounded-2xl bg-white/5 p-3">
              <p className="inline-flex items-center gap-1 text-[11px] text-slate-300">
                <Wallet className="h-3.5 w-3.5 text-emerald-300" />
                Gains nets
              </p>
              <p className="mt-0.5 font-display text-xl font-bold text-emerald-300">
                {formatMGA(stats.net_earnings)}
              </p>
            </div>
            <div className="rounded-2xl bg-white/5 p-3">
              <p className="text-[11px] text-slate-300">Total terminées</p>
              <p className="mt-0.5 font-display text-2xl font-bold text-white">
                {stats.total_rides}
              </p>
            </div>
            <div className="rounded-2xl bg-white/5 p-3">
              <p className="text-[11px] text-slate-300">Note moyenne</p>
              <p className="mt-0.5 inline-flex items-center gap-1.5 font-display text-2xl font-bold text-amber-300">
                <Star className="h-5 w-5 fill-amber-300 text-amber-300" />
                {Number(stats.rating || 0).toFixed(1)}
              </p>
            </div>
          </div>
        )}
      </div>

      {!profile.is_verified && (
        <div className="flex items-start gap-2 rounded-2xl border border-[#F0D594] bg-[#FFF9EB] px-4 py-3 text-xs text-[#6E4D08]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Votre compte est en attente de validation par un administrateur. Vous
            pourrez accepter des courses dès validation.
          </span>
        </div>
      )}

      {/* Mon véhicule personnel (déclaré par le chauffeur, vérifié par l'administration) */}
      <section className="rounded-3xl border border-[#DCE6E9] bg-white p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                profile.vehicle
                  ? 'bg-[#EEF6F7] text-[#043F46]'
                  : 'bg-[#FFF5E1] text-[#8A5A00]'
              }`}
            >
              <CarFront className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-sm font-bold text-[#0F2027]">
                Mon véhicule
                <span
                  className={`ms-2 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    profile.vehicle
                      ? 'bg-[#E8F6EE] text-[#145C35]'
                      : 'bg-[#FFF5E1] text-[#8A5A00]'
                  }`}
                >
                  {profile.vehicle ? 'Enregistré' : 'À renseigner'}
                </span>
              </h2>
              {profile.vehicle ? (
                <p className="mt-0.5 text-xs text-[#51666F]">
                  <strong className="text-[#0F2027]">
                    {profile.category_label || 'Véhicule'}
                  </strong>
                  {' · '}
                  <span className="font-mono font-semibold text-[#0F2027]">
                    {profile.vehicle.plate_number}
                  </span>
                  {profile.vehicle.brand || profile.vehicle.model
                    ? ` · ${profile.vehicle.brand} ${profile.vehicle.model}`.trimEnd()
                    : ''}
                  {profile.vehicle.color ? ` · ${profile.vehicle.color}` : ''}
                  <span className="block text-[11px] text-[#667B83]">
                    L’administration vérifie et contrôle vos informations sans attribuer de véhicule.
                  </span>
                </p>
              ) : (
                <p className="mt-0.5 text-xs text-[#51666F]">
                  Vous n’avez pas encore renseigné votre propre véhicule (Bajaja, Taxi, Moto…).
                  Enregistrez-le ici pour contrôle et validation par l’administration.
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setEditingVehicle((v) => !v)}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-[#043F46] px-4 text-xs font-semibold text-white hover:bg-[#06555F]"
          >
            <CarFront className="h-3.5 w-3.5" />
            {editingVehicle
              ? 'Fermer'
              : profile.vehicle
                ? 'Modifier mon véhicule'
                : 'Déclarer mon véhicule'}
          </button>
        </div>

        {editingVehicle && (
          <form
            onSubmit={(e) => void handleSaveOwnVehicle(e)}
            className="space-y-3 border-t border-[#EEF2F3] pt-3"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#51666F]">
                  Type de véhicule *
                </label>
                <select
                  value={vehCategoryId}
                  onChange={(e) => setVehCategoryId(e.target.value)}
                  required
                  className="h-11 w-full rounded-xl border border-[#CBD6DA] bg-white px-3 text-sm text-[#0F2027]"
                >
                  <option value="">Choisir (Bajaja, Taxi, Moto…)</option>
                  {vehicleCategories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#51666F]">
                  Plaque d’immatriculation *
                </label>
                <input
                  type="text"
                  value={vehPlate}
                  onChange={(e) => setVehPlate(e.target.value.toUpperCase())}
                  placeholder="Ex : 1234 TBA"
                  maxLength={24}
                  required
                  className="h-11 w-full rounded-xl border border-[#CBD6DA] bg-white px-3 text-sm uppercase"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#51666F]">
                  Marque (optionnel)
                </label>
                <input
                  type="text"
                  value={vehBrand}
                  onChange={(e) => setVehBrand(e.target.value)}
                  placeholder="Ex : Bajaj, Toyota, Honda…"
                  maxLength={60}
                  className="h-11 w-full rounded-xl border border-[#CBD6DA] bg-white px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#51666F]">
                  Modèle (optionnel)
                </label>
                <input
                  type="text"
                  value={vehModel}
                  onChange={(e) => setVehModel(e.target.value)}
                  placeholder="Ex : RE, Corolla…"
                  maxLength={60}
                  className="h-11 w-full rounded-xl border border-[#CBD6DA] bg-white px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#51666F]">
                  Couleur (optionnel)
                </label>
                <input
                  type="text"
                  value={vehColor}
                  onChange={(e) => setVehColor(e.target.value)}
                  placeholder="Ex : Jaune, Blanc…"
                  maxLength={40}
                  className="h-11 w-full rounded-xl border border-[#CBD6DA] bg-white px-3 text-sm"
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={vehBusy}
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#043F46] px-5 text-xs font-semibold text-white hover:bg-[#06555F] disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
                {vehBusy ? 'Enregistrement…' : 'Enregistrer mon véhicule'}
              </button>
              <button
                type="button"
                onClick={() => setEditingVehicle(false)}
                className="h-10 rounded-full border border-[#DCE6E9] px-4 text-xs font-semibold text-[#51666F] hover:bg-[#F4F7F8]"
              >
                Annuler
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Statut d'affiliation : Indépendant ou lié à un seul gestionnaire de flotte via code PIN validé */}
      <section className="rounded-3xl border border-[#DCE6E9] bg-white p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EEF6F7] text-[#0B3138]">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-sm font-bold text-[#0F2027]">
                Affiliation Flotte
                <span className="ms-2 rounded-full bg-[#F2F5F6] px-2 py-0.5 text-[10px] font-semibold text-[#51666F]">
                  {profile.fleet_manager
                    ? 'Lié & validé'
                    : profile.pending_fleet_request
                      ? 'En attente de validation'
                      : 'Indépendant'}
                </span>
              </h2>
              {profile.fleet_manager ? (
                <p className="mt-0.5 text-xs text-[#51666F]">
                  Lié à{' '}
                  <strong className="text-[#0F2027]">
                    {profile.fleet_manager.company_name || profile.fleet_manager.name}
                  </strong>
                  {profile.fleet_manager.phone
                    ? ` · ${profile.fleet_manager.phone}`
                    : ''}
                  {typeof profile.fleet_payouts_total === 'number' &&
                  profile.fleet_payouts_total > 0
                    ? ` · Versements reçus : ${formatMGA(profile.fleet_payouts_total)}`
                    : ''}
                </p>
              ) : profile.pending_fleet_request ? (
                <p className="mt-0.5 text-xs text-[#8A5A00]">
                  Votre demande avec le code PIN{' '}
                  <span className="font-mono font-bold">
                    {profile.pending_fleet_request.fleet_key}
                  </span>{' '}
                  ({profile.pending_fleet_request.company_name ||
                    profile.pending_fleet_request.manager_name}
                  ) attend la validation du gestionnaire de flotte.
                </p>
              ) : (
                <p className="mt-0.5 text-xs text-[#667B83]">
                  Indiquez si vous travaillez en indépendant ou si vous êtes rattaché à un
                  gestionnaire de flotte (un seul gestionnaire maximum).
                </p>
              )}
            </div>
          </div>

          {profile.fleet_manager ? (
            confirmUnlinkFleet ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={fleetBusy}
                  onClick={() => void handleUnlinkFleet()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#B9382C] px-3.5 text-xs font-semibold text-white hover:bg-[#9F2E24] disabled:opacity-50"
                >
                  Confirmer
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmUnlinkFleet(false)}
                  className="h-9 rounded-full border border-[#CBD6DA] px-3 text-xs font-semibold text-[#51666F]"
                >
                  Annuler
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmUnlinkFleet(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#CBD6DA] px-3.5 text-xs font-semibold text-[#51666F] hover:border-[#D4A09B] hover:bg-[#FDF4F3] hover:text-[#9F2E24]"
              >
                <Unlink className="h-3.5 w-3.5" />
                Se détacher
              </button>
            )
          ) : profile.pending_fleet_request ? (
            <button
              type="button"
              disabled={fleetBusy}
              onClick={() => void handleCancelFleetRequest()}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#D4A09B] px-3.5 text-xs font-semibold text-[#9A2C22] hover:bg-[#FDF4F3] disabled:opacity-50"
            >
              Annuler la demande
            </button>
          ) : null}
        </div>

        {/* Sélecteur clair Indépendant / Lié à une flotte */}
        {!profile.fleet_manager && !profile.pending_fleet_request && (
          <div className="space-y-3 border-t border-[#EEF2F3] pt-3">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setFleetModeChoice('independent')}
                aria-pressed={fleetModeChoice === 'independent'}
                className={`flex items-center justify-between rounded-2xl border px-4 py-2.5 text-left text-xs font-semibold transition-colors ${
                  fleetModeChoice === 'independent'
                    ? 'border-[#043F46] bg-[#EEF6F7] text-[#043F46]'
                    : 'border-[#DCE6E9] text-[#51666F] hover:bg-[#F4F7F8]'
                }`}
              >
                <span>Chauffeur indépendant</span>
                {fleetModeChoice === 'independent' && <Check className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => setFleetModeChoice('fleet')}
                aria-pressed={fleetModeChoice === 'fleet'}
                className={`flex items-center justify-between rounded-2xl border px-4 py-2.5 text-left text-xs font-semibold transition-colors ${
                  fleetModeChoice === 'fleet'
                    ? 'border-[#0B3138] bg-[#EEF6F7] text-[#0B3138]'
                    : 'border-[#DCE6E9] text-[#51666F] hover:bg-[#F4F7F8]'
                }`}
              >
                <span>Lié à un gestionnaire de flotte</span>
                {fleetModeChoice === 'fleet' && <Check className="h-4 w-4" />}
              </button>
            </div>

            {fleetModeChoice === 'fleet' && (
              <form
                onSubmit={(e) => void handleLinkFleet(e)}
                className="flex flex-col gap-2 sm:flex-row sm:items-center"
              >
                <div className="relative flex-1">
                  <KeyRound className="pointer-events-none absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#667B83]" />
                  <input
                    type="text"
                    value={fleetKeyInput}
                    onChange={(e) => setFleetKeyInput(e.target.value.toUpperCase())}
                    placeholder="Code PIN de liaison (ex: NRF-XXXXXXXX)"
                    maxLength={20}
                    aria-label="Code PIN de liaison flotte"
                    className="h-10 w-full rounded-xl border border-[#CBD6DA] bg-white ps-8 pe-3 font-mono text-xs uppercase placeholder:font-sans placeholder:normal-case placeholder:text-[#667B83] focus:border-[#0B3138] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={fleetBusy || !fleetKeyInput.trim()}
                  className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#0B3138] px-4 text-xs font-semibold text-white hover:bg-[#12454E] disabled:opacity-50"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  {fleetBusy ? 'Envoi…' : 'Envoyer la demande'}
                </button>
              </form>
            )}
          </div>
        )}
      </section>

      {/* Édition fiche chauffeur + champs personnalisés configurés par Super Admin */}
      {editingSheet && (
        <form
          onSubmit={(e) => void handleSaveDriverSheet(e)}
          className="space-y-4 rounded-3xl border border-[#DCE6E9] bg-white p-5"
        >
          <h2 className="font-display text-base font-bold text-[#0F2027]">
            Ma fiche chauffeur
          </h2>
          <p className="text-xs text-[#667B83]">
            Votre véhicule ({profile.category_label || 'non renseigné'}) peut être
            enregistré ou modifié dans la section « Mon véhicule ». L’administration
            vérifie et contrôle vos documents.
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#51666F]">
                Numéro de permis
              </label>
              <input
                type="text"
                value={licenseNumber}
                onChange={(e) => setLicenseNumber(e.target.value)}
                className="h-11 w-full rounded-xl border border-[#CBD6DA] px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#51666F]">
                Plaque du véhicule
              </label>
              <input
                type="text"
                value={plateNumber}
                onChange={(e) => setPlateNumber(e.target.value)}
                disabled={!profile.vehicle}
                className="h-11 w-full rounded-xl border border-[#CBD6DA] px-3 text-sm uppercase disabled:bg-[#F4F7F8]"
              />
            </div>
          </div>

          {driverFieldDefs.length > 0 && (
            <div className="space-y-2 border-t border-[#EEF2F3] pt-3">
              <p className="text-[11px] font-bold uppercase tracking-wide text-[#51666F]">
                Informations complémentaires demandées
              </p>
              <CustomFieldsForm
                fields={driverFieldDefs}
                values={driverCustomValues}
                compact
                onChange={(key, value) =>
                  setDriverCustomValues((prev) => ({...prev, [key]: value}))
                }
              />
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="h-11 rounded-full bg-[#0F2027] px-6 text-xs font-semibold text-white hover:bg-[#1A3540] disabled:opacity-50"
          >
            Enregistrer ma fiche
          </button>
        </form>
      )}

      {notice && (
        <p
          role={notice.type === 'err' ? 'alert' : 'status'}
          className={`rounded-2xl px-4 py-3 text-xs font-medium ${
            notice.type === 'err'
              ? 'bg-[#FDF4F3] text-[#9F2E24]'
              : 'bg-[#E8F6EE] text-[#145C35]'
          }`}
        >
          {notice.text}
        </p>
      )}

      {/* Courses actives */}
      {activeBookings.length > 0 && (
        <div className="space-y-3">
          <h2 className="font-display text-base font-bold text-[#0F2027]">
            Mission en cours ({activeBookings.length})
          </h2>
          {activeBookings.map((b) => (
            <div
              key={b.id}
              className="rounded-3xl border-2 border-[#0E7C94] bg-white p-5 space-y-3 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${BOOKING_STATUS_META[b.status].badgeClass}`}
                  >
                    {BOOKING_STATUS_META[b.status].label}
                  </span>
                  <span className="text-xs font-semibold text-[#51666F]">
                    {b.counterpart_name || 'Client'}
                  </span>
                </div>
                <span className="font-display text-lg font-bold text-[#043F46]">
                  {formatMGA(b.estimated_price)}
                </span>
              </div>
              <div className="space-y-1.5 text-sm text-[#0F2027]">
                <p className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 shrink-0 text-[#0E7C94]" />
                  <span>{b.pickup_address || 'Point de départ'}</span>
                </p>
                <p className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 shrink-0 text-[#D97706]" />
                  <span>{b.dropoff_address || 'Destination'}</span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {b.status === 'accepted' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleTransition(b.id, 'in_progress')}
                    className="h-11 rounded-full bg-[#0E7C94] px-6 text-xs font-bold text-white hover:bg-[#0B667A] disabled:opacity-50"
                  >
                    Démarrer la course
                  </button>
                )}
                {b.status === 'in_progress' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleTransition(b.id, 'completed')}
                    className="h-11 rounded-full bg-[#145C35] px-6 text-xs font-bold text-white hover:bg-[#0F4729] disabled:opacity-50"
                  >
                    Terminer la course
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenBooking(b.id)}
                  className="inline-flex h-11 items-center gap-1.5 rounded-full border border-[#DCE6E9] px-4 text-xs font-semibold text-[#0F2027] hover:bg-[#F4F7F8]"
                >
                  <MessageSquare className="h-4 w-4" />
                  <span>Détails & chat</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleTransition(b.id, 'cancelled')}
                  className="h-11 rounded-full border border-[#D4A09B] px-4 text-xs font-semibold text-[#9A2C22] hover:bg-[#FDF4F3] disabled:opacity-50"
                >
                  Annuler
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Demandes disponibles correspondant à son type de véhicule */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-[#0F2027]">
              Demandes pour {profile.category_label || 'votre véhicule'} ({available.length})
            </h2>
            <p className="text-[11px] text-[#667B83]">
              Uniquement les courses compatibles avec votre véhicule assigné.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#DCE6E9] bg-white px-3.5 text-xs font-semibold text-[#51666F] hover:bg-[#F4F7F8]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Actualiser</span>
          </button>
        </div>

        {available.length === 0 ? (
          <div className="rounded-3xl border border-[#DCE6E9] bg-white p-8 text-center text-xs text-[#667B83]">
            Aucune demande en attente pour le moment. Restez en ligne pour recevoir
            les prochaines courses.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {available.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-3xl border border-[#DCE6E9] bg-white p-5 space-y-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#51666F]">
                      {item.customer_name} · {PAYMENT_METHOD_LABELS[item.payment_method]}
                    </span>
                    <span className="font-display text-base font-bold text-[#0F2027]">
                      {formatMGA(item.estimated_price)}
                    </span>
                  </div>
                  <div className="mt-2.5 space-y-1 text-xs text-[#0F2027]">
                    <p className="flex items-center gap-2">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-[#0E7C94]" />
                      <span>{item.pickup_address || 'Point de départ'}</span>
                    </p>
                    <p className="flex items-center gap-2">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-[#D97706]" />
                      <span>{item.dropoff_address || 'Destination'}</span>
                    </p>
                  </div>
                  {item.notes && (
                    <p className="mt-2 rounded-xl bg-[#F4F7F8] px-3 py-1.5 text-[11px] text-[#354A52]">
                      Note : {item.notes}
                    </p>
                  )}
                  <CustomFieldsSummary
                    data={item.custom_data}
                    definitions={bookingFieldDefs}
                    className="mt-2"
                  />
                  <p className="mt-2 text-[11px] text-[#667B83]">
                    {item.distance_km} km · {formatDateTimeFR(item.scheduled_at ?? item.created_at)}
                  </p>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busy || !profile.is_verified || !profile.vehicle}
                    onClick={() => void handleAccept(item.id)}
                    className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-[#0F2027] px-4 text-xs font-bold text-white hover:bg-[#1A3540] disabled:opacity-50"
                  >
                    <Check className="h-4 w-4" />
                    <span>Accepter</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleReject(item.id)}
                    className="inline-flex h-10 items-center justify-center gap-1 rounded-full border border-[#DCE6E9] px-4 text-xs font-semibold text-[#51666F] hover:bg-[#F4F7F8] disabled:opacity-50"
                  >
                    <X className="h-4 w-4" />
                    <span>Refuser</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
