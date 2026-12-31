import {useEffect, useRef, useState} from 'react';
import {
  Building2,
  Camera,
  Car,
  Clock,
  Globe,
  LogOut,
  MapPin,
  Moon,
  ShieldCheck,
  Sun,
  UserCheck,
} from 'lucide-react';
import {useTheme} from '../context/ThemeContext';
import {
  isLocationSharingEnabled,
  setLocationSharingEnabled,
} from '../hooks/usePresenceLocation';
import {
  listCustomFields,
  updateOwnProfile,
  uploadAvatar,
  type CustomFieldDefinition,
  type UserContext,
} from '../services/api';
import {ROLE_LABELS} from '../services/bookingLabels';
import {LANGUAGES} from '../i18n/translations';
import type {LanguageCode} from '../types/ride';
import {CustomFieldsForm, validateCustomFields} from './CustomFieldsForm';
import {formatUserError} from '../utils/errorMessages';

export type WorkspaceTab = 'home' | 'rides' | 'driver' | 'fleet' | 'admin' | 'profile';

interface ProfileAccountViewProps {
  context: UserContext;
  lang: LanguageCode;
  onLangChange: (lang: LanguageCode) => void;
  onRefreshContext: () => Promise<void>;
  onNavigateTab: (tab: WorkspaceTab) => void;
  onSignOut: () => Promise<void>;
}

