import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Building2,
  Car,
  Layers,
  LocateFixed,
  Maximize2,
  Minus,
  Navigation,
  Plus,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import {useTheme} from '../context/ThemeContext';

export interface MapMarker {
  id: string;
  lat: number;
  lng: number;
  kind:
    | 'user'
    | 'pickup'
    | 'dropoff'
    | 'vehicle'
    | 'driver'
    | 'client'
    | 'admin'
    | 'fleet';
  label?: string;
  sublabel?: string;
  active?: boolean;
}

interface NosyBeMapProps {
  centerLat?: number;
  centerLng?: number;
  zoom?: number;
  markers?: MapMarker[];
  routePoints?: Array<{lat: number; lng: number}>;
  heightClass?: string;
  onMapClick?: (lat: number, lng: number) => void;
  onMarkerClick?: (marker: MapMarker) => void;
  onRecenter?: () => void;
  locating?: boolean;
  hintLabel?: string;
  showLiveBadge?: boolean;
}

type MapStyle = 'plan' | 'dark' | 'satellite';

const TILE_SIZE = 256;
const MIN_ZOOM = 10;
const MAX_ZOOM = 19;
const DEFAULT_LAT = -13.3688;
const DEFAULT_LNG = 48.245;

function clampZoom(z: number) {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(z)));
}

