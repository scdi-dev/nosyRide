import {useState} from 'react';
import {Pencil, Plus, Trash2, X} from 'lucide-react';
import {
  adminDeleteVehicleCategory,
  adminUpsertVehicle,
  adminUpsertVehicleCategory,
  type AdminVehicleCategoryRecord,
  type AdminVehicleRecord,
  type VehicleIconKey,
} from '../services/api';
import {formatMGA} from '../services/bookingLabels';
import {VEHICLE_ICON_OPTIONS, VehicleIcon} from './VehicleIcon';
import {formatUserError} from '../utils/errorMessages';

interface AdminVehicleConfigPanelProps {
  isSuperAdmin: boolean;
  categories: AdminVehicleCategoryRecord[];
  vehicles: AdminVehicleRecord[];
  onChanged: (message: string) => Promise<void>;
  onError: (message: string) => void;
}

function slugifyCode(label: string) {
  return label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
}

const VEHICLE_STATUS_LABEL: Record<AdminVehicleRecord['status'], string> = {
  active: 'Actif',
  maintenance: 'Maintenance',
  inactive: 'Inactif',
};

export function AdminVehicleConfigPanel({
  isSuperAdmin,
  categories,
  vehicles,
  onChanged,
  onError,
}: AdminVehicleConfigPanelProps) {
  const [busy, setBusy] = useState(false);

  // Formulaire type de véhicule
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [catLabel, setCatLabel] = useState('');
  const [catCode, setCatCode] = useState('');
  const [catDescription, setCatDescription] = useState('');
  const [catIcon, setCatIcon] = useState<VehicleIconKey>('bajaja');
  const [catCapacity, setCatCapacity] = useState('3');
  const [catSortOrder, setCatSortOrder] = useState('1');
  const [catActive, setCatActive] = useState(true);
  const [catBaseFare, setCatBaseFare] = useState('2000');
  const [catPerKm, setCatPerKm] = useState('1000');
  const [catMinFare, setCatMinFare] = useState('3000');

  // Formulaire véhicule individuel
  const [vehModalOpen, setVehModalOpen] = useState(false);
  const [editingVehId, setEditingVehId] = useState<string | null>(null);
  const [vehCategoryId, setVehCategoryId] = useState('');
  const [vehPlate, setVehPlate] = useState('');
  const [vehBrand, setVehBrand] = useState('');
  const [vehModel, setVehModel] = useState('');
  const [vehColor, setVehColor] = useState('');
  const [vehStatus, setVehStatus] = useState<AdminVehicleRecord['status']>('active');

  const activeCategories = categories.filter((c) => c.is_active);

  const openNewCategory = () => {
    setEditingCatId(null);
    setCatLabel('');
    setCatCode('');
    setCatDescription('');
    setCatIcon('car');
    setCatCapacity('4');
    setCatSortOrder(String(categories.length + 1));
    setCatActive(true);
    setCatBaseFare('3000');
    setCatPerKm('1500');
    setCatMinFare('5000');
    setCatModalOpen(true);
  };

  const openEditCategory = (cat: AdminVehicleCategoryRecord) => {
    setEditingCatId(cat.id);
    setCatLabel(cat.label);
    setCatCode(cat.code);
    setCatDescription(cat.description ?? '');
    setCatIcon(cat.icon_key ?? 'car');
    setCatCapacity(String(cat.base_capacity));
    setCatSortOrder(String(cat.sort_order));
    setCatActive(cat.is_active);
    setCatBaseFare(String(cat.base_fare));
    setCatPerKm(String(cat.per_km_rate));
    setCatMinFare(String(cat.minimum_fare));
    setCatModalOpen(true);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await adminUpsertVehicleCategory({
        id: editingCatId,
        code: catCode.trim() || slugifyCode(catLabel),
        label: catLabel.trim(),
        description: catDescription.trim(),
        iconKey: catIcon,
        baseCapacity: Number(catCapacity),
        sortOrder: Number(catSortOrder) || 10,
        isActive: catActive,
        baseFare: Number(catBaseFare),
        perKmRate: Number(catPerKm),
        minimumFare: Number(catMinFare),
      });
      setCatModalOpen(false);
      await onChanged(
        editingCatId
          ? `Type « ${catLabel.trim()} » mis à jour.`
          : `Nouveau type « ${catLabel.trim()} » ajouté.`,
      );
    } catch (err) {
      onError(formatUserError(err, 'Impossible d’enregistrer ce type de véhicule.'));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCategory = async (cat: AdminVehicleCategoryRecord) => {
    setBusy(true);
    try {
      const res = await adminDeleteVehicleCategory(cat.id);
      await onChanged(
        res.mode === 'deleted'
          ? `Type « ${cat.label} » supprimé.`
          : `Type « ${cat.label} » désactivé (utilisé par des courses ou véhicules existants).`,
      );
    } catch (err) {
      onError(formatUserError(err, 'Impossible de supprimer ce type de véhicule.'));
    } finally {
      setBusy(false);
    }
  };

  const openNewVehicle = () => {
    setEditingVehId(null);
    setVehCategoryId(activeCategories[0]?.id ?? categories[0]?.id ?? '');
    setVehPlate('');
    setVehBrand('');
    setVehModel('');
    setVehColor('');
    setVehStatus('active');
    setVehModalOpen(true);
  };

  const openEditVehicle = (veh: AdminVehicleRecord) => {
    setEditingVehId(veh.id);
    setVehCategoryId(veh.category_id);
    setVehPlate(veh.plate_number);
    setVehBrand(veh.brand);
    setVehModel(veh.model);
    setVehColor(veh.color);
    setVehStatus(veh.status);
    setVehModalOpen(true);
  };

  const handleSaveVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await adminUpsertVehicle({
        id: editingVehId,
        categoryId: vehCategoryId,
        plateNumber: vehPlate.trim().toUpperCase(),
        brand: vehBrand.trim(),
        model: vehModel.trim(),
        color: vehColor.trim(),
        status: vehStatus,
      });
      setVehModalOpen(false);
      await onChanged(
        editingVehId
          ? `Véhicule ${vehPlate.toUpperCase()} mis à jour.`
          : `Véhicule ${vehPlate.toUpperCase()} ajouté à la flotte.`,
      );
    } catch (err) {
      onError(formatUserError(err, 'Impossible d’enregistrer ce véhicule.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* SECTION 1 : TYPES DE VÉHICULES */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#0F2027]">
              Types de véhicules ({categories.length})
            </h2>
            <p className="text-xs text-[#667B83]">
              Bajaja, Taxi, Moto et tout autre type ajouté par le Super Admin avec sa grille tarifaire en Ariary.
            </p>
          </div>
          {isSuperAdmin && (
            <button
              type="button"
              onClick={openNewCategory}
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#043F46] px-4 text-xs font-semibold text-white hover:bg-[#06555F]"
            >
              <Plus className="h-4 w-4" />
              <span>Ajouter un type</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {categories.map((cat) => (
            <div
              key={cat.id}
              className={`rounded-3xl border bg-white p-5 space-y-3 ${
                cat.is_active ? 'border-[#DCE6E9]' : 'border-dashed border-[#CBD6DA] opacity-70'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#EEF6F7] text-[#043F46]">
                    <VehicleIcon iconKey={cat.icon_key} className="h-6 w-6" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-display text-base font-bold text-[#0F2027]">
                      {cat.label}
                    </p>
                    <p className="text-[11px] font-mono text-[#667B83]">
                      {cat.code} · {cat.base_capacity} place{cat.base_capacity > 1 ? 's' : ''}
                    </p>
                  </div>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                    cat.is_active
                      ? 'bg-[#E8F6EE] text-[#145C35]'
                      : 'bg-[#EEF1F3] text-[#51666F]'
                  }`}
                >
                  {cat.is_active ? 'Actif' : 'Inactif'}
                </span>
              </div>

              {cat.description && (
                <p className="text-xs text-[#51666F]">{cat.description}</p>
              )}

              <div className="grid grid-cols-3 gap-2 rounded-2xl bg-[#F4F7F8] p-2.5 text-center text-[11px]">
                <div>
                  <span className="block text-[#667B83]">Base</span>
                  <strong className="text-[#0F2027]">{formatMGA(cat.base_fare)}</strong>
                </div>
                <div>
                  <span className="block text-[#667B83]">/ km</span>
                  <strong className="text-[#0F2027]">{formatMGA(cat.per_km_rate)}</strong>
                </div>
                <div>
                  <span className="block text-[#667B83]">Minimum</span>
                  <strong className="text-[#043F46]">{formatMGA(cat.minimum_fare)}</strong>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] text-[#667B83]">
                <span>
                  {cat.vehicles_count} véhicule{cat.vehicles_count > 1 ? 's' : ''} ·{' '}
                  {cat.bookings_count} course{cat.bookings_count > 1 ? 's' : ''}
                </span>
                {isSuperAdmin && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => openEditCategory(cat)}
                      className="flex h-8 w-8 items-center justify-center rounded-full border border-[#DCE6E9] text-[#043F46] hover:bg-[#EEF6F7]"
                      aria-label={`Modifier ${cat.label}`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDeleteCategory(cat)}
                      className="flex h-8 w-8 items-center justify-center rounded-full border border-[#E5C5C1] text-[#9A2C22] hover:bg-[#FDF4F3]"
                      aria-label={`Supprimer ou désactiver ${cat.label}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* SECTION 2 : FLOTTE DE VÉHICULES */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#0F2027]">
              Flotte enregistrée ({vehicles.length})
            </h2>
            <p className="text-xs text-[#667B83]">
              Enregistrez chaque véhicule (plaque, type, marque, modèle) puis affectez-le à un chauffeur.
            </p>
          </div>
          <button
            type="button"
            disabled={activeCategories.length === 0}
            onClick={openNewVehicle}
            className="inline-flex h-10 items-center gap-1.5 rounded-full border border-[#043F46] bg-white px-4 text-xs font-semibold text-[#043F46] hover:bg-[#EEF6F7] disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            <span>Ajouter un véhicule</span>
          </button>
        </div>

        <div className="overflow-x-auto rounded-3xl border border-[#DCE6E9] bg-white">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead className="border-b border-[#EEF2F3] bg-[#F4F7F8] text-[#51666F]">
              <tr>
                <th className="px-4 py-3 font-semibold">Plaque</th>
                <th className="px-4 py-3 font-semibold">Type</th>
                <th className="px-4 py-3 font-semibold">Modèle / Couleur</th>
                <th className="px-4 py-3 font-semibold">Chauffeur assigné</th>
                <th className="px-4 py-3 font-semibold">Statut</th>
                <th className="px-4 py-3 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F3]">
              {vehicles.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-[#667B83]">
                    Aucun véhicule enregistré pour le moment.
                  </td>
                </tr>
              ) : (
                vehicles.map((veh) => (
                  <tr key={veh.id}>
                    <td className="px-4 py-3 font-mono font-bold text-[#0F2027]">
                      {veh.plate_number}
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[#043F46]">
                        <VehicleIcon iconKey={veh.category_icon} className="h-4 w-4" />
                        {veh.category_label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[#51666F]">
                      {[veh.brand, veh.model, veh.color].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td className="px-4 py-3 text-[#0F2027]">
                      {veh.driver_name || <span className="text-[#8899A1]">Disponible</span>}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          veh.status === 'active'
                            ? 'bg-[#E8F6EE] text-[#145C35]'
                            : veh.status === 'maintenance'
                              ? 'bg-[#FFF5E0] text-[#8A5A00]'
                              : 'bg-[#EEF1F3] text-[#51666F]'
                        }`}
                      >
                        {VEHICLE_STATUS_LABEL[veh.status]}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openEditVehicle(veh)}
                        className="rounded-full border border-[#DCE6E9] px-3 py-1.5 text-[11px] font-semibold text-[#043F46] hover:bg-[#F4F7F8]"
                      >
                        Modifier
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* MODAL : Ajouter / Modifier un type de véhicule */}
      {catModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2027]/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => void handleSaveCategory(e)}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#0F2027]">
                {editingCatId ? 'Modifier le type de véhicule' : 'Nouveau type de véhicule'}
              </h3>
              <button
                type="button"
                onClick={() => setCatModalOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#51666F] hover:bg-[#F4F7F8]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#51666F]">
                  Nom affiché *
                </label>
                <input
                  type="text"
                  required
                  value={catLabel}
                  onChange={(e) => {
                    setCatLabel(e.target.value);
                    if (!editingCatId) setCatCode(slugifyCode(e.target.value));
                  }}
                  placeholder="Ex. Quad, Vedette, Van VIP"
                  className="h-11 w-full rounded-xl border border-[#CBD6DA] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#51666F]">
                  Code interne *
                </label>
                <input
                  type="text"
                  required
                  value={catCode}
                  onChange={(e) => setCatCode(slugifyCode(e.target.value))}
                  placeholder="EX: QUAD"
                  className="h-11 w-full rounded-xl border border-[#CBD6DA] px-3 font-mono text-sm uppercase"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#51666F]">
                Icône
              </label>
              <div className="grid grid-cols-4 gap-2">
                {VEHICLE_ICON_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setCatIcon(opt.key)}
                    className={`flex flex-col items-center gap-1 rounded-xl border px-2 py-2 text-[10px] font-semibold transition-colors ${
                      catIcon === opt.key
                        ? 'border-[#043F46] bg-[#EEF6F7] text-[#043F46]'
                        : 'border-[#DCE6E9] text-[#51666F] hover:bg-[#F4F7F8]'
                    }`}
                  >
                    <VehicleIcon iconKey={opt.key} className="h-5 w-5" />
                    <span className="truncate max-w-full">{opt.label.split(' ')[0]}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#51666F]">
                Description courte
              </label>
              <input
                type="text"
                value={catDescription}
                onChange={(e) => setCatDescription(e.target.value)}
                placeholder="Ex. Idéal pour les plages et excursions"
                className="h-11 w-full rounded-xl border border-[#CBD6DA] px-3 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#51666F]">
                  Places
                </label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  required
                  value={catCapacity}
                  onChange={(e) => setCatCapacity(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[#CBD6DA] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#51666F]">
                  Ordre
                </label>
                <input
                  type="number"
                  min={0}
                  value={catSortOrder}
                  onChange={(e) => setCatSortOrder(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[#CBD6DA] px-3 text-sm"
                />
              </div>
              <label className="flex items-center gap-2 pt-5 text-xs font-semibold text-[#0F2027]">
                <input
                  type="checkbox"
                  checked={catActive}
                  onChange={(e) => setCatActive(e.target.checked)}
                  className="h-4 w-4 accent-[#043F46]"
                />
                <span>Actif</span>
              </label>
            </div>

            <div className="grid grid-cols-3 gap-2.5 rounded-2xl bg-[#F4F7F8] p-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#51666F]">
                  Base (Ar)
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={catBaseFare}
                  onChange={(e) => setCatBaseFare(e.target.value)}
                  className="h-10 w-full rounded-xl border border-[#CBD6DA] bg-white px-2.5 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#51666F]">
                  Par km (Ar)
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={catPerKm}
                  onChange={(e) => setCatPerKm(e.target.value)}
                  className="h-10 w-full rounded-xl border border-[#CBD6DA] bg-white px-2.5 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#51666F]">
                  Min. (Ar)
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={catMinFare}
                  onChange={(e) => setCatMinFare(e.target.value)}
                  className="h-10 w-full rounded-xl border border-[#CBD6DA] bg-white px-2.5 text-sm"
                />
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setCatModalOpen(false)}
                className="h-11 flex-1 rounded-full border border-[#DCE6E9] text-xs font-semibold text-[#51666F]"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-11 flex-1 rounded-full bg-[#043F46] text-xs font-semibold text-white hover:bg-[#06555F] disabled:opacity-50"
              >
                {busy ? 'Enregistrement…' : 'Enregistrer'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL : Ajouter / Modifier un véhicule */}
      {vehModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2027]/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => void handleSaveVehicle(e)}
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#0F2027]">
                {editingVehId ? 'Modifier le véhicule' : 'Ajouter un véhicule'}
              </h3>
              <button
                type="button"
                onClick={() => setVehModalOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#51666F] hover:bg-[#F4F7F8]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#51666F]">
                Type de véhicule *
              </label>
              <select
                required
                value={vehCategoryId}
                onChange={(e) => setVehCategoryId(e.target.value)}
                className="h-11 w-full rounded-xl border border-[#CBD6DA] bg-white px-3 text-sm"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label} {!c.is_active ? '(inactif)' : ''}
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
                required
                value={vehPlate}
                onChange={(e) => setVehPlate(e.target.value)}
                placeholder="Ex. 1234-TBA"
                className="h-11 w-full rounded-xl border border-[#CBD6DA] px-3 text-sm uppercase"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#51666F]">
                  Marque
                </label>
                <input
                  type="text"
                  value={vehBrand}
                  onChange={(e) => setVehBrand(e.target.value)}
                  placeholder="Bajaj, Toyota, Honda…"
                  className="h-11 w-full rounded-xl border border-[#CBD6DA] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#51666F]">
                  Modèle
                </label>
                <input
                  type="text"
                  value={vehModel}
                  onChange={(e) => setVehModel(e.target.value)}
                  placeholder="RE, Corolla, PCX…"
                  className="h-11 w-full rounded-xl border border-[#CBD6DA] px-3 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#51666F]">
                  Couleur
                </label>
                <input
                  type="text"
                  value={vehColor}
                  onChange={(e) => setVehColor(e.target.value)}
                  placeholder="Jaune, Blanc…"
                  className="h-11 w-full rounded-xl border border-[#CBD6DA] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#51666F]">
                  Statut
                </label>
                <select
                  value={vehStatus}
                  onChange={(e) =>
                    setVehStatus(e.target.value as AdminVehicleRecord['status'])
                  }
                  className="h-11 w-full rounded-xl border border-[#CBD6DA] bg-white px-3 text-sm"
                >
                  <option value="active">Actif</option>
                  <option value="maintenance">Maintenance</option>
                  <option value="inactive">Inactif</option>
                </select>
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setVehModalOpen(false)}
                className="h-11 flex-1 rounded-full border border-[#DCE6E9] text-xs font-semibold text-[#51666F]"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-11 flex-1 rounded-full bg-[#043F46] text-xs font-semibold text-white hover:bg-[#06555F] disabled:opacity-50"
              >
                {busy ? 'Enregistrement…' : 'Enregistrer'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
