import {useCallback, useEffect, useState} from 'react';
import {
  BarChart3,
  Car,
  CreditCard,
  ListChecks,
  MapPin,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Truck,
  Users,
  X,
} from 'lucide-react';
import {formatUserError} from '../utils/errorMessages';
import {
  adminAssignVehicle,
  adminGetBookings,
  adminGetCustomFields,
  adminGetDrivers,
  adminGetPayments,
  adminGetStats,
  adminGetUsers,
  adminGetVehicleCategories,
  adminGetVehicles,
  adminPromoteDriver,
  adminRecordRefund,
  adminSetDriverStatus,
  adminSetUserRole,
  adminSetUserStatus,
  adminUpdateCommission,
  type AdminBookingRecord,
  type AdminDriverRecord,
  type AdminPaymentsResponse,
  type AdminStatsResponse,
  type AdminUserRecord,
  type AdminVehicleCategoryRecord,
  type AdminVehicleRecord,
  type CustomFieldDefinition,
  type UserRoleCode,
} from '../services/api';
import {
  BOOKING_STATUS_META,
  DRIVER_STATUS_META,
  formatDateTimeFR,
  formatMGA,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_META,
  ROLE_LABELS,
} from '../services/bookingLabels';
import {AdminVehicleConfigPanel} from './AdminVehicleConfigPanel';
import {AdminCustomFieldsPanel} from './AdminCustomFieldsPanel';
import {AdminLiveMapPanel} from './AdminLiveMapPanel';
import {CustomFieldsSummary} from './CustomFieldsForm';

type AdminTab =
  | 'stats'
  | 'map'
  | 'users'
  | 'drivers'
  | 'fleet'
  | 'fields'
  | 'bookings'
  | 'payments';

interface AdminDashboardViewProps {
  isSuperAdmin?: boolean;
}