function latLngToWorld(lat: number, lng: number, zoom: number) {
  const scale = TILE_SIZE * 2 ** zoom;
  const x = ((lng + 180) / 360) * scale;
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const sinLat = Math.sin((clampedLat * Math.PI) / 180);
  const y =
    (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return {x, y};
}

function worldToLatLng(x: number, y: number, zoom: number) {
  const scale = TILE_SIZE * 2 ** zoom;
  const lng = (x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return {lat: Math.max(-85, Math.min(85, lat)), lng};
}

function getTileUrls(
  style: MapStyle,
  zoom: number,
  x: number,
  y: number,
): {primary: string; fallback: string; overlay?: string} {
  const sub = ['a', 'b', 'c', 'd'][(Math.abs(x + y)) % 4];
  const esriStreet = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${zoom}/${y}/${x}`;
  const cartoVoyager = `https://${sub}.basemaps.cartocdn.com/rastertiles/voyager/${zoom}/${x}/${y}.png`;
  const cartoDark = `https://${sub}.basemaps.cartocdn.com/dark_all/${zoom}/${x}/${y}.png`;

  if (style === 'satellite') {
    return {
      primary: `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${zoom}/${y}/${x}`,
      fallback: esriStreet,
      overlay: `https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/${zoom}/${y}/${x}`,
    };
  }

  if (style === 'dark') {
    return {
      primary: cartoDark,
      fallback: cartoVoyager,
    };
  }

  return {
    primary: cartoVoyager,
    fallback: esriStreet,
  };
}

function computeFitBounds(
  points: Array<{lat: number; lng: number}>,
  width: number,
  height: number,
): {lat: number; lng: number; zoom: number} | null {
  if (points.length < 2 || width <= 0 || height <= 0) return null;

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;

  for (const pt of points) {
    if (pt.lat < minLat) minLat = pt.lat;
    if (pt.lat > maxLat) maxLat = pt.lat;
    if (pt.lng < minLng) minLng = pt.lng;
    if (pt.lng > maxLng) maxLng = pt.lng;
  }

  const centerLat = (minLat + maxLat) / 2;
  const centerLng = (minLng + maxLng) / 2;

  if (Math.abs(maxLat - minLat) < 0.0005 && Math.abs(maxLng - minLng) < 0.0005) {
    return {lat: centerLat, lng: centerLng, zoom: 15};
  }

  const padX = Math.min(96, width * 0.16);
  const padY = Math.min(96, height * 0.22);
  const usableW = Math.max(120, width - padX * 2);
  const usableH = Math.max(120, height - padY * 2);

  for (let z = MAX_ZOOM - 3; z >= MIN_ZOOM; z -= 1) {
    const nw = latLngToWorld(maxLat, minLng, z);
    const se = latLngToWorld(minLat, maxLng, z);
    const spanX = Math.abs(se.x - nw.x);
    const spanY = Math.abs(se.y - nw.y);
    if (spanX <= usableW && spanY <= usableH) {
      return {lat: centerLat, lng: centerLng, zoom: z};
    }
  }

  return {lat: centerLat, lng: centerLng, zoom: MIN_ZOOM};
}

interface MapTileProps {
  primary: string;
  fallback: string;
  overlay?: string;
  left: number;
  top: number;
}

function MapTile({primary, fallback, overlay, left, top}: MapTileProps) {
  const [stage, setStage] = useState<'primary' | 'fallback' | 'failed'>('primary');
  const [loaded, setLoaded] = useState(false);
  const [overlayHidden, setOverlayHidden] = useState(false);

  const src = stage === 'primary' ? primary : fallback;

  return (
    <div
      className="pointer-events-none absolute h-[256px] w-[256px]"
      style={{left, top}}
    >
      {stage !== 'failed' && (
        <img
          src={src}
          alt=""
          draggable={false}
          decoding="async"
          referrerPolicy="strict-origin-when-cross-origin"
          onLoad={() => setLoaded(true)}
          onError={() => {
            setLoaded(false);
            setStage((prev) => (prev === 'primary' ? 'fallback' : 'failed'));
          }}
          className={`h-full w-full max-w-none select-none transition-opacity duration-200 ${
            loaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
      {overlay && stage === 'primary' && !overlayHidden && (
        <img
          src={overlay}
          alt=""
          draggable={false}
          decoding="async"
          referrerPolicy="strict-origin-when-cross-origin"
          onError={() => setOverlayHidden(true)}
          className={`absolute inset-0 h-full w-full max-w-none select-none transition-opacity duration-200 ${
            loaded ? 'opacity-90' : 'opacity-0'
          }`}
        />
      )}
    </div>
  );
}

export function NosyBeMap({
  centerLat = DEFAULT_LAT,
  centerLng = DEFAULT_LNG,
  zoom: initialZoom = 12,
  markers = [],
  routePoints = [],
  heightClass = 'h-[320px] sm:h-[380px] lg:h-[460px]',
  onMapClick,
  onMarkerClick,
  onRecenter,
  locating = false,
  hintLabel,
  showLiveBadge = false,
}: NosyBeMapProps) {
  const {isDark} = useTheme();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({width: 640, height: 360});
  const [zoom, setZoom] = useState(() => clampZoom(initialZoom));
  const [center, setCenter] = useState({lat: centerLat, lng: centerLng});
  const [mapStyle, setMapStyle] = useState<MapStyle>(() => (isDark ? 'dark' : 'plan'));
  const userPickedStyleRef = useRef(false);

  // Synchroniser automatiquement la carte avec le thème clair/sombre tant que l'utilisateur n'a pas forcé un fond
  useEffect(() => {
    if (userPickedStyleRef.current) return;
    setMapStyle(isDark ? 'dark' : 'plan');
  }, [isDark]);

  const zoomRef = useRef(zoom);
  const centerRef = useRef(center);
  const sizeRef = useRef(size);
  const lastFitKeyRef = useRef<string | null>(null);

  zoomRef.current = zoom;
  centerRef.current = center;
  sizeRef.current = size;

  const dragRef = useRef<{
    startX: number;
    startY: number;
    originWorldX: number;
    originWorldY: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    setCenter({lat: centerLat, lng: centerLng});
  }, [centerLat, centerLng]);

  useEffect(() => {
    setZoom(clampZoom(initialZoom));
  }, [initialZoom]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({width: rect.width, height: rect.height});
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const routeKey = useMemo(() => {
    if (routePoints.length < 2) return null;
    const start = routePoints[0];
    const end = routePoints[routePoints.length - 1];
    return `${routePoints.length}:${start.lat.toFixed(3)},${start.lng.toFixed(3)}:${end.lat.toFixed(3)},${end.lng.toFixed(3)}`;
  }, [routePoints]);

  const handleFitPoints = useCallback(() => {
    const pts =
      routePoints.length >= 2
        ? routePoints
        : markers.map((m) => ({lat: m.lat, lng: m.lng}));
    const fitted = computeFitBounds(pts, sizeRef.current.width, sizeRef.current.height);
    if (!fitted) return;
    setCenter({lat: fitted.lat, lng: fitted.lng});
    setZoom(fitted.zoom);
  }, [markers, routePoints]);

  useEffect(() => {
    if (!routeKey || size.width <= 0 || size.height <= 0) {
      if (!routeKey) lastFitKeyRef.current = null;
      return;
    }
    if (lastFitKeyRef.current === routeKey) return;
    const fitted = computeFitBounds(routePoints, size.width, size.height);
    if (!fitted) return;
    lastFitKeyRef.current = routeKey;
    setCenter({lat: fitted.lat, lng: fitted.lng});
    setZoom(fitted.zoom);
  }, [routeKey, routePoints, size.height, size.width]);

  // Zoom molette fluide centré sur le curseur
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 1 : -1;
      const currentZoom = zoomRef.current;
      const nextZoom = clampZoom(currentZoom + delta);
      if (nextZoom === currentZoom) return;

      const rect = el.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const cw = latLngToWorld(centerRef.current.lat, centerRef.current.lng, currentZoom);
      const anchorLatLng = worldToLatLng(
        cw.x - sizeRef.current.width / 2 + px,
        cw.y - sizeRef.current.height / 2 + py,
        currentZoom,
      );
      const anchorNextWorld = latLngToWorld(
        anchorLatLng.lat,
        anchorLatLng.lng,
        nextZoom,
      );
      const nextCenterWorldX = anchorNextWorld.x - px + sizeRef.current.width / 2;
      const nextCenterWorldY = anchorNextWorld.y - py + sizeRef.current.height / 2;

      setZoom(nextZoom);
      setCenter(worldToLatLng(nextCenterWorldX, nextCenterWorldY, nextZoom));
    };

    el.addEventListener('wheel', onWheel, {passive: false});
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const centerWorld = useMemo(
    () => latLngToWorld(center.lat, center.lng, zoom),
    [center.lat, center.lng, zoom],
  );

  const tiles = useMemo(() => {
    const maxTile = 2 ** zoom;
    const left = centerWorld.x - size.width / 2;
    const top = centerWorld.y - size.height / 2;
    const minTx = Math.floor(left / TILE_SIZE);
    const maxTx = Math.floor((left + size.width) / TILE_SIZE);
    const minTy = Math.max(0, Math.floor(top / TILE_SIZE));
    const maxTy = Math.min(maxTile - 1, Math.floor((top + size.height) / TILE_SIZE));

    const result: Array<{
      key: string;
      primary: string;
      fallback: string;
      overlay?: string;
      left: number;
      top: number;
    }> = [];
    let count = 0;
    for (let ty = minTy; ty <= maxTy; ty += 1) {
      for (let tx = minTx; tx <= maxTx; tx += 1) {
        if (count >= 120) break;
        const wrappedTx = ((tx % maxTile) + maxTile) % maxTile;
        const urls = getTileUrls(mapStyle, zoom, wrappedTx, ty);
        result.push({
          key: `${mapStyle}-${zoom}-${wrappedTx}-${ty}-${tx}`,
          ...urls,
          left: tx * TILE_SIZE - left,
          top: ty * TILE_SIZE - top,
        });
        count += 1;
      }
    }
    return result;
  }, [centerWorld.x, centerWorld.y, mapStyle, size.height, size.width, zoom]);

  const project = useCallback(
    (lat: number, lng: number) => {
      const w = latLngToWorld(lat, lng, zoom);
      return {
        x: w.x - (centerWorld.x - size.width / 2),
        y: w.y - (centerWorld.y - size.height / 2),
      };
    },
    [centerWorld.x, centerWorld.y, size.height, size.width, zoom],
  );

  const polyline = useMemo(() => {
    if (routePoints.length < 2) return null;
    return routePoints
      .map((pt) => {
        const p = project(pt.lat, pt.lng);
        return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
      })
      .join(' ');
  }, [project, routePoints]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originWorldX: centerWorld.x,
      originWorldY: centerWorld.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      drag.moved = true;
    }
    const next = worldToLatLng(
      drag.originWorldX - dx,
      drag.originWorldY - dy,
      zoom,
    );
    setCenter(next);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag) return;
    if (!drag.moved && onMapClick && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const worldX = centerWorld.x - size.width / 2 + px;
      const worldY = centerWorld.y - size.height / 2 + py;
      const coords = worldToLatLng(worldX, worldY, zoom);
      onMapClick(coords.lat, coords.lng);
    }
  };

  const pickStyle = (style: MapStyle) => {
    userPickedStyleRef.current = true;
    setMapStyle(style);
  };

  const isDarkSurface = mapStyle === 'dark' || mapStyle === 'satellite';
  const canFit = routePoints.length >= 2 || markers.length >= 2;

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      className={`relative w-full touch-none select-none overflow-hidden rounded-3xl border border-[#DCE6E9] dark:border-[#243942] ${
        mapStyle === 'dark'
          ? 'bg-[#0F1820]'
          : mapStyle === 'satellite'
            ? 'bg-[#0F2D3A]'
            : 'bg-[#D6EAF0]'
      } ${heightClass} ${
        onMapClick ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'
      }`}
      aria-label="Carte interactive temps réel de Nosy Be"
    >
      {/* Tuiles gratuites Carto Voyager / Carto Dark Matter / Esri World Imagery */}
      {tiles.map((tile) => (
        <MapTile
          key={tile.key}
          primary={tile.primary}
          fallback={tile.fallback}
          overlay={tile.overlay}
          left={tile.left}
          top={tile.top}
        />
      ))}

      {/* Polyligne itinéraire haute lisibilité */}
      {polyline && (
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full"
          aria-hidden="true"
        >
          <polyline
            points={polyline}
            fill="none"
            stroke={isDarkSurface ? '#0B1418' : '#FFFFFF'}
            strokeWidth="7"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeOpacity="0.9"
          />
          <polyline
            points={polyline}
            fill="none"
            stroke={isDarkSurface ? '#38BDF8' : '#043F46'}
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <polyline
            points={polyline}
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="6 10"
            strokeOpacity="0.65"
            className="animate-route-dash"
          />
        </svg>
      )}

      {/* Marqueurs interactifs */}
      {markers.map((marker) => {
        const pos = project(marker.lat, marker.lng);
        if (
          pos.x < -56 ||
          pos.y < -56 ||
          pos.x > size.width + 56 ||
          pos.y > size.height + 56
        ) {
          return null;
        }

        const clickable = Boolean(onMarkerClick);
        const WrapperTag = clickable ? 'button' : 'div';

        return (
          <WrapperTag
            key={marker.id}
            {...(clickable
              ? {
                  type: 'button' as const,
                  onClick: (e: React.MouseEvent) => {
                    e.stopPropagation();
                    onMarkerClick?.(marker);
                  },
                }
              : {})}
            className={`group absolute -translate-x-1/2 -translate-y-1/2 ${
              clickable ? 'cursor-pointer focus:outline-none z-10' : 'pointer-events-none'
            } ${marker.active ? 'z-20 scale-110' : ''}`}
            style={{left: pos.x, top: pos.y}}
          >
            {marker.label && (
              <span
                className={`absolute bottom-full left-1/2 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-full px-2.5 py-0.5 text-center text-[10px] font-semibold shadow-md ring-1 backdrop-blur-sm ${
                  isDarkSurface
                    ? 'bg-[#122027]/95 text-[#EAF2F4] ring-white/15'
                    : 'bg-white/95 text-[#0F2027] ring-[#0F2027]/10'
                }`}
              >
                {marker.label}
              </span>
            )}

            {marker.kind === 'pickup' && (
              <div className="h-4 w-4 rounded-full bg-[#0E7C94] ring-[3px] ring-white shadow-md" />
            )}

            {marker.kind === 'dropoff' && (
              <div className="h-4 w-4 rounded-full bg-[#D97706] ring-[3px] ring-white shadow-md" />
            )}

            {marker.kind === 'user' && (
              <div className="relative flex h-4 w-4 items-center justify-center">
                <span className="absolute h-7 w-7 animate-ping rounded-full bg-[#0E7C94]/35" />
                <span className="h-3.5 w-3.5 rounded-full bg-[#043F46] ring-[3px] ring-white shadow" />
              </div>
            )}

            {marker.kind === 'driver' && (
              <div className="relative flex h-8 w-8 items-center justify-center rounded-full bg-[#043F46] text-white ring-2 ring-white shadow-lg">
                <span className="absolute -inset-1 animate-ping rounded-full bg-[#0E7C94]/25" />
                <Navigation className="relative h-3.5 w-3.5 fill-current" />
              </div>
            )}

            {marker.kind === 'vehicle' && (
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-[#043F46] ring-2 ring-[#043F46] shadow-md">
                <Car className="h-3.5 w-3.5" />
              </div>
            )}

            {marker.kind === 'client' && (
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-600 text-white ring-2 ring-white shadow-lg">
                <UserRound className="h-4 w-4" />
              </div>
            )}

            {marker.kind === 'admin' && (
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-600 text-white ring-2 ring-white shadow-lg">
                <ShieldCheck className="h-4 w-4" />
              </div>
            )}

            {marker.kind === 'fleet' && (
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-sky-600 text-white ring-2 ring-white shadow-lg">
                <Building2 className="h-4 w-4" />
              </div>
            )}
          </WrapperTag>
        );
      })}

      {/* Badges haut gauche */}
      <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap items-center gap-2">
        {showLiveBadge && (
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600/95 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-white shadow-sm backdrop-blur-sm">
            <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
            En direct
          </div>
        )}
        {hintLabel && (
          <div
            className={`rounded-full px-3 py-1.5 text-[11px] font-semibold shadow-sm ring-1 backdrop-blur-sm ${
              isDarkSurface
                ? 'bg-[#122027]/90 text-[#EAF2F4] ring-white/10'
                : 'bg-white/95 text-[#043F46] ring-[#0F2027]/5'
            }`}
          >
            {hintLabel}
          </div>
        )}
      </div>

      {/* Contrôles zoom + cadrage + recentrer */}
      <div className="absolute right-3 top-3 flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => setZoom((z) => clampZoom(z + 1))}
          aria-label="Zoom avant"
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#DCE6E9] bg-white/95 text-[#0F2027] shadow-sm backdrop-blur-sm transition-colors hover:bg-[#F4F7F8]"
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => setZoom((z) => clampZoom(z - 1))}
          aria-label="Zoom arrière"
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#DCE6E9] bg-white/95 text-[#0F2027] shadow-sm backdrop-blur-sm transition-colors hover:bg-[#F4F7F8]"
        >
          <Minus className="h-4 w-4" />
        </button>
        {canFit && (
          <button
            type="button"
            onClick={handleFitPoints}
            aria-label="Ajuster la vue à tous les repères"
            title="Tout afficher"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#DCE6E9] bg-white/95 text-[#043F46] shadow-sm backdrop-blur-sm transition-colors hover:bg-[#EEF6F7]"
          >
            <Maximize2 className="h-4 w-4" />
          </button>
        )}
        {onRecenter && (
          <button
            type="button"
            onClick={onRecenter}
            disabled={locating}
            aria-label="Recentrer sur ma position"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#DCE6E9] bg-white/95 text-[#043F46] shadow-sm backdrop-blur-sm transition-colors hover:bg-[#EEF6F7] disabled:opacity-50"
          >
            <LocateFixed className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Sélecteur de fond gratuit : Plan / Sombre / Satellite */}
      <div className="absolute bottom-3 left-3 flex items-center gap-0.5 rounded-full border border-[#DCE6E9] bg-white/95 p-0.5 shadow-sm backdrop-blur-sm">
        <span className="flex h-7 w-6 items-center justify-center pl-1 text-[#043F46]">
          <Layers className="h-3.5 w-3.5" />
        </span>
        {(
          [
            {id: 'plan', label: 'Plan'},
            {id: 'dark', label: 'Sombre'},
            {id: 'satellite', label: 'Satellite'},
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => pickStyle(item.id)}
            aria-pressed={mapStyle === item.id}
            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              mapStyle === item.id
                ? 'bg-[#043F46] text-white'
                : 'text-[#354A52] hover:bg-[#F1F5F6]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Attribution légale (Carto / OpenStreetMap / Esri — 100 % gratuit, sans clé API) */}
      <div className="pointer-events-none absolute bottom-3 right-3 rounded-md bg-white/85 px-2 py-0.5 text-[10px] font-medium text-[#354A52] backdrop-blur-sm">
        {mapStyle === 'satellite'
          ? '© Esri · Maxar'
          : '© OpenStreetMap · © CARTO'}
      </div>
    </div>
  );
}
