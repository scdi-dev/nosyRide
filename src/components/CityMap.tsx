import {LocateFixed, Minus, Plus, Navigation} from 'lucide-react';
import {useState} from 'react';
import type {City, FleetVehicle, MapMode, Place, RideBooking} from '../types/ride';

interface CityMapProps {
  city: City;
  pickup: Place | null;
  dropoff: Place | null;
  activeRide: RideBooking | null;
  fleetVehicles?: FleetVehicle[];
  liveGpsLabel?: string | null;
  distanceKm?: number;
  durationMinutes?: number;
  selectionTarget: 'pickup' | 'dropoff';
  mapMode: MapMode;
  onMapModeChange: (mode: MapMode) => void;
  modeLabels: {plan: string; satellite: string; eco: string; locateMe: string};
  onSelectPlace: (place: Place) => void;
  onLocateMe: () => void;
  locating: boolean;
}

function buildRoutePath(a: Place, b: Place): string {
  const mx = (a.mapX + b.mapX) / 2;
  const my = (a.mapY + b.mapY) / 2;
  const dx = b.mapX - a.mapX;
  const dy = b.mapY - a.mapY;
  const cx = mx - dy * 0.14;
  const cy = my + dx * 0.14;
  return `M ${a.mapX} ${a.mapY} Q ${cx} ${cy} ${b.mapX} ${b.mapY}`;
}