export function AdminDashboardView({isSuperAdmin = false}: AdminDashboardViewProps) {
  const [tab, setTab] = useState<AdminTab>('stats');
  const [mapFocusUserId, setMapFocusUserId] = useState<string | null>(null);
  const [mapInitialRole, setMapInitialRole] = useState<
    'ALL' | 'ADMIN' | 'FLEET_MANAGER' | 'DRIVER' | 'CLIENT'
  >('ALL');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{type: 'ok' | 'err'; text: string} | null>(null);

  const [stats, setStats] = useState<AdminStatsResponse | null>(null);
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [drivers, setDrivers] = useState<AdminDriverRecord[]>([]);
  const [bookings, setBookings] = useState<AdminBookingRecord[]>([]);
  const [payments, setPayments] = useState<AdminPaymentsResponse | null>(null);
  const [categories, setCategories] = useState<AdminVehicleCategoryRecord[]>([]);
  const [vehicles, setVehicles] = useState<AdminVehicleRecord[]>([]);
  const [customFields, setCustomFields] = useState<CustomFieldDefinition[]>([]);

  const [commissionInput, setCommissionInput] = useState('10');
  const [refundTarget, setRefundTarget] = useState<{
    bookingId: string;
    maxAmount: number;
    label: string;
  } | null>(null);
  const [refundAmount, setRefundAmount] = useState('');

  // Modal nomination chauffeur (seul l'admin peut promouvoir un compte en chauffeur)
  const [promoteTarget, setPromoteTarget] = useState<AdminUserRecord | null>(null);
  const [promoteLicense, setPromoteLicense] = useState('');
  const [promotePlate, setPromotePlate] = useState('');
  const [promoteCategoryId, setPromoteCategoryId] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [st, us, dr, bk, pay, cats, vehs, flds] = await Promise.all([
        adminGetStats(),
        adminGetUsers(),
        adminGetDrivers(),
        adminGetBookings(),
        adminGetPayments(),
        adminGetVehicleCategories().catch(() => [] as AdminVehicleCategoryRecord[]),
        adminGetVehicles().catch(() => [] as AdminVehicleRecord[]),
        isSuperAdmin
          ? adminGetCustomFields().catch(() => [] as CustomFieldDefinition[])
          : Promise.resolve([] as CustomFieldDefinition[]),
      ]);
      setStats(st);
      setUsers(isSuperAdmin ? us : us.filter((u) => u.role !== 'SUPER_ADMIN'));
      setDrivers(dr);
      setBookings(bk);
      setPayments(pay);
      setCategories(cats);
      setVehicles(vehs);
      setCustomFields(flds);
      setCommissionInput(String(Math.round((pay.commission_rate ?? 0.1) * 1000) / 10));
      if (!promoteCategoryId && cats.length > 0) {
        const firstActive = cats.find((c) => c.is_active) ?? cats[0];
        setPromoteCategoryId(firstActive.id);
      }
    } catch (err) {
      setNotice({
        type: 'err',
        text:
        formatUserError(err, 'Accès administrateur requis ou erreur de chargement.'),
      });
    } finally {
      setLoading(false);
    }
  }, [isSuperAdmin, promoteCategoryId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleToggleUser = async (user: AdminUserRecord) => {
    setBusy(true);
    setNotice(null);
    const next = user.status === 'active' ? 'deactivated' : 'active';
    try {
      await adminSetUserStatus(user.id, next);
      await loadAll();
      setNotice({
        type: 'ok',
        text: `Compte ${next === 'active' ? 'réactivé' : 'désactivé'}.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: formatUserError(err, 'Impossible de modifier ce compte pour le moment.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRoleChange = async (user: AdminUserRecord, nextRole: UserRoleCode) => {
    if (nextRole === user.role) return;
    setBusy(true);
    setNotice(null);
    try {
      await adminSetUserRole(user.id, nextRole);
      await loadAll();
      setNotice({
        type: 'ok',
        text: `Rôle de ${user.email} mis à jour : ${ROLE_LABELS[nextRole]}.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: formatUserError(err, 'Impossible de modifier ce rôle pour le moment.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handlePromoteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoteTarget) return;
    setBusy(true);
    setNotice(null);
    try {
      await adminPromoteDriver({
        userId: promoteTarget.id,
        licenseNumber: promoteLicense.trim(),
        plateNumber: promotePlate.trim() || null,
        categoryId: promoteCategoryId || null,
        isVerified: true,
      });
      setPromoteTarget(null);
      setPromoteLicense('');
      setPromotePlate('');
      await loadAll();
      setNotice({
        type: 'ok',
        text: `${promoteTarget.email} est désormais Chauffeur vérifié.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: formatUserError(err, 'Impossible de nommer ce chauffeur pour le moment.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleAssignVehicle = async (driverId: string, vehicleId: string) => {
    setBusy(true);
    setNotice(null);
    try {
      await adminAssignVehicle(driverId, vehicleId || null);
      await loadAll();
      setNotice({type: 'ok', text: 'Affectation du véhicule mise à jour.'});
    } catch (err) {
      setNotice({
        type: 'err',
        text: formatUserError(err, 'Impossible d’affecter ce véhicule pour le moment.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDriverAction = async (
    driverId: string,
    status: 'online' | 'offline' | 'suspended' | null,
    isVerified: boolean | null,
    okText: string,
  ) => {
    setBusy(true);
    setNotice(null);
    try {
      await adminSetDriverStatus(driverId, status, isVerified);
      await loadAll();
      setNotice({type: 'ok', text: okText});
    } catch (err) {
      setNotice({
        type: 'err',
        text: formatUserError(err, 'Impossible de mettre à jour ce chauffeur pour le moment.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCommissionSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const pct = Number(commissionInput.replace(',', '.'));
    if (!Number.isFinite(pct) || pct < 0 || pct > 50) {
      setNotice({
        type: 'err',
        text: 'Le taux de commission doit être compris entre 0 % et 50 %.',
      });
      return;
    }
    setBusy(true);
    try {
      await adminUpdateCommission(pct / 100);
      await loadAll();
      setNotice({type: 'ok', text: `Commission mise à jour : ${pct} %.`});
    } catch (err) {
      setNotice({
        type: 'err',
        text: formatUserError(err, 'Impossible de mettre à jour la commission pour le moment.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRefundSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundTarget) return;
    const amount = Number(refundAmount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > refundTarget.maxAmount) {
      setNotice({
        type: 'err',
        text: `Montant invalide (entre 1 et ${formatMGA(refundTarget.maxAmount)}).`,
      });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      await adminRecordRefund(refundTarget.bookingId, amount);
      setRefundTarget(null);
      setRefundAmount('');
      await loadAll();
      setNotice({type: 'ok', text: `Remboursement de ${formatMGA(amount)} enregistré.`});
    } catch (err) {
      setNotice({
        type: 'err',
        text: formatUserError(err, 'Impossible d’enregistrer ce remboursement pour le moment.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const tabs: Array<{id: AdminTab; label: string; icon: typeof BarChart3}> = [
    {id: 'stats', label: 'Statistiques', icon: BarChart3},
    {id: 'map', label: 'Carte temps réel', icon: MapPin},
    {id: 'users', label: 'Utilisateurs & Rôles', icon: Users},
    {id: 'drivers', label: 'Chauffeurs', icon: Car},
    {id: 'fleet', label: 'Types & Flotte', icon: Truck},
    ...(isSuperAdmin
      ? [{id: 'fields' as const, label: 'Formulaires', icon: SlidersHorizontal}]
      : []),
    {id: 'bookings', label: 'Courses', icon: ListChecks},
    {id: 'payments', label: 'Paiements', icon: CreditCard},
  ];

  const maxDayAmount = Math.max(
    1,
    ...(stats?.revenue_last_7_days?.map((d) => Number(d.amount) || 0) ?? [0]),
  );

  const clientProfileDefs = customFields.filter(
    (f) => f.target_role === 'CLIENT' && f.context === 'profile',
  );
  const clientBookingDefs = customFields.filter(
    (f) => f.target_role === 'CLIENT' && f.context === 'booking',
  );
  const driverProfileDefs = customFields.filter((f) => f.target_role === 'DRIVER');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#043F46] text-white">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display text-xl font-bold text-[#0F2027]">
              Console {isSuperAdmin ? 'Super Admin' : 'Administration'}
            </h1>
            <p className="text-xs text-[#667B83]">
              Suivi GPS temps réel, contrôle des chauffeurs & véhicules (Bajaja, Taxi, Moto…), rôles et formulaires
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setMapInitialRole('DRIVER');
              setMapFocusUserId(null);
              setTab('map');
            }}
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#0E7C94] px-4 text-xs font-semibold text-white hover:bg-[#0B667A]"
          >
            <MapPin className="h-3.5 w-3.5" />
            <span>Suivre les chauffeurs</span>
          </button>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex h-10 items-center gap-1.5 rounded-full border border-[#DCE6E9] bg-white px-4 text-xs font-semibold text-[#51666F] hover:bg-[#F4F7F8]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Actualiser</span>
          </button>
        </div>
      </div>

      {/* Onglets */}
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
                  ? 'bg-[#043F46] text-white'
                  : 'text-[#51666F] hover:bg-[#F4F7F8]'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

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

      {loading ? (
        <div className="rounded-3xl border border-[#DCE6E9] bg-white p-10 text-center text-sm text-[#51666F]">
          Chargement des données d’administration…
        </div>
      ) : (
        <>
          {/* === STATISTIQUES === */}
          {tab === 'stats' && stats && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div className="rounded-3xl border border-[#DCE6E9] bg-white p-4">
                  <p className="text-[11px] font-semibold text-[#667B83]">Courses totales</p>
                  <p className="mt-1 font-display text-2xl font-bold text-[#0F2027]">
                    {stats.rides_total}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#667B83]">
                    {stats.rides_today} aujourd’hui · {stats.rides_active} actives
                  </p>
                </div>
                <div className="rounded-3xl border border-[#DCE6E9] bg-white p-4">
                  <p className="text-[11px] font-semibold text-[#667B83]">Chiffre d’affaires</p>
                  <p className="mt-1 font-display text-2xl font-bold text-[#043F46]">
                    {formatMGA(stats.revenue_total)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#667B83]">
                    Mois : {formatMGA(stats.revenue_month)}
                  </p>
                </div>
                <div className="rounded-3xl border border-[#DCE6E9] bg-white p-4">
                  <p className="text-[11px] font-semibold text-[#667B83]">Commissions</p>
                  <p className="mt-1 font-display text-2xl font-bold text-[#0E7C94]">
                    {formatMGA(stats.commission_total)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#667B83]">
                    Remboursé : {formatMGA(stats.refunds_total)}
                  </p>
                </div>
                <div className="rounded-3xl border border-[#DCE6E9] bg-white p-4">
                  <p className="text-[11px] font-semibold text-[#667B83]">Chauffeurs / Comptes</p>
                  <p className="mt-1 font-display text-2xl font-bold text-[#0F2027]">
                    {stats.drivers_total} / {stats.users_total}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#667B83]">
                    {stats.drivers_online} en ligne · {vehicles.length} véhicules
                  </p>
                </div>
              </div>

              <div className="rounded-3xl border border-[#DCE6E9] bg-white p-5">
                <h2 className="text-sm font-bold text-[#0F2027]">
                  Revenus des 7 derniers jours
                </h2>
                <div className="mt-4 flex h-44 items-end gap-2 sm:gap-4">
                  {(stats.revenue_last_7_days || []).map((point) => {
                    const amount = Number(point.amount) || 0;
                    const pct = Math.max(4, Math.round((amount / maxDayAmount) * 100));
                    return (
                      <div
                        key={point.day}
                        className="flex flex-1 flex-col items-center gap-1.5"
                      >
                        <span className="text-[10px] font-semibold text-[#043F46]">
                          {amount > 0 ? `${Math.round(amount / 1000)}k` : '0'}
                        </span>
                        <div className="flex h-32 w-full items-end rounded-xl bg-[#F4F7F8] p-1">
                          <div
                            className="w-full rounded-lg bg-[#043F46] transition-all"
                            style={{height: `${pct}%`}}
                          />
                        </div>
                        <span className="text-[10px] text-[#667B83]">
                          {point.day.slice(5)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-3xl border border-[#DCE6E9] bg-white p-5">
                <h2 className="text-sm font-bold text-[#0F2027]">Courses récentes</h2>
                <div className="mt-3 space-y-2">
                  {(stats.recent_rides || []).map((ride) => (
                    <div
                      key={ride.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#F4F7F8] px-4 py-3 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-[#0F2027]">
                          {ride.pickup_address || 'Départ'} →{' '}
                          {ride.dropoff_address || 'Arrivée'}
                        </p>
                        <p className="text-[11px] text-[#667B83]">
                          {formatDateTimeFR(ride.created_at)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${BOOKING_STATUS_META[ride.status].badgeClass}`}
                        >
                          {BOOKING_STATUS_META[ride.status].label}
                        </span>
                        <span className="font-bold text-[#043F46]">
                          {formatMGA(ride.estimated_price)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* === UTILISATEURS & RÔLES === */}
          {tab === 'users' && (
            <div className="overflow-x-auto rounded-3xl border border-[#DCE6E9] bg-white">
              <table className="w-full min-w-[780px] text-left text-xs">
                <thead className="border-b border-[#EEF2F3] bg-[#F4F7F8] text-[#51666F]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Utilisateur</th>
                    <th className="px-4 py-3 font-semibold">Rôle</th>
                    <th className="px-4 py-3 font-semibold">Courses</th>
                    <th className="px-4 py-3 font-semibold">Statut</th>
                    <th className="px-4 py-3 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F3]">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#0F2027]">
                          {u.first_name} {u.last_name}
                        </p>
                        <p className="text-[11px] text-[#667B83]">{u.email}</p>
                        {u.fleet_key && (
                          <p className="mt-0.5 inline-block rounded-md bg-[#EEF6F7] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#0B3138]">
                            Clé : {u.fleet_key}
                          </p>
                        )}
                        <CustomFieldsSummary
                          data={u.custom_data}
                          definitions={clientProfileDefs}
                          className="mt-1"
                        />
                      </td>
                      <td className="px-4 py-3">
                        {isSuperAdmin ? (
                          <select
                            disabled={busy}
                            value={u.role}
                            onChange={(e) =>
                              void handleRoleChange(u, e.target.value as UserRoleCode)
                            }
                            aria-label={`Rôle de ${u.email}`}
                            className="h-9 rounded-xl border border-[#CBD6DA] bg-white px-2.5 text-xs font-semibold text-[#0F2027]"
                          >
                            <option value="CLIENT">Client</option>
                            <option value="DRIVER">Chauffeur</option>
                            <option value="FLEET_MANAGER">Gestionnaire de flotte</option>
                            <option value="ADMIN">Administrateur</option>
                            <option value="SUPER_ADMIN">Super Admin</option>
                          </select>
                        ) : (
                          <span className="font-medium text-[#0F2027]">
                            {ROLE_LABELS[u.role]}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-[#0F2027]">
                        {u.rides_count}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            u.status === 'active'
                              ? 'bg-[#E8F6EE] text-[#145C35]'
                              : 'bg-[#FDECEB] text-[#9A2C22]'
                          }`}
                        >
                          {u.status === 'active' ? 'Actif' : 'Désactivé'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          {u.role === 'CLIENT' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                setPromoteTarget(u);
                                setPromoteLicense('');
                                setPromotePlate('');
                              }}
                              className="rounded-full bg-[#043F46] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#06555F] disabled:opacity-50"
                            >
                              Nommer chauffeur
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleToggleUser(u)}
                            className="rounded-full border border-[#DCE6E9] px-3 py-1.5 text-[11px] font-semibold text-[#043F46] hover:bg-[#F4F7F8] disabled:opacity-50"
                          >
                            {u.status === 'active' ? 'Désactiver' : 'Réactiver'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* === CHAUFFEURS === */}
          {tab === 'drivers' && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {drivers.map((d) => (
                <div
                  key={d.id}
                  className="rounded-3xl border border-[#DCE6E9] bg-white p-5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-display text-base font-bold text-[#0F2027]">
                        {d.first_name} {d.last_name}
                      </p>
                      <p className="text-xs text-[#667B83]">
                        {d.email} · {d.phone || 'Sans tél.'}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${DRIVER_STATUS_META[d.status].badgeClass}`}
                    >
                      {DRIVER_STATUS_META[d.status].label}
                    </span>
                  </div>
                  <div className="rounded-2xl bg-[#F4F7F8] p-3 text-xs space-y-1.5">
                    <p>
                      Permis : <span className="font-mono">{d.license_number}</span> ·{' '}
                      {d.category_label || 'Sans type'}
                    </p>
                    <p>
                      Courses : <strong>{d.completed_rides}</strong> · CA :{' '}
                      <strong>{formatMGA(d.gross_revenue)}</strong>
                    </p>
                    <div className="pt-1">
                      <label className="mb-1 block text-[11px] font-semibold text-[#51666F]">
                        Véhicule déclaré / contrôlé
                      </label>
                      <select
                        disabled={busy}
                        value={d.vehicle_id ?? ''}
                        onChange={(e) =>
                          void handleAssignVehicle(d.id, e.target.value)
                        }
                        className="h-9 w-full rounded-xl border border-[#CBD6DA] bg-white px-2.5 text-xs font-medium text-[#0F2027]"
                      >
                        <option value="">— Aucun véhicule déclaré —</option>
                        {vehicles.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.category_label} · {v.plate_number}
                            {v.brand || v.model ? ` (${v.brand} ${v.model})`.trimEnd() : ''}
                            {v.driver_id && v.driver_id !== d.id
                              ? ` [lié à ${v.driver_name}]`
                              : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <CustomFieldsSummary
                    data={d.custom_data}
                    definitions={driverProfileDefs}
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setMapInitialRole('DRIVER');
                        setMapFocusUserId(d.id);
                        setTab('map');
                      }}
                      className="inline-flex items-center gap-1 rounded-full bg-[#EEF6F7] px-3.5 py-1.5 text-xs font-semibold text-[#043F46] hover:bg-[#DCECEF]"
                    >
                      <MapPin className="h-3.5 w-3.5 text-[#0E7C94]" />
                      Suivre en direct
                    </button>
                    {!d.is_verified && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void handleDriverAction(
                            d.id,
                            null,
                            true,
                            'Chauffeur vérifié avec succès.',
                          )
                        }
                        className="h-9 rounded-full bg-[#145C35] px-4 text-xs font-semibold text-white hover:bg-[#0F4729] disabled:opacity-50"
                      >
                        Valider
                      </button>
                    )}
                    {d.status !== 'suspended' ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void handleDriverAction(
                            d.id,
                            'suspended',
                            null,
                            'Chauffeur suspendu.',
                          )
                        }
                        className="h-9 rounded-full border border-[#D4A09B] px-4 text-xs font-semibold text-[#9A2C22] hover:bg-[#FDF4F3] disabled:opacity-50"
                      >
                        Suspendre
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void handleDriverAction(
                            d.id,
                            'offline',
                            null,
                            'Chauffeur réactivé (hors ligne).',
                          )
                        }
                        className="h-9 rounded-full border border-[#DCE6E9] px-4 text-xs font-semibold text-[#043F46] hover:bg-[#F4F7F8] disabled:opacity-50"
                      >
                        Réactiver
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* === TYPES DE VÉHICULES & FLOTTE === */}
          {tab === 'fleet' && (
            <AdminVehicleConfigPanel
              isSuperAdmin={isSuperAdmin}
              categories={categories}
              vehicles={vehicles}
              onChanged={async (msg) => {
                await loadAll();
                setNotice({type: 'ok', text: msg});
              }}
              onError={(msg) => setNotice({type: 'err', text: msg})}
            />
          )}

          {/* === CARTE TEMPS RÉEL (SUPER_ADMIN & ADMIN) === */}
          {tab === 'map' && (
            <AdminLiveMapPanel
              isSuperAdmin={isSuperAdmin}
              initialSelectedId={mapFocusUserId}
              initialRoleFilter={mapInitialRole}
            />
          )}

          {/* === CHAMPS PERSONNALISÉS (SUPER_ADMIN) === */}
          {tab === 'fields' && isSuperAdmin && (
            <AdminCustomFieldsPanel
              fields={customFields}
              onChanged={async (msg) => {
                await loadAll();
                setNotice({type: 'ok', text: msg});
              }}
              onError={(msg) => setNotice({type: 'err', text: msg})}
            />
          )}

          {/* === COURSES === */}
          {tab === 'bookings' && (
            <div className="overflow-x-auto rounded-3xl border border-[#DCE6E9] bg-white">
              <table className="w-full min-w-[760px] text-left text-xs">
                <thead className="border-b border-[#EEF2F3] bg-[#F4F7F8] text-[#51666F]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Trajet</th>
                    <th className="px-4 py-3 font-semibold">Client / Chauffeur</th>
                    <th className="px-4 py-3 font-semibold">Statut</th>
                    <th className="px-4 py-3 font-semibold">Paiement</th>
                    <th className="px-4 py-3 text-right font-semibold">Montant</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F3]">
                  {bookings.map((b) => (
                    <tr key={b.id}>
                      <td className="px-4 py-3 max-w-[260px]">
                        <p className="truncate font-semibold text-[#0F2027]">
                          {b.pickup_address || 'Départ'} → {b.dropoff_address || 'Arrivée'}
                        </p>
                        <p className="text-[11px] text-[#667B83]">
                          {b.category_label} · {formatDateTimeFR(b.created_at)}
                        </p>
                        <CustomFieldsSummary
                          data={b.custom_data}
                          definitions={clientBookingDefs}
                          className="mt-1"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-[#0F2027]">{b.customer_name}</p>
                        <p className="text-[11px] text-[#667B83]">
                          {b.driver_name || 'Non attribué'}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${BOOKING_STATUS_META[b.status].badgeClass}`}
                        >
                          {BOOKING_STATUS_META[b.status].label}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${PAYMENT_STATUS_META[b.payment_status].badgeClass}`}
                        >
                          {PAYMENT_STATUS_META[b.payment_status].label}
                        </span>
                        <p className="mt-0.5 text-[11px] text-[#667B83]">
                          {PAYMENT_METHOD_LABELS[b.payment_method]}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-[#043F46]">
                        {formatMGA(b.final_price ?? b.estimated_price)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* === PAIEMENTS === */}
          {tab === 'payments' && payments && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div className="rounded-3xl border border-[#DCE6E9] bg-white p-4">
                  <p className="text-[11px] font-semibold text-[#667B83]">Encaissé brut</p>
                  <p className="mt-1 font-display text-xl font-bold text-[#0F2027]">
                    {formatMGA(payments.totals.gross_revenue)}
                  </p>
                </div>
                <div className="rounded-3xl border border-[#DCE6E9] bg-white p-4">
                  <p className="text-[11px] font-semibold text-[#667B83]">Commissions</p>
                  <p className="mt-1 font-display text-xl font-bold text-[#0E7C94]">
                    {formatMGA(payments.totals.commission_total)}
                  </p>
                </div>
                <div className="rounded-3xl border border-[#DCE6E9] bg-white p-4">
                  <p className="text-[11px] font-semibold text-[#667B83]">Net chauffeurs</p>
                  <p className="mt-1 font-display text-xl font-bold text-[#043F46]">
                    {formatMGA(payments.totals.net_drivers_total)}
                  </p>
                </div>
                <div className="rounded-3xl border border-[#DCE6E9] bg-white p-4">
                  <p className="text-[11px] font-semibold text-[#667B83]">Remboursements</p>
                  <p className="mt-1 font-display text-xl font-bold text-[#9A2C22]">
                    {formatMGA(payments.totals.refunds_total)}
                  </p>
                </div>
              </div>

              <form
                onSubmit={(e) => void handleCommissionSave(e)}
                className="flex flex-wrap items-center gap-3 rounded-3xl border border-[#DCE6E9] bg-white p-5"
              >
                <div className="flex-1 min-w-[200px]">
                  <p className="text-sm font-bold text-[#0F2027]">
                    Commission plateforme (0 % à 50 %)
                  </p>
                  <p className="text-xs text-[#667B83]">
                    Appliquée automatiquement aux futures captures de paiement.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    max={50}
                    step={0.5}
                    value={commissionInput}
                    onChange={(e) => setCommissionInput(e.target.value)}
                    className="h-11 w-24 rounded-xl border border-[#CBD6DA] px-3 text-sm font-semibold tabular-nums"
                  />
                  <span className="text-sm font-bold text-[#51666F]">%</span>
                  <button
                    type="submit"
                    disabled={busy}
                    className="h-11 rounded-full bg-[#043F46] px-5 text-xs font-semibold text-white hover:bg-[#06555F] disabled:opacity-50"
                  >
                    Mettre à jour
                  </button>
                </div>
              </form>

              <div className="overflow-x-auto rounded-3xl border border-[#DCE6E9] bg-white">
                <table className="w-full min-w-[700px] text-left text-xs">
                  <thead className="border-b border-[#EEF2F3] bg-[#F4F7F8] text-[#51666F]">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Référence</th>
                      <th className="px-4 py-3 font-semibold">Client</th>
                      <th className="px-4 py-3 font-semibold">Moyen</th>
                      <th className="px-4 py-3 font-semibold">Statut</th>
                      <th className="px-4 py-3 font-semibold">Montant</th>
                      <th className="px-4 py-3 text-right font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F3]">
                    {payments.intents.map((intent) => (
                      <tr key={intent.id}>
                        <td className="px-4 py-3 font-mono text-[11px] text-[#0F2027]">
                          {intent.provider_reference}
                        </td>
                        <td className="px-4 py-3 text-[#0F2027]">
                          {intent.customer_name || '—'}
                        </td>
                        <td className="px-4 py-3 text-[#51666F]">
                          {PAYMENT_METHOD_LABELS[intent.provider]}
                        </td>
                        <td className="px-4 py-3 font-semibold text-[#0F2027]">
                          {intent.status}
                        </td>
                        <td className="px-4 py-3 font-bold text-[#043F46]">
                          {formatMGA(intent.amount)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {intent.status === 'captured' && intent.booking_id && (
                            <button
                              type="button"
                              onClick={() => {
                                setRefundTarget({
                                  bookingId: intent.booking_id!,
                                  maxAmount: intent.amount,
                                  label: intent.provider_reference,
                                });
                                setRefundAmount(String(intent.amount));
                              }}
                              className="rounded-full border border-[#D4A09B] px-3 py-1.5 text-[11px] font-semibold text-[#9A2C22] hover:bg-[#FDF4F3]"
                            >
                              Rembourser
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* Modal promotion chauffeur par admin */}
      {promoteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2027]/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => void handlePromoteSubmit(e)}
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#0F2027]">
                Nommer chauffeur
              </h3>
              <button
                type="button"
                onClick={() => setPromoteTarget(null)}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#51666F] hover:bg-[#F4F7F8]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-[#667B83]">
              Compte : <strong>{promoteTarget.email}</strong>
            </p>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#51666F]">
                Numéro de permis *
              </label>
              <input
                type="text"
                required
                value={promoteLicense}
                onChange={(e) => setPromoteLicense(e.target.value)}
                placeholder="Ex. MG-2026-001234"
                className="h-11 w-full rounded-xl border border-[#CBD6DA] px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#51666F]">
                Type de véhicule
              </label>
              <select
                value={promoteCategoryId}
                onChange={(e) => setPromoteCategoryId(e.target.value)}
                className="h-11 w-full rounded-xl border border-[#CBD6DA] bg-white px-3 text-sm"
              >
                {categories
                  .filter((c) => c.is_active)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#51666F]">
                Plaque du véhicule (optionnel)
              </label>
              <input
                type="text"
                value={promotePlate}
                onChange={(e) => setPromotePlate(e.target.value)}
                placeholder="Ex. 1234-TBA"
                className="h-11 w-full rounded-xl border border-[#CBD6DA] px-3 text-sm uppercase"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPromoteTarget(null)}
                className="h-11 flex-1 rounded-full border border-[#DCE6E9] text-xs font-semibold text-[#51666F]"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-11 flex-1 rounded-full bg-[#043F46] text-xs font-semibold text-white hover:bg-[#06555F] disabled:opacity-50"
              >
                Confirmer
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal remboursement */}
      {refundTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2027]/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => void handleRefundSubmit(e)}
            className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#0F2027]">
                Enregistrer un remboursement
              </h3>
              <button
                type="button"
                onClick={() => setRefundTarget(null)}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#51666F] hover:bg-[#F4F7F8]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-[#667B83]">
              Référence : <span className="font-mono">{refundTarget.label}</span>
              <br />
              Maximum remboursable : <strong>{formatMGA(refundTarget.maxAmount)}</strong>
            </p>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#51666F]">
                Montant en Ariary (Ar)
              </label>
              <input
                type="number"
                min={1}
                max={refundTarget.maxAmount}
                value={refundAmount}
                onChange={(e) => setRefundAmount(e.target.value)}
                required
                className="h-12 w-full rounded-2xl border border-[#CBD6DA] px-4 text-base tabular-nums"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setRefundTarget(null)}
                className="h-11 flex-1 rounded-full border border-[#DCE6E9] text-xs font-semibold text-[#51666F]"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-11 flex-1 rounded-full bg-[#9A2C22] text-xs font-semibold text-white hover:bg-[#7E231B] disabled:opacity-50"
              >
                Confirmer
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
