import {useState} from 'react';
import {Pencil, Plus, Trash2, X} from 'lucide-react';
import {
  adminDeleteCustomField,
  adminUpsertCustomField,
  type CustomFieldContext,
  type CustomFieldDefinition,
  type CustomFieldTargetRole,
  type CustomFieldType,
} from '../services/api';
import {formatUserError} from '../utils/errorMessages';

interface AdminCustomFieldsPanelProps {
  fields: CustomFieldDefinition[];
  onChanged: (message: string) => Promise<void>;
  onError: (message: string) => void;
}

const FIELD_TYPE_LABELS: Record<CustomFieldType, string> = {
  text: 'Texte court',
  textarea: 'Zone de texte',
  number: 'Nombre',
  tel: 'Téléphone',
  select: 'Liste déroulante',
  checkbox: 'Case à cocher',
  date: 'Date',
};

function slugifyFieldKey(label: string) {
  let key = label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  if (/^[0-9]/.test(key)) key = `champ_${key}`;
  return key;
}

export function AdminCustomFieldsPanel({
  fields,
  onChanged,
  onError,
}: AdminCustomFieldsPanelProps) {
  const [busy, setBusy] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [targetRole, setTargetRole] = useState<CustomFieldTargetRole>('CLIENT');
  const [context, setContext] = useState<CustomFieldContext>('booking');
  const [label, setLabel] = useState('');
  const [fieldKey, setFieldKey] = useState('');
  const [placeholder, setPlaceholder] = useState('');
  const [fieldType, setFieldType] = useState<CustomFieldType>('text');
  const [optionsText, setOptionsText] = useState('');
  const [isRequired, setIsRequired] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [sortOrder, setSortOrder] = useState('1');

  const openNew = () => {
    setEditingId(null);
    setTargetRole('CLIENT');
    setContext('booking');
    setLabel('');
    setFieldKey('');
    setPlaceholder('');
    setFieldType('text');
    setOptionsText('');
    setIsRequired(false);
    setIsActive(true);
    setSortOrder(String(fields.length + 1));
    setModalOpen(true);
  };

  const openEdit = (f: CustomFieldDefinition) => {
    setEditingId(f.id);
    setTargetRole(f.target_role);
    setContext(f.context);
    setLabel(f.label);
    setFieldKey(f.field_key);
    setPlaceholder(f.placeholder ?? '');
    setFieldType(f.field_type);
    setOptionsText(Array.isArray(f.options) ? f.options.join(', ') : '');
    setIsRequired(f.is_required);
    setIsActive(f.is_active);
    setSortOrder(String(f.sort_order));
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedOptions =
      fieldType === 'select'
        ? optionsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
    if (fieldType === 'select' && parsedOptions.length < 2) {
      onError('Veuillez indiquer au moins 2 choix séparés par des virgules.');
      return;
    }

    setBusy(true);
    try {
      await adminUpsertCustomField({
        id: editingId,
        targetRole,
        context: targetRole === 'DRIVER' ? 'profile' : context,
        fieldKey: fieldKey.trim() || slugifyFieldKey(label),
        label: label.trim(),
        placeholder: placeholder.trim(),
        fieldType,
        options: parsedOptions,
        isRequired,
        isActive,
        sortOrder: Number(sortOrder) || 0,
      });
      setModalOpen(false);
      await onChanged(
        editingId
          ? `Champ « ${label.trim()} » mis à jour.`
          : `Champ « ${label.trim()} » ajouté.`,
      );
    } catch (err) {
      onError(formatUserError(err, 'Impossible d’enregistrer ce champ personnalisé.'));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (f: CustomFieldDefinition) => {
    setBusy(true);
    try {
      await adminDeleteCustomField(f.id);
      await onChanged(`Champ « ${f.label} » supprimé.`);
    } catch (err) {
      onError(formatUserError(err, 'Impossible de supprimer ce champ personnalisé.'));
    } finally {
      setBusy(false);
    }
  };

  const clientBookingFields = fields.filter(
    (f) => f.target_role === 'CLIENT' && f.context === 'booking',
  );
  const clientProfileFields = fields.filter(
    (f) => f.target_role === 'CLIENT' && f.context === 'profile',
  );
  const driverProfileFields = fields.filter((f) => f.target_role === 'DRIVER');

  const renderGroup = (title: string, subtitle: string, items: CustomFieldDefinition[]) => (
    <div className="rounded-3xl border border-[#DCE6E9] bg-white p-5 space-y-3">
      <div>
        <h3 className="font-display text-sm font-bold text-[#0F2027]">
          {title} ({items.length})
        </h3>
        <p className="text-xs text-[#667B83]">{subtitle}</p>
      </div>
      {items.length === 0 ? (
        <p className="rounded-2xl bg-[#F4F7F8] px-4 py-4 text-center text-xs text-[#667B83]">
          Aucun champ personnalisé configuré.
        </p>
      ) : (
        <div className="space-y-2">
          {items.map((f) => (
            <div
              key={f.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E6ECEE] bg-[#F9FBFC] px-4 py-3 text-xs"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-[#0F2027]">{f.label}</span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-[#043F46] ring-1 ring-[#DCE6E9]">
                    {FIELD_TYPE_LABELS[f.field_type]}
                  </span>
                  {f.is_required && (
                    <span className="rounded-full bg-[#FDF4F3] px-2 py-0.5 text-[10px] font-semibold text-[#9A2C22]">
                      Obligatoire
                    </span>
                  )}
                  {!f.is_active && (
                    <span className="rounded-full bg-[#EEF1F3] px-2 py-0.5 text-[10px] font-semibold text-[#51666F]">
                      Masqué
                    </span>
                  )}
                </div>
                <p className="mt-0.5 font-mono text-[10px] text-[#667B83]">
                  clé : {f.field_key}
                  {f.field_type === 'select' && f.options?.length
                    ? ` · choix : ${f.options.join(', ')}`
                    : ''}
                </p>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => openEdit(f)}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-[#DCE6E9] bg-white text-[#043F46] hover:bg-[#EEF6F7]"
                  aria-label={`Modifier ${f.label}`}
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDelete(f)}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-[#E5C5C1] bg-white text-[#9A2C22] hover:bg-[#FDF4F3]"
                  aria-label={`Supprimer ${f.label}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold text-[#0F2027]">
            Champs personnalisés des formulaires
          </h2>
          <p className="text-xs text-[#667B83]">
            Ajoutez librement des cases supplémentaires à remplir par les clients ou les chauffeurs.
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#043F46] px-4 text-xs font-semibold text-white hover:bg-[#06555F]"
        >
          <Plus className="h-4 w-4" />
          <span>Ajouter un champ</span>
        </button>
      </div>

      {renderGroup(
        'Formulaire de réservation Client',
        'Ex. Numéro de vol, Nom d’hôtel, Bagages volumineux, Siège enfant…',
        clientBookingFields,
      )}
      {renderGroup(
        'Profil Client',
        'Ex. Contact d’urgence, Adresse habituelle, Préférence…',
        clientProfileFields,
      )}
      {renderGroup(
        'Fiche Chauffeur',
        'Ex. Numéro de badge, Langues parlées, Zone préférée, Visite technique…',
        driverProfileFields,
      )}

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2027]/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => void handleSave(e)}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#0F2027]">
                {editingId ? 'Modifier le champ' : 'Nouveau champ personnalisé'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#51666F] hover:bg-[#F4F7F8]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#51666F]">
                  Qui doit remplir ?
                </label>
                <select
                  value={targetRole}
                  onChange={(e) => {
                    const next = e.target.value as CustomFieldTargetRole;
                    setTargetRole(next);
                    if (next === 'DRIVER') setContext('profile');
                  }}
                  className="h-11 w-full rounded-xl border border-[#CBD6DA] bg-white px-3 text-sm"
                >
                  <option value="CLIENT">Client</option>
                  <option value="DRIVER">Chauffeur</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#51666F]">
                  Emplacement
                </label>
                <select
                  value={targetRole === 'DRIVER' ? 'profile' : context}
                  disabled={targetRole === 'DRIVER'}
                  onChange={(e) => setContext(e.target.value as CustomFieldContext)}
                  className="h-11 w-full rounded-xl border border-[#CBD6DA] bg-white px-3 text-sm disabled:bg-[#F4F7F8]"
                >
                  {targetRole === 'CLIENT' && (
                    <option value="booking">Formulaire de réservation</option>
                  )}
                  <option value="profile">
                    {targetRole === 'DRIVER' ? 'Fiche chauffeur' : 'Profil client'}
                  </option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#51666F]">
                  Libellé affiché *
                </label>
                <input
                  type="text"
                  required
                  value={label}
                  onChange={(e) => {
                    setLabel(e.target.value);
                    if (!editingId) setFieldKey(slugifyFieldKey(e.target.value));
                  }}
                  placeholder="Ex. Nom d’hôtel"
                  className="h-11 w-full rounded-xl border border-[#CBD6DA] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#51666F]">
                  Type de case
                </label>
                <select
                  value={fieldType}
                  onChange={(e) => setFieldType(e.target.value as CustomFieldType)}
                  className="h-11 w-full rounded-xl border border-[#CBD6DA] bg-white px-3 text-sm"
                >
                  {(Object.keys(FIELD_TYPE_LABELS) as CustomFieldType[]).map((t) => (
                    <option key={t} value={t}>
                      {FIELD_TYPE_LABELS[t]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {fieldType === 'select' && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#51666F]">
                  Options (séparées par des virgules) *
                </label>
                <input
                  type="text"
                  required
                  value={optionsText}
                  onChange={(e) => setOptionsText(e.target.value)}
                  placeholder="Ex. Français, Anglais, Malagasy, Italien"
                  className="h-11 w-full rounded-xl border border-[#CBD6DA] px-3 text-sm"
                />
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#51666F]">
                  Texte d’aide (placeholder)
                </label>
                <input
                  type="text"
                  value={placeholder}
                  onChange={(e) => setPlaceholder(e.target.value)}
                  placeholder="Ex. Ravintsara, Royal Beach…"
                  className="h-11 w-full rounded-xl border border-[#CBD6DA] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#51666F]">
                  Ordre d’affichage
                </label>
                <input
                  type="number"
                  min={0}
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[#CBD6DA] px-3 text-sm"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-5 pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#0F2027]">
                <input
                  type="checkbox"
                  checked={isRequired}
                  onChange={(e) => setIsRequired(e.target.checked)}
                  className="h-4 w-4 accent-[#043F46]"
                />
                <span>Obligatoire</span>
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#0F2027]">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="h-4 w-4 accent-[#043F46]"
                />
                <span>Visible dans le formulaire</span>
              </label>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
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