export function CityMap({
  city,
  pickup,
  dropoff,
  activeRide,
  fleetVehicles,
  liveGpsLabel,
  distanceKm,
  durationMinutes,
  selectionTarget,
  mapMode,
  onMapModeChange,
  modeLabels,
  onSelectPlace,
  onLocateMe,
  locating,
}: CityMapProps) {
  const [zoom, setZoom] = useState(1);

  const routePath =
    pickup && dropoff && pickup.id !== dropoff.id
      ? buildRoutePath(pickup, dropoff)
      : null;

  const isCoastal = city.id === 'nosy-be' || city.id === 'toamasina';
  const isSat = mapMode === 'satellite';
  const isEco = mapMode === 'eco';

  const waterFill = isSat ? '#0B4C61' : isEco ? '#ECEFED' : 'url(#oceanGrad)';
  const landFill = isSat ? '#275942' : isEco ? '#FFFFFF' : 'url(#landGrad)';
  const coastStroke = isSat ? '#4BA8B8' : isEco ? '#94A39D' : '#BBD3D8';
  const roadColor = isSat ? '#D4DCCE' : isEco ? '#586A66' : '#FFFFFF';
  const roadBorder = isSat ? '#1A3E2E' : isEco ? '#DDE3E0' : '#CED9D6';
  const labelColor = isSat ? '#FFFFFF' : '#0F2027';
  const labelSubColor = isSat ? '#E6F2F4' : '#354A52';
  const labelHalo = isSat ? '#0E2E38' : '#FFFFFF';

  const activeDriverPos =
    activeRide && pickup && dropoff
      ? (() => {
          const t =
            activeRide.status === 'searching'
              ? 0.08
              : activeRide.status === 'assigned'
                ? 0.18
                : activeRide.status === 'arriving'
                  ? 0.02
                  : activeRide.status === 'in_progress'
                    ? 0.56
                    : 1;
          return {
            x: pickup.mapX + (dropoff.mapX - pickup.mapX) * t,
            y: pickup.mapY + (dropoff.mapY - pickup.mapY) * t,
          };
        })()
      : null;

  return (
    <div
      className={`relative h-full min-h-[290px] w-full overflow-hidden rounded-3xl border lg:min-h-[560px] ${
        isSat
          ? 'border-[#16596E] bg-[#0B4C61]'
          : isEco
            ? 'border-[#D5DDD9] bg-[#ECEFED]'
            : 'border-[#DCE6E9] bg-[#D9EEF2]'
      }`}
    >
      <svg
        viewBox="0 0 1000 640"
        className="h-full w-full select-none transition-transform duration-300 ease-out"
        style={{transform: `scale(${zoom})`, transformOrigin: 'center center'}}
        role="img"
        aria-label={`Carte ${mapMode} de ${city.name}`}
      >
        <defs>
          <linearGradient id="oceanGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#CBE8EE" />
            <stop offset="100%" stopColor="#DCEEF2" />
          </linearGradient>
          <linearGradient id="landGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F5F7F2" />
            <stop offset="100%" stopColor="#EAF0E9" />
          </linearGradient>
          <linearGradient id="routeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#C89222" />
            <stop offset="50%" stopColor="#6C9B74" />
            <stop offset="100%" stopColor="#16A0BC" />
          </linearGradient>
          <radialGradient id="satHill" cx="50%" cy="45%" r="55%">
            <stop offset="0%" stopColor="#3B7753" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#1E4735" stopOpacity="0" />
          </radialGradient>
        </defs>

        <rect width="1000" height="640" fill={isCoastal ? waterFill : isSat ? '#214A38' : isEco ? '#ECEFED' : '#EDF1EE'} />

        {city.id === 'nosy-be' && (
          <>
            {isSat && (
              <ellipse cx="480" cy="315" rx="370" ry="260" fill="#136F86" opacity="0.55" />
            )}
            <path
              d="M 275 88 C 365 55, 515 72, 608 135 C 708 202, 810 238, 792 315 C 770 402, 675 492, 575 545 C 480 582, 358 552, 298 485 C 242 424, 222 332, 240 245 C 254 174, 228 112, 275 88 Z"
              fill={landFill}
              stroke={coastStroke}
              strokeWidth={isSat ? '5' : '4'}
            />
            {isSat && (
              <ellipse cx="485" cy="275" rx="185" ry="135" fill="url(#satHill)" />
            )}
            <path
              d="M 256 72 C 360 32, 534 54, 636 122 C 742 192, 838 232, 818 324 C 794 424, 692 518, 586 572 C 478 608, 342 578, 278 504 C 218 436, 194 334, 214 236"
              fill="none"
              stroke={isSat ? '#2E8EA3' : isEco ? '#B6C0BC' : '#B0D8E2'}
              strokeWidth="2"
              strokeDasharray="6 8"
            />
            <ellipse
              cx="165"
              cy="355"
              rx="28"
              ry="46"
              transform="rotate(-14 165 355)"
              fill={landFill}
              stroke={coastStroke}
              strokeWidth="3"
            />
            <g fill="none" stroke={roadColor} strokeWidth={isEco ? '4' : '8'} strokeLinecap="round" opacity={isSat ? 0.8 : 1}>
              <path d="M 545 505 Q 455 480 365 468 T 280 365 T 295 285 T 320 118" />
              <path d="M 545 505 Q 640 420 745 280" />
              <path d="M 295 285 Q 385 268 470 255 T 745 280" />
              <path d="M 320 118 Q 520 155 745 280" />
            </g>
            <g fill="none" stroke={roadBorder} strokeWidth="1.8" strokeLinecap="round" opacity={isSat ? 0.5 : 1}>
              <path d="M 545 505 Q 455 480 365 468 T 280 365 T 295 285 T 320 118" />
              <path d="M 545 505 Q 640 420 745 280" />
              <path d="M 295 285 Q 385 268 470 255 T 745 280" />
            </g>
            <circle cx="495" cy="212" r="14" fill={isSat ? '#0E556B' : isEco ? '#D8DFDC' : '#CBE8EE'} />
            <circle cx="526" cy="230" r="10" fill={isSat ? '#0E556B' : isEco ? '#D8DFDC' : '#CBE8EE'} />
            <text x="88" y="185" fill={isSat ? '#B7E2EC' : '#4A7E8A'} fontSize="14" fontWeight="500" opacity="0.85">
              Canal du Mozambique
            </text>
            <text x="720" y="510" fill={isSat ? '#B7E2EC' : '#4A7E8A'} fontSize="14" fontWeight="500" opacity="0.85">
              Baie d’Ambaro
            </text>
          </>
        )}

        {city.id === 'antananarivo' && (
          <>
            <ellipse cx="485" cy="360" rx="340" ry="265" fill={landFill} />
            <path d="M 420 452 C 445 432, 478 446, 472 476 C 466 502, 430 508, 412 486 C 402 474, 406 460, 420 452 Z" fill={isSat ? '#0E556B' : '#BFE0E8'} />
            <path d="M 100 520 Q 250 470 365 545 T 640 590 T 920 535" fill="none" stroke={isSat ? '#0E556B' : '#BFE0E8'} strokeWidth="16" strokeLinecap="round" />
            <g fill="none" stroke={roadColor} strokeWidth={isEco ? '4' : '9'} strokeLinecap="round">
              <path d="M 285 120 Q 370 210 475 285 T 485 360 T 495 485 T 545 560" />
              <path d="M 475 285 Q 530 250 590 245 T 790 260" />
              <path d="M 410 415 Q 448 386 485 360 T 705 430" />
            </g>
          </>
        )}

        {city.id === 'toamasina' && (
          <>
            <path d="M 0 0 L 580 0 C 595 140, 610 260, 642 350 C 668 422, 695 495, 675 560 L 650 640 L 0 640 Z" fill={landFill} stroke={coastStroke} strokeWidth="4" />
            <g fill="none" stroke={roadColor} strokeWidth={isEco ? '4' : '9'} strokeLinecap="round">
              <path d="M 410 145 Q 500 210 590 265 T 625 360 T 660 490" />
              <path d="M 295 375 L 470 390 L 625 360" />
            </g>
          </>
        )}

        {/* Itinéraire */}
        {routePath && (
          <>
            <path d={routePath} fill="none" stroke={isSat ? '#000000' : '#0F2027'} strokeWidth="9" strokeLinecap="round" opacity="0.16" />
            <path d={routePath} fill="none" stroke="url(#routeGrad)" strokeWidth="5" strokeLinecap="round" />
            <path d={routePath} fill="none" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeDasharray="6 18" className="animate-route-dash" opacity="0.9" />
          </>
        )}

        {/* Flotte en temps réel (vue Entreprise) */}
        {fleetVehicles?.map((veh) => {
          const fill =
            veh.status === 'online'
              ? '#16A34A'
              : veh.status === 'busy'
                ? '#C89222'
                : '#768C94';
          return (
            <g key={veh.id} transform={`translate(${veh.mapX}, ${veh.mapY})`}>
              <circle r="13" fill={fill} opacity="0.24" />
              <circle r="7.5" fill={fill} stroke="#FFFFFF" strokeWidth="2.5" />
            </g>
          );
        })}

        {/* Véhicule actif */}
        {activeDriverPos && (
          <g transform={`translate(${activeDriverPos.x}, ${activeDriverPos.y})`}>
            <circle r="18" fill="#16A0BC" opacity="0.26" />
            <circle r="10" fill="#0E7C94" stroke="#FFFFFF" strokeWidth="3" />
          </g>
        )}

        {/* Repères cliquables */}
        {city.places.map((place) => {
          const isPickup = pickup?.id === place.id;
          const isDropoff = dropoff?.id === place.id;
          const isSelected = isPickup || isDropoff;
          const markerColor = isPickup
            ? '#C89222'
            : isDropoff
              ? '#16A0BC'
              : isSat
                ? '#DCEEF2'
                : '#51666F';
          const labelAnchor = place.mapX > 660 ? 'end' : 'start';
          const labelOffsetX = place.mapX > 660 ? -16 : 16;

          return (
            <g
              key={place.id}
              transform={`translate(${place.mapX}, ${place.mapY})`}
              onClick={() => onSelectPlace(place)}
              className="cursor-pointer"
              role="button"
              tabIndex={0}
              aria-label={place.name}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectPlace(place);
                }
              }}
            >
              <circle r="28" fill="transparent" />
              {isSelected && <circle r="18" fill={markerColor} opacity="0.22" />}
              <circle
                r={isSelected ? 10 : 6.5}
                fill={isSelected ? markerColor : isSat ? '#0B4C61' : '#FFFFFF'}
                stroke={markerColor}
                strokeWidth={isSelected ? 3.5 : 2.5}
              />
              <text
                x={labelOffsetX}
                y={4}
                textAnchor={labelAnchor}
                fontSize={isSelected ? 14 : 12}
                fontWeight={isSelected ? 700 : 500}
                fill={isSelected ? labelColor : labelSubColor}
                stroke={labelHalo}
                strokeWidth="4"
                paintOrder="stroke"
                strokeLinejoin="round"
              >
                {place.name}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Résumé + sélecteur Plan / Satellite / Éco */}
      <div className="absolute left-3 top-3 right-16 flex flex-wrap items-center gap-2 sm:left-4 sm:top-4">
        <div className="rounded-2xl bg-white/95 px-3.5 py-2 shadow-sm backdrop-blur-md">
          <p className="font-display text-sm font-semibold text-[#0F2027] leading-tight">
            {city.name}
          </p>
          <p className="mt-0.5 text-xs text-[#51666F] tabular-nums">
            {liveGpsLabel
              ? liveGpsLabel
              : distanceKm && durationMinutes
                ? `${distanceKm.toFixed(1)} km · ~${durationMinutes} min`
                : city.region}
          </p>
        </div>

        <div className="inline-flex items-center gap-0.5 rounded-xl bg-white/95 p-1 shadow-sm backdrop-blur-md">
          {(['plan', 'satellite', 'eco'] as MapMode[]).map((mode) => {
            const active = mapMode === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => onMapModeChange(mode)}
                className={`min-h-[34px] rounded-lg px-2.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[#0E7C94] text-white'
                    : 'text-[#51666F] hover:text-[#0F2027]'
                }`}
              >
                {modeLabels[mode]}
              </button>
            );
          })}
        </div>
      </div>

      {/* Contrôles tactiles */}
      <div className="absolute right-3 top-3 flex flex-col gap-2 sm:right-4 sm:top-4">
        <button
          type="button"
          onClick={onLocateMe}
          disabled={locating}
          aria-label={modeLabels.locateMe}
          className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/95 text-[#0E7C94] shadow-sm backdrop-blur-md transition hover:bg-white active:scale-95 disabled:opacity-60"
        >
          <LocateFixed className={`h-5 w-5 ${locating ? 'animate-pulse' : ''}`} />
        </button>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(1.45, Number((z + 0.15).toFixed(2))))}
          aria-label="Zoomer"
          className="hidden h-11 w-11 items-center justify-center rounded-xl bg-white/95 text-[#0F2027] shadow-sm backdrop-blur-md transition hover:bg-white active:scale-95 sm:flex"
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(0.9, Number((z - 0.15).toFixed(2))))}
          aria-label="Dézoomer"
          className="hidden h-11 w-11 items-center justify-center rounded-xl bg-white/95 text-[#0F2027] shadow-sm backdrop-blur-md transition hover:bg-white active:scale-95 sm:flex"
        >
          <Minus className="h-4 w-4" />
        </button>
      </div>

      {pickup && dropoff && (
        <div className="pointer-events-none absolute bottom-3 left-3 flex items-center gap-2 sm:bottom-4 sm:left-4">
          <div className="inline-flex min-w-0 items-center gap-2 rounded-xl bg-white/95 px-3 py-1.5 text-xs font-medium text-[#243940] shadow-sm backdrop-blur-md">
            <Navigation className="h-3.5 w-3.5 shrink-0 text-[#0E7C94]" />
            <span className="truncate">
              {pickup.district} → {dropoff.district}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
