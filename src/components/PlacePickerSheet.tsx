import {useEffect, useState} from 'react';
import {Search, MapPin, Plane, Anchor, Waves, Building2, Landmark, X} from 'lucide-react';
import type {CityId, Place} from '../types/ride';
import {searchPlaces} from '../services/rideService';

interface PlacePickerSheetProps {
  open: boolean;
  cityId: CityId;
  title: string;
  fallbackPlaces: Place[];
  excludedPlaceId?: string;
  onSelect: (place: Place) => void;
  onClose: () => void;
}

function PlaceIcon({category}: {category: Place['category']}) {
  switch (category) {
    case 'airport':
      return <Plane className="h-4 w-4 text-[#0E7C94]" />;
    case 'port':
      return <Anchor className="h-4 w-4 text-[#0E7C94]" />;
    case 'beach':
      return <Waves className="h-4 w-4 text-[#4E7A55]" />;
    case 'hotel':
      return <Building2 className="h-4 w-4 text-[#C89222]" />;
    case 'landmark':
      return <Landmark className="h-4 w-4 text-[#51666F]" />;
    default:
      return <MapPin className="h-4 w-4 text-[#0E7C94]" />;
  }
}

export function PlacePickerSheet({
  open,
  cityId,
  title,
  fallbackPlaces,
  excludedPlaceId,
  onSelect,
  onClose,
}: PlacePickerSheetProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Place[]>(fallbackPlaces);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    setResults(fallbackPlaces);
  }, [open, fallbackPlaces]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const places = await searchPlaces(cityId, trimmed);
        setResults(places);
      } catch {
        const q = trimmed.toLowerCase();
        setResults(
          q
            ? fallbackPlaces.filter(
                (p) =>
                  p.name.toLowerCase().includes(q) ||
                  p.district.toLowerCase().includes(q),
              )
            : fallbackPlaces,
        );
      } finally {
        setLoading(false);
      }
    }, 180);

    return () => window.clearTimeout(timer);
  }, [open, cityId, query, fallbackPlaces]);

  if (!open) return null;

  const visiblePlaces = results.filter((p) => p.id !== excludedPlaceId);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F2027]/45 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className="flex max-h-[82dvh] w-full max-w-lg flex-col rounded-t-3xl bg-white pb-safe shadow-xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-3 h-1.5 w-10 rounded-full bg-[#DCE6E9] sm:hidden" />

        <div className="flex items-center justify-between gap-3 px-5 pb-3 pt-4">
          <h2 className="font-display text-lg font-semibold text-[#0F2027]">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-[#51666F] transition-colors hover:bg-[#F4F7F8]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-5 pb-3">
          <label className="flex min-h-[48px] items-center gap-2.5 rounded-2xl border border-[#DCE6E9] bg-[#F4F7F8] px-3.5 focus-within:border-[#0E7C94] focus-within:bg-white">
            <Search className="h-4 w-4 shrink-0 text-[#51666F]" aria-hidden="true" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher un quartier, une plage, l’aéroport…"
              className="w-full bg-transparent text-sm text-[#0F2027] placeholder:text-[#768C94] focus:outline-none"
              autoFocus
            />
          </label>
        </div>

        <div className="flex-1 overflow-y-auto px-3 pb-4">
          {loading ? (
            <p className="px-3 py-6 text-center text-sm text-[#51666F]">
              Recherche en cours…
            </p>
          ) : visiblePlaces.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-[#51666F]">
              Aucun lieu trouvé pour « {query} ».
            </p>
          ) : (
            <ul className="divide-y divide-[#EEF2F4]">
              {visiblePlaces.map((place) => (
                <li key={place.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onSelect(place);
                      onClose();
                    }}
                    className="flex min-h-[60px] w-full items-center gap-3.5 rounded-2xl px-3 py-3 text-left transition-colors hover:bg-[#F4F7F8] active:bg-[#E9F1F3]"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F4F7F8]">
                      <PlaceIcon category={place.category} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-[#0F2027]">
                        {place.name}
                      </span>
                      <span className="block truncate text-xs text-[#51666F]">
                        {place.district}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
