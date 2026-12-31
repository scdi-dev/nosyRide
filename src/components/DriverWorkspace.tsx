import {useEffect, useRef, useState} from 'react';
import {
  LocateFixed,
  Power,
  Check,
  X,
  ArrowRight,
  Navigation,
  Flag,
} from 'lucide-react';
import type {AppUser, City, MapMode, Place, RideBooking} from '../types/ride';
import type {TranslationDict} from '../i18n/translations';
import {formatAriary, PAYMENT_LABELS} from '../services/format';
import {CityMap} from './CityMap';

interface DriverWorkspaceProps {
  t: TranslationDict;
  user: AppUser;
  city: City;
  rides: RideBooking[];
  mapMode: MapMode;
  onMapModeChange: (mode: MapMode) => void;
  onUpdateRideStatus: (rideId: string, status: RideBooking['status']) => void;
}

export function DriverWorkspace({
  t,
  user,
  city,
  rides,
  mapMode,
  onMapModeChange,
  onUpdateRideStatus,
}: DriverWorkspaceProps) {
  const [online, setOnline] = useState(true);
  const [gpsActive, setGpsActive] = useState(false);
  const [gpsLabel, setGpsLabel] = useState<string | null>(null);
  const [declinedIds, setDeclinedIds] = useState<string[]>([]);
  const watchIdRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  const toggleLiveGps = () => {
    if (gpsActive) {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
      watchIdRef.current = null;
      setGpsActive(false);
      setGpsLabel(null);
      return;
    }

    if (!navigator.geolocation) {
      setGpsLabel('GPS navigateur non disponible — position Nosy Be affichée.');
      return;
    }

    setGpsActive(true);
    setGpsLabel('Acquisition GPS…');
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        setGpsLabel(
          `GPS ${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`,
        );
      },
      () => {
        setGpsLabel('Permission GPS refusée — mode manuel Nosy Be actif.');
        setGpsActive(false);
      },
      {enableHighAccuracy: true, maximumAge: 10_000, timeout: 10_000},
    );
  };

  const incomingRides = online
    ? rides.filter((r) => r.status === 'searching' && !declinedIds.includes(r.id))
    : [];

  const currentRide = rides.find(
    (r) =>
      r.status === 'assigned' ||
      r.status === 'arriving' ||
      r.status === 'in_progress',
  );

  const completedRides = rides.filter((r) => r.status === 'completed');
  const grossToday = completedRides.reduce((sum, r) => sum + r.fareAr, 0);
  const commissionTotal = completedRides.reduce(
    (sum, r) => sum + (r.commissionAr || Math.round(r.fareAr * (user.commissionPct / 100))),
    0,
  );
  const netToday = Math.max(0, grossToday - commissionTotal);

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0F2027]">
            {t.roles.driver} · {user.fullName}
          </h1>
          <p className="mt-0.5 text-sm text-[#51666F]">
            Commission appliquée : {user.commissionPct}% · {city.name}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleLiveGps}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold whitespace-nowrap transition-colors ${
              gpsActive
                ? 'border-[#0E7C94] bg-[#EEF7F9] text-[#0E7C94]'
                : 'border-[#DCE6E9] bg-white text-[#243940]'
            }`}
          >
            <LocateFixed className="h-4 w-4" />
            <span>{t.driver.gpsLive}</span>
          </button>
          <button
            type="button"
            onClick={() => setOnline((v) => !v)}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 text-xs font-semibold text-white whitespace-nowrap transition-colors ${
              online ? 'bg-[#4E7A55] hover:bg-[#3F6545]' : 'bg-[#667B83] hover:bg-[#51666F]'
            }`}
          >
            <Power className="h-4 w-4" />
            <span>{online ? t.driver.online : t.driver.offline}</span>
          </button>
        </div>
      </div>

      {/* Revenus du jour */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#DCE6E9] bg-white p-4">
          <p className="text-xs text-[#51666F]">{t.driver.earningsToday}</p>
          <p className="mt-1 font-display text-2xl font-bold text-[#0F2027] tabular-nums">
            {formatAriary(netToday)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#DCE6E9] bg-white p-4">
          <p className="text-xs text-[#51666F]">Total courses brut</p>
          <p className="mt-1 font-display text-2xl font-bold text-[#0F2027] tabular-nums">
            {formatAriary(grossToday)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#DCE6E9] bg-white p-4">
          <p className="text-xs text-[#51666F]">Commission</p>
          <p className="mt-1 font-display text-2xl font-bold text-[#51666F] tabular-nums">
            {formatAriary(commissionTotal)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#DCE6E9] bg-white p-4">
          <p className="text-xs text-[#51666F]">Courses terminées</p>
          <p className="mt-1 font-display text-2xl font-bold text-[#0F2027] tabular-nums">
            {completedRides.length}
          </p>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          {/* Course en cours */}
          {currentRide && (
            <div className="rounded-3xl border border-[#0E7C94] bg-white p-5">
              <p className="text-xs font-semibold text-[#0E7C94] tabular-nums">
                Course active · {currentRide.reference}
              </p>
              <div className="mt-2 flex items-center gap-2 text-base font-semibold text-[#0F2027]">
                <span className="truncate">{currentRide.pickup.name}</span>
                <ArrowRight className="h-4 w-4 shrink-0 text-[#768C94]" />
                <span className="truncate">{currentRide.dropoff.name}</span>
              </div>
              <p className="mt-1 text-xs text-[#51666F] tabular-nums">
                {currentRide.passengerName ?? 'Passager'} · {formatAriary(currentRide.fareAr)} ·{' '}
                {PAYMENT_LABELS[currentRide.paymentMethod]}
              </p>
              {currentRide.note && (
                <p className="mt-2 rounded-xl bg-[#F4F7F8] px-3 py-2 text-xs text-[#354A52]">
                  {currentRide.note}
                </p>
              )}
              <div className="mt-4 flex flex-wrap gap-2">
                {currentRide.status === 'assigned' && (
                  <button
                    type="button"
                    onClick={() => onUpdateRideStatus(currentRide.id, 'arriving')}
                    className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#C89222] px-4 text-sm font-semibold text-white"
                  >
                    <Navigation className="h-4 w-4" />
                    <span>{t.driver.arrived}</span>
                  </button>
                )}
                {currentRide.status === 'arriving' && (
                  <button
                    type="button"
                    onClick={() => onUpdateRideStatus(currentRide.id, 'in_progress')}
                    className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#0E7C94] px-4 text-sm font-semibold text-white"
                  >
                    <Navigation className="h-4 w-4" />
                    <span>{t.driver.startRide}</span>
                  </button>
                )}
                {currentRide.status === 'in_progress' && (
                  <button
                    type="button"
                    onClick={() => onUpdateRideStatus(currentRide.id, 'completed')}
                    className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#4E7A55] px-4 text-sm font-semibold text-white"
                  >
                    <Flag className="h-4 w-4" />
                    <span>{t.driver.finishRide}</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Demandes entrantes */}
          <div className="rounded-3xl border border-[#DCE6E9] bg-white p-5">
            <h2 className="font-display text-base font-semibold text-[#0F2027]">
              Demandes en attente ({incomingRides.length})
            </h2>
            {!online ? (
              <p className="mt-3 text-sm text-[#51666F]">
                Passez En ligne pour recevoir les nouvelles courses.
              </p>
            ) : incomingRides.length === 0 ? (
              <p className="mt-3 text-sm text-[#51666F]">
                Aucune nouvelle demande pour le moment.
              </p>
            ) : (
              <ul className="mt-3 space-y-3">
                {incomingRides.map((ride) => (
                  <li
                    key={ride.id}
                    className="rounded-2xl border border-[#E5ECEE] bg-[#F8FAFB] p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[#51666F] tabular-nums">
                          {ride.reference} · {ride.vehicleLabel} · {ride.distanceKm.toFixed(1)} km
                        </p>
                        <p className="mt-1 text-sm font-semibold text-[#0F2027]">
                          {ride.pickup.name} → {ride.dropoff.name}
                        </p>
                        <p className="mt-0.5 text-xs text-[#51666F]">
                          {ride.passengerName ?? 'Passager'}
                          {ride.partnerName ? ` · via ${ride.partnerName}` : ''}
                        </p>
                      </div>
                      <span className="shrink-0 font-display text-base font-bold text-[#0F2027] tabular-nums">
                        {formatAriary(ride.fareAr)}
                      </span>
                    </div>
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        onClick={() => onUpdateRideStatus(ride.id, 'assigned')}
                        className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0E7C94] px-3 text-xs font-semibold text-white"
                      >
                        <Check className="h-4 w-4" />
                        <span>{t.driver.accept}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeclinedIds((prev) => [...prev, ride.id])}
                        className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#DCE6E9] bg-white px-4 text-xs font-semibold text-[#51666F]"
                      >
                        <X className="h-4 w-4" />
                        <span>{t.driver.decline}</span>
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="lg:col-span-7">
          <CityMap
            city={city}
            pickup={currentRide?.pickup ?? incomingRides[0]?.pickup ?? null}
            dropoff={currentRide?.dropoff ?? incomingRides[0]?.dropoff ?? null}
            activeRide={currentRide ?? null}
            liveGpsLabel={gpsLabel}
            selectionTarget="pickup"
            mapMode={mapMode}
            onMapModeChange={onMapModeChange}
            modeLabels={t.map}
            onSelectPlace={(_p: Place) => {}}
            onLocateMe={toggleLiveGps}
            locating={gpsActive}
          />
        </div>
      </div>
    </section>
  );
}
