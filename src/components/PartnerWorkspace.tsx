import {useState} from 'react';
import {Plus, ArrowRight} from 'lucide-react';
import type {
  AppUser,
  City,
  PlatformConfig,
  PromoCode,
  RideBooking,
  VehicleType,
} from '../types/ride';
import type {TranslationDict} from '../i18n/translations';
import {computeLocalEstimate} from '../services/dataStore';
import {formatAriary, RIDE_STATUS_LABELS} from '../services/format';

interface PartnerWorkspaceProps {
  t: TranslationDict;
  user: AppUser;
  city: City;
  config: PlatformConfig;
  rides: RideBooking[];
  promoCodes: PromoCode[];
  onBookGuestRide: (ride: RideBooking) => void;
  onAddPromoCode: (code: string, discountPct: number) => void;
}

export function PartnerWorkspace({
  t,
  user,
  city,
  config,
  rides,
  promoCodes,
  onBookGuestRide,
  onAddPromoCode,
}: PartnerWorkspaceProps) {
  const [guestName, setGuestName] = useState('');
  const [pickupId, setPickupId] = useState(city.places[7]?.id ?? city.places[0].id);
  const [dropoffId, setDropoffId] = useState(city.places[6]?.id ?? city.places[1].id);
  const [vehicleType, setVehicleType] = useState<VehicleType>('confort');
  const [note, setNote] = useState('');
  const [newPromo, setNewPromo] = useState('');
  const [newDiscount, setNewDiscount] = useState(10);

  const partnerRides = rides.filter(
    (r) => r.bookedByRole === 'partner' || r.partnerName === (user.companyName || user.fullName),
  );
  const partnerCommissionTotal = partnerRides
    .filter((r) => r.status !== 'cancelled')
    .reduce(
      (sum, r) => sum + Math.round(r.fareAr * (user.commissionPct / 100)),
      0,
    );

  const pickup = city.places.find((p) => p.id === pickupId) ?? city.places[0];
  const dropoff = city.places.find((p) => p.id === dropoffId) ?? city.places[1];
  const estimate =
    pickup.id !== dropoff.id
      ? computeLocalEstimate(city.id, pickup, dropoff, config, city.avgSpeedKmh)
      : null;
  const selectedOpt = estimate?.options.find((o) => o.type === vehicleType);

  const handleDispatch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOpt || !guestName.trim()) return;
    const now = new Date().toISOString();
    const ride: RideBooking = {
      id: `ride-${Date.now()}`,
      reference: `NR-${Math.floor(1000 + Math.random() * 9000)}`,
      cityId: city.id,
      pickup,
      dropoff,
      vehicleType,
      vehicleLabel: selectedOpt.label,
      paymentMethod: user.defaultPayment,
      fareAr: selectedOpt.totalFareAr,
      commissionAr: Math.round(selectedOpt.totalFareAr * (user.commissionPct / 100)),
      distanceKm: selectedOpt.distanceKm,
      durationMinutes: selectedOpt.durationMinutes,
      etaMinutes: selectedOpt.etaMinutes,
      status: 'searching',
      driver: {
        name: 'Attribution en cours',
        rating: 4.9,
        trips: 500,
        vehicleModel: selectedOpt.label,
        plateNumber: 'En attente',
        phoneMask: '+261 34 •• •• •••',
      },
      passengerName: guestName.trim(),
      bookedByRole: 'partner',
      partnerName: user.companyName || user.fullName,
      note: note.trim() || undefined,
      createdAt: now,
      updatedAt: now,
    };
    onBookGuestRide(ride);
    setGuestName('');
    setNote('');
  };

  return (
    <section className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#0F2027]">
          {t.roles.partner} · {user.companyName || user.fullName}
        </h1>
        <p className="mt-0.5 text-sm text-[#51666F]">
          Commandez pour vos clients · Commission partenaire {user.commissionPct}%
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <div className="rounded-2xl border border-[#DCE6E9] bg-white p-4">
          <p className="text-xs text-[#51666F]">Courses clients commandées</p>
          <p className="mt-1 font-display text-2xl font-bold tabular-nums">
            {partnerRides.length}
          </p>
        </div>
        <div className="rounded-2xl border border-[#DCE6E9] bg-white p-4">
          <p className="text-xs text-[#51666F]">Commissions cumulées</p>
          <p className="mt-1 font-display text-2xl font-bold tabular-nums">
            {formatAriary(partnerCommissionTotal)}
          </p>
        </div>
        <div className="col-span-2 rounded-2xl border border-[#DCE6E9] bg-white p-4 lg:col-span-1">
          <p className="text-xs text-[#51666F]">Codes promos actifs</p>
          <p className="mt-1 font-display text-2xl font-bold tabular-nums">
            {promoCodes.filter((p) => p.active).length}
          </p>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Commande rapide client */}
        <form
          onSubmit={handleDispatch}
          className="space-y-3.5 rounded-3xl border border-[#DCE6E9] bg-white p-5 lg:col-span-5"
        >
          <h2 className="font-display text-base font-semibold text-[#0F2027]">
            Commande rapide pour un client
          </h2>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#51666F]">
              Nom du client / Chambre
            </label>
            <input
              type="text"
              required
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              placeholder="Ex. Ch. 108 · Mme Claire"
              className="min-h-[46px] w-full rounded-xl border border-[#DCE6E9] bg-[#F4F7F8] px-3.5 text-sm focus:border-[#0E7C94] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#51666F]">
                Départ
              </label>
              <select
                value={pickupId}
                onChange={(e) => setPickupId(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-[#DCE6E9] bg-[#F4F7F8] px-3 text-xs font-medium focus:border-[#0E7C94] focus:bg-white focus:outline-none"
              >
                {city.places.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#51666F]">
                Destination
              </label>
              <select
                value={dropoffId}
                onChange={(e) => setDropoffId(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-[#DCE6E9] bg-[#F4F7F8] px-3 text-xs font-medium focus:border-[#0E7C94] focus:bg-white focus:outline-none"
              >
                {city.places.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#51666F]">
                Véhicule
              </label>
              <select
                value={vehicleType}
                onChange={(e) => setVehicleType(e.target.value as VehicleType)}
                className="min-h-[44px] w-full rounded-xl border border-[#DCE6E9] bg-[#F4F7F8] px-3 text-xs font-medium focus:border-[#0E7C94] focus:bg-white focus:outline-none"
              >
                <option value="tuktuk">Bajaj / Tuk-Tuk</option>
                <option value="confort">Taxi Confort</option>
                <option value="suv">4x4 / Van</option>
                <option value="moto">Moto Express</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#51666F]">
                Vol / bagages
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ex. 2 valises"
                className="min-h-[44px] w-full rounded-xl border border-[#DCE6E9] bg-[#F4F7F8] px-3 text-xs focus:border-[#0E7C94] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={!selectedOpt}
            className="flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#0E7C94] px-4 text-sm font-semibold text-white hover:bg-[#0A5D6F] disabled:opacity-50"
          >
            {selectedOpt
              ? `Envoyer un chauffeur · ${formatAriary(selectedOpt.totalFareAr)}`
              : 'Choisir deux lieux distincts'}
          </button>
        </form>

        {/* Suivi & codes promo */}
        <div className="space-y-5 lg:col-span-7">
          <div className="rounded-3xl border border-[#DCE6E9] bg-white p-5">
            <h2 className="font-display text-base font-semibold text-[#0F2027]">
              Suivi des courses clients
            </h2>
            {partnerRides.length === 0 ? (
              <p className="mt-3 text-sm text-[#51666F]">
                Aucune commande client enregistrée.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-[#ECF1F3]">
                {partnerRides.map((ride) => (
                  <li
                    key={ride.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[#0F2027]">
                        {ride.passengerName || 'Client'} ·{' '}
                        <span className="font-normal text-[#51666F] tabular-nums">
                          {ride.reference}
                        </span>
                      </p>
                      <p className="flex items-center gap-1.5 text-xs text-[#51666F]">
                        <span className="truncate">{ride.pickup.name}</span>
                        <ArrowRight className="h-3 w-3 shrink-0" />
                        <span className="truncate">{ride.dropoff.name}</span>
                      </p>
                    </div>
                    <div className="text-right tabular-nums">
                      <p className="font-semibold text-[#0F2027]">
                        {formatAriary(ride.fareAr)}
                      </p>
                      <p className="text-xs text-[#0E7C94]">
                        {RIDE_STATUS_LABELS[ride.status].title}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-3xl border border-[#DCE6E9] bg-white p-5">
            <h2 className="font-display text-base font-semibold text-[#0F2027]">
              Codes promos partenaires
            </h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newPromo.trim()) return;
                onAddPromoCode(newPromo.trim().toUpperCase(), newDiscount);
                setNewPromo('');
              }}
              className="mt-3 flex flex-wrap gap-2"
            >
              <input
                type="text"
                value={newPromo}
                onChange={(e) => setNewPromo(e.target.value)}
                placeholder="Ex. HOTEL20"
                maxLength={16}
                className="min-h-[42px] flex-1 rounded-xl border border-[#DCE6E9] bg-[#F4F7F8] px-3 text-xs uppercase focus:border-[#0E7C94] focus:bg-white focus:outline-none"
              />
              <input
                type="number"
                min={5}
                max={40}
                value={newDiscount}
                onChange={(e) => setNewDiscount(Number(e.target.value))}
                className="min-h-[42px] w-20 rounded-xl border border-[#DCE6E9] bg-[#F4F7F8] px-3 text-xs tabular-nums focus:border-[#0E7C94] focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex min-h-[42px] items-center gap-1 rounded-xl bg-[#0F2027] px-4 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Créer</span>
              </button>
            </form>
            <ul className="mt-3 divide-y divide-[#ECF1F3]">
              {promoCodes.map((p) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between py-2.5 text-sm"
                >
                  <span className="font-mono font-semibold text-[#0F2027]">
                    {p.code}
                  </span>
                  <span className="text-xs text-[#51666F] tabular-nums">
                    -{p.discountPct}% · {p.uses} utilisations
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
