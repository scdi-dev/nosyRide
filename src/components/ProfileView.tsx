import {useState} from 'react';
import {Check, Layers, ShieldCheck} from 'lucide-react';
import type {City, PaymentMethod, UserProfile} from '../types/ride';
import {PAYMENT_LABELS} from '../services/format';
import {PWAInstallButton} from './PWAInstallButton';

interface ProfileViewProps {
  cities: City[];
  profile: UserProfile;
  onUpdateProfile: (profile: UserProfile) => void;
}

const PAYMENT_OPTIONS: PaymentMethod[] = [
  'cash',
  'mvola',
  'orange_money',
  'airtel_money',
];

export function ProfileView({
  cities,
  profile,
  onUpdateProfile,
}: ProfileViewProps) {
  const [fullName, setFullName] = useState(profile.fullName);
  const [phone, setPhone] = useState(profile.phone);
  const [savedToast, setSavedToast] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateProfile({
      ...profile,
      fullName: fullName.trim() || 'Voyageur nosyRide',
      phone: phone.trim(),
    });
    setSavedToast(true);
    window.setTimeout(() => setSavedToast(false), 2200);
  };

  return (
    <section className="mx-auto w-full max-w-3xl space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#0F2027]">
          Profil &amp; application
        </h1>
        <p className="mt-1 text-sm text-[#51666F]">
          Préférences personnelles, paiement et installation mobile
        </p>
      </div>

      {/* Installation PWA */}
      <PWAInstallButton variant="card" />

      {/* Informations passager */}
      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-3xl border border-[#DCE6E9] bg-white p-5"
      >
        <div className="flex items-center gap-3.5">
          <img
            src="/assets/aistudio/nosyr_bba84a26.jpg"
            alt="Logo nosyRide"
            referrerPolicy="no-referrer"
            className="h-14 w-14 rounded-2xl border border-[#E5ECEE] bg-white object-contain p-1"
          />
          <div>
            <h2 className="font-display text-base font-semibold text-[#0F2027]">
              Coordonnées passager
            </h2>
            <p className="text-xs text-[#51666F]">
              Stockées uniquement sur cet appareil
            </p>
          </div>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#51666F]">
              Nom affiché
            </label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              maxLength={60}
              className="min-h-[46px] w-full rounded-xl border border-[#DCE6E9] bg-[#F4F7F8] px-3.5 text-sm text-[#0F2027] focus:border-[#0E7C94] focus:bg-white focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#51666F]">
              Numéro de téléphone
            </label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              maxLength={24}
              className="min-h-[46px] w-full rounded-xl border border-[#DCE6E9] bg-[#F4F7F8] px-3.5 text-sm text-[#0F2027] tabular-nums focus:border-[#0E7C94] focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#51666F]">
              Ville par défaut
            </label>
            <select
              value={profile.defaultCityId}
              onChange={(e) =>
                onUpdateProfile({
                  ...profile,
                  defaultCityId: e.target.value as City['id'],
                })
              }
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
              Paiement habituel
            </label>
            <select
              value={profile.defaultPayment}
              onChange={(e) =>
                onUpdateProfile({
                  ...profile,
                  defaultPayment: e.target.value as PaymentMethod,
                })
              }
              className="min-h-[46px] w-full rounded-xl border border-[#DCE6E9] bg-[#F4F7F8] px-3.5 text-sm text-[#0F2027] focus:border-[#0E7C94] focus:bg-white focus:outline-none"
            >
              {PAYMENT_OPTIONS.map((method) => (
                <option key={method} value={method}>
                  {PAYMENT_LABELS[method]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-[#ECF1F3] pt-3.5">
          <div>
            <p className="text-sm font-medium text-[#0F2027]">Retour haptique tactile</p>
            <p className="text-xs text-[#51666F]">
              Vibration légère lors des confirmations mobiles
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={profile.hapticsEnabled}
            onClick={() =>
              onUpdateProfile({
                ...profile,
                hapticsEnabled: !profile.hapticsEnabled,
              })
            }
            className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${
              profile.hapticsEnabled ? 'bg-[#0E7C94]' : 'bg-[#CBD6DA]'
            }`}
          >
            <span
              className={`absolute top-1 left-1 h-6 w-6 rounded-full bg-white shadow-sm transition-transform ${
                profile.hapticsEnabled ? 'translate-x-6' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <div className="flex items-center justify-between gap-3 pt-1">
          <span className="text-xs font-medium text-[#4E7A55]">
            {savedToast ? (
              <span className="inline-flex items-center gap-1">
                <Check className="h-3.5 w-3.5" /> Préférences enregistrées
              </span>
            ) : (
              ''
            )}
          </span>
          <button
            type="submit"
            className="min-h-[44px] rounded-xl bg-[#0F2027] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#1C323B]"
          >
            Enregistrer
          </button>
        </div>
      </form>

      {/* Architecture prête pour la suite */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-[#DCE6E9] bg-white p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#0F2027]">
            <ShieldCheck className="h-4 w-4 text-[#0E7C94]" />
            <span>API sécurisée côté serveur</span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-[#51666F]">
            Les appels sont isolés dans <span className="font-medium text-[#0F2027]">src/services/</span> et passent par le backend Node/Express pour protéger vos futures clés privées.
          </p>
        </div>
        <div className="rounded-2xl border border-[#DCE6E9] bg-white p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#0F2027]">
            <Layers className="h-4 w-4 text-[#4E7A55]" />
            <span>Prêt pour Capacitor</span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-[#51666F]">
            La configuration <span className="font-medium text-[#0F2027]">capacitor.config.ts</span> et l’abstraction de stockage/GPS facilitent l’empaquetage Android et iOS.
          </p>
        </div>
      </div>
    </section>
  );
}