export function ProfileAccountView({
  context,
  lang,
  onLangChange,
  onRefreshContext,
  onNavigateTab,
  onSignOut,
}: ProfileAccountViewProps) {
  const {theme, setTheme} = useTheme();
  const [shareLocation, setShareLocation] = useState(() => isLocationSharingEnabled());
  const {profile} = context;
  const [firstName, setFirstName] = useState(profile.first_name || '');
  const [lastName, setLastName] = useState(profile.last_name || '');
  const [phone, setPhone] = useState(profile.phone || '');
  const [customFields, setCustomFields] = useState<CustomFieldDefinition[]>([]);
  const [customValues, setCustomValues] = useState<Record<string, unknown>>(
    profile.custom_data ?? {},
  );
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<{type: 'ok' | 'err'; text: string} | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const roleTarget = context.role === 'DRIVER' ? 'DRIVER' : 'CLIENT';
    let cancelled = false;
    void listCustomFields(roleTarget, 'profile').then((defs) => {
      if (!cancelled) setCustomFields(defs);
    });
    return () => {
      cancelled = true;
    };
  }, [context.role]);

  useEffect(() => {
    setCustomValues(profile.custom_data ?? {});
  }, [profile.custom_data]);

  const initials =
    `${profile.first_name?.[0] || ''}${profile.last_name?.[0] || ''}`.toUpperCase() ||
    profile.email?.[0]?.toUpperCase() ||
    'N';

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    const customErr = validateCustomFields(customFields, customValues);
    if (customErr) {
      setMessage({type: 'err', text: customErr});
      return;
    }
    setSaving(true);
    try {
      await updateOwnProfile({
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        phone: phone.trim() || null,
        custom_data: customValues,
      });
      await onRefreshContext();
      setMessage({type: 'ok', text: 'Profil mis à jour avec succès.'});
    } catch (err) {
      setMessage({
        type: 'err',
        text: formatUserError(err, 'Impossible d’enregistrer vos modifications pour le moment.'),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMessage(null);
    setUploading(true);
    try {
      await uploadAvatar(file);
      await onRefreshContext();
      setMessage({type: 'ok', text: 'Photo de profil mise à jour.'});
    } catch (err) {
      setMessage({
        type: 'err',
        text: formatUserError(
          err,
          'Impossible de téléverser cette image (JPG, PNG ou WebP, 2 Mo max).',
          'upload',
        ),
      });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const isDriverOnly = context.role === 'DRIVER';
  const isAdmin = context.is_admin;

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5">
      <div className="rounded-3xl border border-[#DCE6E9] bg-white p-6">
        <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
          <div className="relative shrink-0">
            {profile.avatar_url ? (
              <img
                src={profile.avatar_url}
                alt={`${profile.first_name} ${profile.last_name}`}
                className="h-20 w-20 rounded-full object-cover ring-2 ring-[#DCE6E9]"
              />
            ) : (
              <div className="flex h-20 w-20 items-center justify-center rounded-full bg-[#043F46] font-display text-2xl font-bold text-white">
                {initials}
              </div>
            )}
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              aria-label="Changer la photo de profil"
              className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-[#0E7C94] text-white shadow-sm hover:bg-[#043F46] disabled:opacity-50"
            >
              <Camera className="h-4 w-4" />
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
            />
          </div>

          <div className="min-w-0 flex-1">
            <h1 className="truncate font-display text-xl font-bold text-[#0F2027]">
              {profile.first_name} {profile.last_name}
            </h1>
            <p className="truncate text-sm text-[#51666F]">{profile.email}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-semibold">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#EEF6F7] px-3 py-1 text-[#043F46]">
                <UserCheck className="h-3.5 w-3.5" />
                {ROLE_LABELS[context.role]}
              </span>
              {profile.status === 'deactivated' && (
                <span className="rounded-full bg-[#FDECEB] px-3 py-1 text-[#9A2C22]">
                  Compte désactivé
                </span>
              )}
              {isDriverOnly && (
                <span className="rounded-full bg-[#E8F6EE] px-3 py-1 text-[#145C35]">
                  {context.driver_verified ? 'Chauffeur vérifié' : 'En attente de validation'}
                </span>
              )}
            </div>
          </div>
        </div>
        <p className="mt-3 text-[11px] text-[#667B83]">
          Photo de profil : JPG, PNG ou WebP, 2 Mo maximum.
        </p>
      </div>

      {/* Formulaire coordonnées + champs personnalisés configurés par Super Admin */}
      <form
        onSubmit={(e) => void handleSave(e)}
        className="space-y-4 rounded-3xl border border-[#DCE6E9] bg-white p-6"
      >
        <h2 className="font-display text-base font-bold text-[#0F2027]">
          Informations personnelles
        </h2>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#51666F]">
              Prénom
            </label>
            <input
              type="text"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              className="h-12 w-full rounded-2xl border border-[#CBD6DA] px-4 text-base text-[#0F2027] focus:border-[#043F46] focus:outline-none focus:ring-2 focus:ring-[#043F46]/15"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#51666F]">
              Nom
            </label>
            <input
              type="text"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              className="h-12 w-full rounded-2xl border border-[#CBD6DA] px-4 text-base text-[#0F2027] focus:border-[#043F46] focus:outline-none focus:ring-2 focus:ring-[#043F46]/15"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-[#51666F]">
            Téléphone
          </label>
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+261 34 ..."
            className="h-12 w-full rounded-2xl border border-[#CBD6DA] px-4 text-base text-[#0F2027] focus:border-[#043F46] focus:outline-none focus:ring-2 focus:ring-[#043F46]/15"
          />
        </div>

        {!isAdmin && customFields.length > 0 && (
          <div className="space-y-3 border-t border-[#EEF2F3] pt-4">
            <h3 className="text-xs font-bold uppercase tracking-wide text-[#51666F]">
              Informations complémentaires
            </h3>
            <CustomFieldsForm
              fields={customFields}
              values={customValues}
              onChange={(key, value) =>
                setCustomValues((prev) => ({...prev, [key]: value}))
              }
            />
          </div>
        )}

        {message && (
          <p
            role={message.type === 'err' ? 'alert' : 'status'}
            className={`rounded-xl px-4 py-2.5 text-xs font-medium ${
              message.type === 'err'
                ? 'bg-[#FDF4F3] text-[#9F2E24]'
                : 'bg-[#E8F6EE] text-[#145C35]'
            }`}
          >
            {message.text}
          </p>
        )}

        <button
          type="submit"
          disabled={saving || uploading}
          className="flex h-12 w-full items-center justify-center rounded-full bg-[#043F46] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#06555F] disabled:opacity-60 sm:w-auto"
        >
          {saving ? 'Enregistrement…' : 'Enregistrer les modifications'}
        </button>
      </form>

      {/* Raccourcis strictement liés au rôle — aucun lien "Devenir chauffeur" pour les clients */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {context.role === 'CLIENT' && (
          <button
            type="button"
            onClick={() => onNavigateTab('rides')}
            className="flex items-center gap-3 rounded-3xl border border-[#DCE6E9] bg-white p-5 text-left transition-colors hover:border-[#043F46]/40 hover:bg-[#F4F7F8]"
          >
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#EEF6F7] text-[#043F46]">
              <Clock className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-[#0F2027]">Mes courses</p>
              <p className="text-xs text-[#51666F]">
                Suivi en direct, paiements et historique
              </p>
            </div>
          </button>
        )}

        {isDriverOnly && (
          <button
            type="button"
            onClick={() => onNavigateTab('driver')}
            className="flex items-center gap-3 rounded-3xl border border-[#DCE6E9] bg-white p-5 text-left transition-colors hover:border-[#043F46]/40 hover:bg-[#F4F7F8]"
          >
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#0F2027] text-white">
              <Car className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-[#0F2027]">Cockpit chauffeur</p>
              <p className="text-xs text-[#51666F]">
                Disponibilité, courses attribuées et revenus
              </p>
            </div>
          </button>
        )}

        {context.role === 'FLEET_MANAGER' && (
          <button
            type="button"
            onClick={() => onNavigateTab('fleet')}
            className="flex items-center gap-3 rounded-3xl border border-[#DCE6E9] bg-white p-5 text-left transition-colors hover:border-[#0B3138]/40 hover:bg-[#F4F7F8]"
          >
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#0B3138] text-white">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-[#0F2027]">Ma flotte</p>
              <p className="text-xs text-[#51666F]">
                Clé permanente, chauffeurs liés, revenus et carte GPS
              </p>
            </div>
          </button>
        )}

        {isAdmin && (
          <button
            type="button"
            onClick={() => onNavigateTab('admin')}
            className="flex items-center gap-3 rounded-3xl border border-[#DCE6E9] bg-white p-5 text-left transition-colors hover:border-[#043F46]/40 hover:bg-[#F4F7F8]"
          >
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#043F46] text-white">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-[#0F2027]">Administration</p>
              <p className="text-xs text-[#51666F]">
                Utilisateurs, chauffeurs, types de véhicules et formulaires
              </p>
            </div>
          </button>
        )}
      </div>

      {/* Préférences d'affichage, localisation & déconnexion */}
      <div className="space-y-4 rounded-3xl border border-[#DCE6E9] bg-white p-6">
        <h2 className="font-display text-base font-bold text-[#0F2027]">
          Préférences
        </h2>

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EEF2F3] pb-4">
          <div className="flex items-center gap-2 text-sm font-medium text-[#0F2027]">
            {theme === 'dark' ? (
              <Moon className="h-4 w-4 text-[#5ED1E5]" />
            ) : (
              <Sun className="h-4 w-4 text-amber-500" />
            )}
            <span>Thème d’affichage</span>
          </div>
          <div className="inline-flex rounded-full border border-[#DCE6E9] bg-[#F4F7F8] p-1">
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                theme === 'light'
                  ? 'bg-[#043F46] text-white'
                  : 'text-[#51666F] hover:text-[#0F2027]'
              }`}
            >
              <Sun className="h-3.5 w-3.5" />
              Clair
            </button>
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                theme === 'dark'
                  ? 'bg-[#0E7C94] text-white'
                  : 'text-[#51666F] hover:text-[#0F2027]'
              }`}
            >
              <Moon className="h-3.5 w-3.5" />
              Sombre
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EEF2F3] pb-4">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-2 text-sm font-medium text-[#0F2027]">
              <MapPin className="h-4 w-4 text-[#0E7C94]" />
              Partage GPS en direct
            </p>
            <p className="mt-0.5 text-xs text-[#667B83]">
              Permet le suivi temps réel de votre position pendant l’utilisation de nosyRide.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={shareLocation}
            onClick={() => {
              const next = !shareLocation;
              setShareLocation(next);
              setLocationSharingEnabled(next);
            }}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
              shareLocation ? 'bg-[#0E7C94]' : 'bg-[#CBD6DA]'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                shareLocation ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <label className="inline-flex items-center gap-2 text-sm font-medium text-[#0F2027]">
            <Globe className="h-4 w-4 text-[#0E7C94]" />
            <span>Langue</span>
            <select
              value={lang}
              onChange={(e) => onLangChange(e.target.value as LanguageCode)}
              className="ml-2 rounded-xl border border-[#CBD6DA] bg-white px-3 py-2 text-sm font-semibold text-[#043F46] focus:border-[#043F46] focus:outline-none"
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.nativeName}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-[#D4A09B] bg-white px-5 text-sm font-semibold text-[#9A2C22] transition-colors hover:bg-[#FDF4F3]"
          >
            <LogOut className="h-4 w-4" />
            <span>Déconnexion</span>
          </button>
        </div>
      </div>
    </div>
  );
}
