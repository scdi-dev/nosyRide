import {useState} from 'react';
import {Home, Briefcase, Plane, Bookmark, Plus, Trash2, ArrowUpRight} from 'lucide-react';
import type {City, Place, SavedPlace} from '../types/ride';

interface SavedPlacesViewProps {
  cities: City[];
  savedPlaces: SavedPlace[];
  onAddPlace: (place: SavedPlace) => void;
  onRemovePlace: (id: string) => void;
  onGoToPlace: (saved: SavedPlace) => void;
}

function PresetIcon({type}: {type: SavedPlace['presetType']}) {
  switch (type) {
    case 'home':
      return <Home className="h-5 w-5 text-[#0E7C94]" />;
    case 'work':
      return <Briefcase className="h-5 w-5 text-[#4E7A55]" />;
    case 'airport':
      return <Plane className="h-5 w-5 text-[#C89222]" />;
    default:
      return <Bookmark className="h-5 w-5 text-[#0E7C94]" />;
  }
}

export function SavedPlacesView({
  cities,
  savedPlaces,
  onAddPlace,
  onRemovePlace,
  onGoToPlace,
}: SavedPlacesViewProps) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [label, setLabel] = useState('');
  const [selectedCityId, setSelectedCityId] = useState<City['id']>(
    cities[0]?.id ?? 'nosy-be',
  );
  const activeCity = cities.find((c) => c.id === selectedCityId) ?? cities[0];
  const [selectedPlaceId, setSelectedPlaceId] = useState<string>(
    activeCity?.places[0]?.id ?? '',
  );
  const [presetType, setPresetType] = useState<SavedPlace['presetType']>('favorite');

  const handleCityChange = (newCityId: City['id']) => {
    setSelectedCityId(newCityId);
    const city = cities.find((c) => c.id === newCityId);
    setSelectedPlaceId(city?.places[0]?.id ?? '');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const city = cities.find((c) => c.id === selectedCityId);
    const place: Place | undefined = city?.places.find((p) => p.id === selectedPlaceId);
    if (!city || !place) return;

    onAddPlace({
      id: `saved-${Date.now()}`,
      label: label.trim() || place.name,
      placeId: place.id,
      cityId: city.id,
      name: place.name,
      district: place.district,
      presetType,
    });
    setLabel('');
    setShowAddForm(false);
  };

  return (
    <section className="mx-auto w-full max-w-3xl space-y-5">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0F2027]">
            Lieux enregistrés
          </h1>
          <p className="mt-1 text-sm text-[#51666F]">
            Accédez plus vite à vos destinations habituelles
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddForm((v) => !v)}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#0E7C94] px-4 py-2 text-sm font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#0A5D6F]"
        >
          <Plus className="h-4 w-4" />
          <span>Ajouter</span>
        </button>
      </div>

      {showAddForm && (
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-3xl border border-[#DCE6E9] bg-white p-5"
        >
          <h2 className="font-display text-base font-semibold text-[#0F2027]">
            Nouveau raccourci
          </h2>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#51666F]">
                Nom du raccourci
              </label>
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Ex. Hôtel, Bureau, Plage…"
                maxLength={32}
                className="min-h-[46px] w-full rounded-xl border border-[#DCE6E9] bg-[#F4F7F8] px-3.5 text-sm text-[#0F2027] focus:border-[#0E7C94] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#51666F]">
                Catégorie
              </label>
              <select
                value={presetType}
                onChange={(e) =>
                  setPresetType(e.target.value as SavedPlace['presetType'])
                }
                className="min-h-[46px] w-full rounded-xl border border-[#DCE6E9] bg-[#F4F7F8] px-3.5 text-sm text-[#0F2027] focus:border-[#0E7C94] focus:bg-white focus:outline-none"
              >
                <option value="favorite">Favori</option>
                <option value="home">Domicile</option>
                <option value="work">Travail</option>
                <option value="airport">Aéroport</option>
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#51666F]">
                Ville
              </label>
              <select
                value={selectedCityId}
                onChange={(e) => handleCityChange(e.target.value as City['id'])}
                className="min-h-[46px] w-full rounded-xl border border-[#DCE6E9] bg-[#F4F7F8] px-3.5 text-sm text-[#0F2027] focus:border-[#0E7C94] focus:bg-white focus:outline-none"
              >
                {cities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#51666F]">
                Point de repère
              </label>
              <select
                value={selectedPlaceId}
                onChange={(e) => setSelectedPlaceId(e.target.value)}
                className="min-h-[46px] w-full rounded-xl border border-[#DCE6E9] bg-[#F4F7F8] px-3.5 text-sm text-[#0F2027] focus:border-[#0E7C94] focus:bg-white focus:outline-none"
              >
                {activeCity?.places.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="min-h-[44px] rounded-xl border border-[#DCE6E9] px-4 py-2 text-sm font-semibold text-[#51666F] hover:bg-[#F4F7F8]"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="min-h-[44px] rounded-xl bg-[#0F2027] px-5 py-2 text-sm font-semibold text-white hover:bg-[#1C323B]"
            >
              Enregistrer
            </button>
          </div>
        </form>
      )}

      {savedPlaces.length === 0 ? (
        <div className="rounded-3xl border border-[#DCE6E9] bg-white px-6 py-12 text-center">
          <p className="font-display text-lg font-semibold text-[#0F2027]">
            Aucun lieu enregistré
          </p>
          <p className="mt-1 text-sm text-[#51666F]">
            Ajoutez vos adresses fréquentes pour réserver en un geste.
          </p>
        </div>
      ) : (
        <ul className="overflow-hidden rounded-3xl border border-[#DCE6E9] bg-white divide-y divide-[#ECF1F3]">
          {savedPlaces.map((saved) => (
            <li key={saved.id} className="flex items-center gap-2 p-2 sm:p-3">
              <button
                type="button"
                onClick={() => onGoToPlace(saved)}
                className="flex min-h-[60px] flex-1 items-center gap-3.5 rounded-2xl px-2.5 py-2 text-left transition-colors hover:bg-[#F4F7F8]"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F4F7F8]">
                  <PresetIcon type={saved.presetType} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-[#0F2027]">
                    {saved.label}
                  </span>
                  <span className="block truncate text-xs text-[#51666F]">
                    {saved.name} · {saved.district}
                  </span>
                </span>
                <ArrowUpRight className="h-4 w-4 shrink-0 text-[#0E7C94]" />
              </button>
              <button
                type="button"
                onClick={() => onRemovePlace(saved.id)}
                aria-label={`Supprimer ${saved.label}`}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#768C94] transition-colors hover:bg-[#FDF4F3] hover:text-[#9F2E24]"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
