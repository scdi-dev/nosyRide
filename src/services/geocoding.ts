/**
 * Géocodage Nosy Be : repères locaux préchargés + Nominatim OpenStreetMap
 * (boîte 48.05,-13.05,48.55,-13.65, 6 résultats max, timeout 7 s / 6 s).
 */
export interface GeoPlace {
  id: string;
  label: string;
  subtitle?: string;
  lat: number;
  lng: number;
  source: 'local' | 'nominatim';
}

export const NOSY_BE_LANDMARKS: GeoPlace[] = [
  {id: 'lm-hellville', label: 'Port de Hell-Ville', subtitle: 'Hell-Ville, Nosy Be', lat: -13.4046, lng: 48.2738, source: 'local'},
  {id: 'lm-fascene', label: 'Aéroport de Fascene', subtitle: 'Est, Nosy Be', lat: -13.3121, lng: 48.3148, source: 'local'},
  {id: 'lm-ambatoloaka', label: 'Plage d’Ambatoloaka', subtitle: 'Côte Ouest, Nosy Be', lat: -13.3688, lng: 48.2022, source: 'local'},
  {id: 'lm-madirokely', label: 'Madirokely', subtitle: 'Côte Ouest, Nosy Be', lat: -13.3563, lng: 48.1982, source: 'local'},
  {id: 'lm-andilana', label: 'Baie d’Andilana', subtitle: 'Nord, Nosy Be', lat: -13.2496, lng: 48.1879, source: 'local'},
  {id: 'lm-montpassot', label: 'Mont Passot', subtitle: 'Hauteurs, Nosy Be', lat: -13.3186, lng: 48.2335, source: 'local'},
  {id: 'lm-dzamandzar', label: 'Dzamandzar', subtitle: 'Centre-Ouest, Nosy Be', lat: -13.3292, lng: 48.1979, source: 'local'},
  {id: 'lm-nosykomba', label: 'Nosy Komba (Embarcadère)', subtitle: 'Sud-Est, Nosy Be', lat: -13.4622, lng: 48.3489, source: 'local'},
];

const VIEWBOX = '48.05,-13.05,48.55,-13.65';

export async function searchPlaces(query: string): Promise<GeoPlace[]> {
  const q = query.trim().toLowerCase();
  const localMatches = q
    ? NOSY_BE_LANDMARKS.filter(
        (p) =>
          p.label.toLowerCase().includes(q) ||
          (p.subtitle?.toLowerCase().includes(q) ?? false),
      )
    : NOSY_BE_LANDMARKS;

  if (q.length < 3) {
    return localMatches.slice(0, 6);
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 7000);
  try {
    const params = new URLSearchParams({
      q: query.trim(),
      format: 'jsonv2',
      limit: '6',
      countrycodes: 'mg',
      viewbox: VIEWBOX,
      bounded: '1',
    });
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
      signal: controller.signal,
      headers: {Accept: 'application/json'},
    });
    if (!res.ok) return localMatches.slice(0, 6);
    const data = (await res.json()) as Array<{
      place_id: number;
      display_name: string;
      name?: string;
      lat: string;
      lon: string;
    }>;
    const remote: GeoPlace[] = (Array.isArray(data) ? data : [])
      .map((item) => ({
        id: `osm-${item.place_id}`,
        label: item.name || item.display_name.split(',')[0] || item.display_name,
        subtitle: item.display_name,
        lat: Number(item.lat),
        lng: Number(item.lon),
        source: 'nominatim' as const,
      }))
      .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));

    const merged = [...localMatches, ...remote];
    const seen = new Set<string>();
    return merged
      .filter((item) => {
        const key = item.label.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 8);
  } catch {
    return localMatches.slice(0, 6);
  } finally {
    window.clearTimeout(timer);
  }
}

export async function reverseGeocode(lat: number, lng: number): Promise<string> {
  const fallback = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 6000);
  try {
    const params = new URLSearchParams({
      lat: String(lat),
      lon: String(lng),
      format: 'jsonv2',
      zoom: '16',
    });
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?${params.toString()}`, {
      signal: controller.signal,
      headers: {Accept: 'application/json'},
    });
    if (!res.ok) return fallback;
    const data = (await res.json()) as {display_name?: string; name?: string};
    return data.name || data.display_name?.split(',').slice(0, 2).join(', ') || fallback;
  } catch {
    return fallback;
  } finally {
    window.clearTimeout(timer);
  }
}
