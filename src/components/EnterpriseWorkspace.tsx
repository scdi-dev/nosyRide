import {useState} from 'react';
import {Plus, Copy, Check} from 'lucide-react';
import type {
  AppUser,
  City,
  FleetVehicle,
  InviteCode,
  MapMode,
  Place,
  RideBooking,
} from '../types/ride';
import type {TranslationDict} from '../i18n/translations';
import {formatAriary} from '../services/format';
import {CityMap} from './CityMap';

interface EnterpriseWorkspaceProps {
  t: TranslationDict;
  user: AppUser;
  city: City;
  vehicles: FleetVehicle[];
  inviteCodes: InviteCode[];
  rides: RideBooking[];
  mapMode: MapMode;
  onMapModeChange: (mode: MapMode) => void;
  onAddVehicle: (vehicle: Omit<FleetVehicle, 'id' | 'mapX' | 'mapY'>) => void;
  onToggleVehicleStatus: (id: string) => void;
  onCreateInviteCode: () => void;
}

export function EnterpriseWorkspace({
  t,
  user,
  city,
  vehicles,
  inviteCodes,
  rides,
  mapMode,
  onMapModeChange,
  onAddVehicle,
  onToggleVehicleStatus,
  onCreateInviteCode,
}: EnterpriseWorkspaceProps) {
  const [label, setLabel] = useState('');
  const [category, setCategory] = useState<FleetVehicle['category']>('bajaj');
  const [plateNumber, setPlateNumber] = useState('');
  const [driverName, setDriverName] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const onlineCount = vehicles.filter((v) => v.status === 'online').length;
  const busyCount = vehicles.filter((v) => v.status === 'busy').length;
  const totalRevenue = rides
    .filter((r) => r.status === 'completed')
    .reduce((sum, r) => sum + r.fareAr, 0);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim() || !plateNumber.trim()) return;
    onAddVehicle({
      companyId: user.id,
      label: label.trim(),
      category,
      plateNumber: plateNumber.trim().toUpperCase(),
      driverName: driverName.trim() || 'À affecter',
      status: 'online',
    });
    setLabel('');
    setPlateNumber('');
    setDriverName('');
  };

  const handleCopy = async (inv: InviteCode) => {
    try {
      await navigator.clipboard?.writeText(inv.code);
      setCopiedId(inv.id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // noop
    }
  };

  return (
    <section className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#0F2027]">
          {t.roles.enterprise} · {user.companyName || user.fullName}
        </h1>
        <p className="mt-0.5 text-sm text-[#51666F]">
          Gestion de flotte, codes d’invitation chauffeurs &amp; suivi en direct
        </p>
      </div>

      {/* Statistiques flotte */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#DCE6E9] bg-white p-4">
          <p className="text-xs text-[#51666F]">Véhicules enregistrés</p>
          <p className="mt-1 font-display text-2xl font-bold tabular-nums">
            {vehicles.length}
          </p>
        </div>
        <div className="rounded-2xl border border-[#DCE6E9] bg-white p-4">
          <p className="text-xs text-[#51666F]">En ligne / En course</p>
          <p className="mt-1 font-display text-2xl font-bold tabular-nums">
            {onlineCount} / {busyCount}
          </p>
        </div>
        <div className="rounded-2xl border border-[#DCE6E9] bg-white p-4">
          <p className="text-xs text-[#51666F]">Chiffre d’affaires</p>
          <p className="mt-1 font-display text-2xl font-bold tabular-nums">
            {formatAriary(totalRevenue)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#DCE6E9] bg-white p-4">
          <p className="text-xs text-[#51666F]">Invitations actives</p>
          <p className="mt-1 font-display text-2xl font-bold tabular-nums">
            {inviteCodes.filter((i) => !i.used).length}
          </p>
        </div>
      </div>

      {/* Carte flotte temps réel */}
      <div className="h-[360px] lg:h-[420px]">
        <CityMap
          city={city}
          pickup={null}
          dropoff={null}
          activeRide={null}
          fleetVehicles={vehicles}
          liveGpsLabel={`${onlineCount + busyCount} véhicules actifs sur la carte`}
          selectionTarget="pickup"
          mapMode={mapMode}
          onMapModeChange={onMapModeChange}
          modeLabels={t.map}
          onSelectPlace={(_p: Place) => {}}
          onLocateMe={() => {}}
          locating={false}
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Liste des véhicules + ajout */}
        <div className="space-y-4 rounded-3xl border border-[#DCE6E9] bg-white p-5 lg:col-span-8">
          <h2 className="font-display text-base font-semibold text-[#0F2027]">
            Véhicules &amp; chauffeurs
          </h2>

          <form onSubmit={handleAdd} className="grid gap-2.5 sm:grid-cols-4">
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Nom (ex. Bajaj #06)"
              className="min-h-[44px] rounded-xl border border-[#DCE6E9] bg-[#F4F7F8] px-3 text-xs focus:border-[#0E7C94] focus:bg-white focus:outline-none"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as FleetVehicle['category'])}
              className="min-h-[44px] rounded-xl border border-[#DCE6E9] bg-[#F4F7F8] px-3 text-xs focus:border-[#0E7C94] focus:bg-white focus:outline-none"
            >
              <option value="bajaj">Bajaj / Tuk-Tuk</option>
              <option value="taxi">Taxi</option>
              <option value="moto">Moto</option>
              <option value="suv">4x4 / Van</option>
            </select>
            <input
              type="text"
              value={plateNumber}
              onChange={(e) => setPlateNumber(e.target.value)}
              placeholder="Plaque (ex. 4410 TBA)"
              className="min-h-[44px] rounded-xl border border-[#DCE6E9] bg-[#F4F7F8] px-3 text-xs focus:border-[#0E7C94] focus:bg-white focus:outline-none"
            />
            <div className="flex gap-2">
              <input
                type="text"
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
                placeholder="Chauffeur"
                className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-[#DCE6E9] bg-[#F4F7F8] px-3 text-xs focus:border-[#0E7C94] focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Ajouter un véhicule"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0E7C94] text-white hover:bg-[#0A5D6F]"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </form>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead>
                <tr className="border-b border-[#ECF1F3] text-xs text-[#51666F]">
                  <th className="py-2.5 font-medium">Véhicule</th>
                  <th className="py-2.5 font-medium">Catégorie</th>
                  <th className="py-2.5 font-medium">Plaque</th>
                  <th className="py-2.5 font-medium">Chauffeur</th>
                  <th className="py-2.5 text-right font-medium">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECF1F3]">
                {vehicles.map((veh) => (
                  <tr key={veh.id} className="hover:bg-[#F8FAFB]">
                    <td className="py-3 font-semibold text-[#0F2027]">{veh.label}</td>
                    <td className="py-3 text-xs text-[#51666F] capitalize">
                      {veh.category}
                    </td>
                    <td className="py-3 text-xs font-mono text-[#354A52] tabular-nums">
                      {veh.plateNumber}
                    </td>
                    <td className="py-3 text-xs text-[#354A52]">{veh.driverName}</td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onToggleVehicleStatus(veh.id)}
                        className="min-h-[34px] rounded-lg border border-[#DCE6E9] px-2.5 text-xs font-medium text-[#0F2027] hover:bg-[#EEF7F9]"
                      >
                        {veh.status === 'online'
                          ? 'En ligne'
                          : veh.status === 'busy'
                            ? 'En course'
                            : 'Maintenance'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Codes d'invitation chauffeurs */}
        <div className="space-y-4 rounded-3xl border border-[#DCE6E9] bg-white p-5 lg:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-[#0F2027]">
              Codes d’invitation
            </h2>
            <button
              type="button"
              onClick={onCreateInviteCode}
              className="min-h-[38px] rounded-xl bg-[#0F2027] px-3 text-xs font-semibold text-white hover:bg-[#1C323B]"
            >
              Générer
            </button>
          </div>
          <ul className="divide-y divide-[#ECF1F3]">
            {inviteCodes.map((inv) => (
              <li key={inv.id} className="flex items-center justify-between gap-2 py-3">
                <div>
                  <p className="font-mono text-sm font-semibold text-[#0F2027] tabular-nums">
                    {inv.code}
                  </p>
                  <p className="text-xs text-[#51666F]">
                    {inv.used ? 'Utilisé' : 'Disponible'} · Chauffeur
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(inv)}
                  aria-label="Copier le code"
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#DCE6E9] text-[#0E7C94] hover:bg-[#EEF7F9]"
                >
                  {copiedId === inv.id ? (
                    <Check className="h-4 w-4" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
