import {useEffect, useState} from 'react';
import {
  ArrowLeft,
  Building2,
  CarFront,
  CheckCircle2,
  ChevronLeft,
  Eye,
  EyeOff,
  Globe,
  Info,
  KeyRound,
  Moon,
  Sun,
  UserRound,
  X,
} from 'lucide-react';
import type {LanguageCode} from '../types/ride';
import {LANGUAGES, type TranslationDict} from '../i18n/translations';
import {
  listSignupRoles,
  listVehicleCategories,
  type SignupRoleCode,
  type SignupRoleOption,
  type VehicleCategory,
} from '../services/api';
import {useTheme} from '../context/ThemeContext';
import {PWAInstallButton} from './PWAInstallButton';

interface AuthViewProps {
  t: TranslationDict;
  lang: LanguageCode;
  enabledLanguages?: Record<LanguageCode, boolean>;
  onLangChange: (lang: LanguageCode) => void;
  onSignIn: (email: string, password: string) => Promise<{error: string | null}>;
  onSignUp: (payload: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    password: string;
    accountType?: SignupRoleCode;
    licenseNumber?: string;
    desiredVehicleType?: string;
    desiredPlateNumber?: string;
    fleetKey?: string;
    companyName?: string;
  }) => Promise<{error: string | null; needsEmailConfirmation?: boolean}>;
  onResetPassword?: (email: string) => Promise<{error: string | null}>;
  recoveryMode?: boolean;
  onUpdatePassword?: (newPassword: string) => Promise<{error: string | null}>;
  authError?: string | null;
  configured?: boolean;
}

const LANG_BADGE: Record<LanguageCode, string> = {
  fr: 'FR',
  en: 'EN',
  mg: 'MG',
  de: 'DE',
  ar: 'AR',
  it: 'IT',
  ru: 'RU',
  zh: 'ZH',
};

function LangFlag({code}: {code: LanguageCode}) {
  if (code === 'fr') {
    return (
      <span
        className="inline-flex h-3 w-[18px] overflow-hidden rounded-[2px] border border-[#DCE6E9] shrink-0"
        aria-hidden="true"
      >
        <span className="h-full w-1/3 bg-[#002654]" />
        <span className="h-full w-1/3 bg-white" />
        <span className="h-full w-1/3 bg-[#CE1126]" />
      </span>
    );
  }
  if (code === 'mg') {
    return (
      <span
        className="inline-flex h-3 w-[18px] overflow-hidden rounded-[2px] border border-[#DCE6E9] shrink-0"
        aria-hidden="true"
      >
        <span className="h-full w-1/3 bg-white" />
        <span className="flex h-full w-2/3 flex-col">
          <span className="h-1/2 w-full bg-[#FC3D32]" />
          <span className="h-1/2 w-full bg-[#007E3A]" />
        </span>
      </span>
    );
  }
  if (code === 'it') {
    return (
      <span
        className="inline-flex h-3 w-[18px] overflow-hidden rounded-[2px] border border-[#DCE6E9] shrink-0"
        aria-hidden="true"
      >
        <span className="h-full w-1/3 bg-[#009246]" />
        <span className="h-full w-1/3 bg-white" />
        <span className="h-full w-1/3 bg-[#CE2B37]" />
      </span>
    );
  }
  if (code === 'de') {
    return (
      <span
        className="inline-flex h-3 w-[18px] flex-col overflow-hidden rounded-[2px] border border-[#DCE6E9] shrink-0"
        aria-hidden="true"
      >
        <span className="h-1/3 w-full bg-[#000000]" />
        <span className="h-1/3 w-full bg-[#DD0000]" />
        <span className="h-1/3 w-full bg-[#FFCE00]" />
      </span>
    );
  }
  return null;
}

export function AuthView({
  t,
  lang,
  enabledLanguages,
  onLangChange,
  onSignIn,
  onSignUp,
  onResetPassword,
  recoveryMode = false,
  onUpdatePassword,
  authError = null,
  configured = true,
}: AuthViewProps) {
  const [mode, setMode] = useState<'welcome' | 'signin' | 'signup' | 'forgot'>('welcome');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotSent, setForgotSent] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('+261 34 ');
  const [signupPassword, setSignupPassword] = useState('');
  const [showSignupPassword, setShowSignupPassword] = useState(false);

  const [signupRoles, setSignupRoles] = useState<SignupRoleOption[]>([
    {code: 'CLIENT', label: 'Client'},
    {code: 'DRIVER', label: 'Chauffeur'},
    {code: 'FLEET_MANAGER', label: 'Gestionnaire de flotte'},
  ]);
  const [accountType, setAccountType] = useState<SignupRoleCode>('CLIENT');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [vehicleCategories, setVehicleCategories] = useState<VehicleCategory[]>([]);
  const [desiredVehicleType, setDesiredVehicleType] = useState('');
  const [desiredPlateNumber, setDesiredPlateNumber] = useState('');
  const {isDark, toggleTheme} = useTheme();
  const [driverLinkMode, setDriverLinkMode] = useState<'independent' | 'fleet'>('independent');
  const [fleetKey, setFleetKey] = useState('');
  const [companyName, setCompanyName] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (mode !== 'signup' || !configured) return;
    let cancelled = false;
    void Promise.all([
      listSignupRoles(),
      listVehicleCategories().catch(() => [] as VehicleCategory[]),
    ]).then(([roles, categories]) => {
      if (cancelled) return;
      // Double filtre de sécurité : ADMIN et SUPER_ADMIN ne s'affichent jamais à l'inscription
      const publicRoles = roles.filter(
        (r) =>
          (r.code as string) !== 'ADMIN' && (r.code as string) !== 'SUPER_ADMIN',
      );
      if (publicRoles.length > 0) {
        setSignupRoles(publicRoles);
        setAccountType((prev) =>
          publicRoles.some((r) => r.code === prev) ? prev : publicRoles[0].code,
        );
      }
      setVehicleCategories(categories);
    });
    return () => {
      cancelled = true;
    };
  }, [mode, configured]);

  const visibleLanguages = enabledLanguages
    ? LANGUAGES.filter((l) => enabledLanguages[l.code] !== false)
    : LANGUAGES;

  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const cleanEmail = identifier.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Veuillez saisir une adresse e-mail valide.');
      return;
    }
    if (password.length < 6) {
      setError('Veuillez saisir votre mot de passe (6 caractères minimum).');
      return;
    }
    setSubmitting(true);
    try {
      const res = await onSignIn(cleanEmail, password);
      if (res.error) {
        setError(res.error);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const cleanEmail = email.trim().toLowerCase();
    if (firstName.trim().length < 2) {
      setError('Veuillez saisir votre prénom.');
      return;
    }
    if (lastName.trim().length < 2) {
      setError('Veuillez saisir votre nom.');
      return;
    }
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Veuillez saisir une adresse e-mail valide.');
      return;
    }
    if (signupPassword.length < 6) {
      setError('Le mot de passe doit contenir au moins 6 caractères.');
      return;
    }
    if (accountType === 'DRIVER' && licenseNumber.trim().length < 3) {
      setError('Veuillez saisir votre numéro de permis de conduire.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await onSignUp({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: cleanEmail,
        phone: phone.trim(),
        password: signupPassword,
        accountType,
        ...(accountType === 'DRIVER'
          ? {
              licenseNumber: licenseNumber.trim(),
              desiredVehicleType: desiredVehicleType.trim() || undefined,
              desiredPlateNumber: desiredPlateNumber.trim().toUpperCase() || undefined,
              fleetKey:
                driverLinkMode === 'fleet'
                  ? fleetKey.trim().toUpperCase() || undefined
                  : undefined,
            }
          : accountType === 'FLEET_MANAGER'
            ? {
                companyName: companyName.trim() || undefined,
              }
            : {}),
      });
      if (res.error) {
        setError(res.error);
      } else if (res.needsEmailConfirmation) {
        setNotice(
          accountType === 'DRIVER'
            ? 'Compte chauffeur créé ! Vérifiez votre boîte e-mail pour confirmer votre inscription. Votre compte sera ensuite validé par l’administration.'
            : accountType === 'FLEET_MANAGER'
              ? 'Compte gestionnaire de flotte créé ! Vérifiez votre boîte e-mail pour confirmer votre inscription et récupérer votre clé unique.'
              : 'Compte client créé ! Vérifiez votre boîte e-mail pour confirmer votre inscription avant de vous connecter.',
        );
        setIdentifier(cleanEmail);
        setPassword('');
        setMode('signin');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const openForgotPage = () => {
    setError(null);
    setNotice(null);
    setForgotSent(false);
    setForgotEmail(identifier.trim());
    setMode('forgot');
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanEmail = forgotEmail.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Veuillez saisir une adresse e-mail valide.');
      return;
    }
    if (!onResetPassword) {
      setError('Le service de réinitialisation est indisponible.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await onResetPassword(cleanEmail);
      if (res.error) {
        setError(res.error);
      } else {
        setForgotEmail(cleanEmail);
        setForgotSent(true);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdatePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword.length < 6) {
      setError('Le mot de passe doit contenir au moins 6 caractères.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('Les deux mots de passe ne correspondent pas.');
      return;
    }
    if (!onUpdatePassword) return;
    setSubmitting(true);
    try {
      const res = await onUpdatePassword(newPassword);
      if (res.error) {
        setError(res.error);
      } else {
        setNewPassword('');
        setConfirmNewPassword('');
        setNotice('Votre mot de passe a été mis à jour avec succès.');
        setMode('signin');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const configWarningBanner = !configured ? (
    <div
      role="alert"
      className="mb-3 rounded-2xl border border-[#E6B24C]/50 bg-[#FFF9EB] px-4 py-3 text-xs leading-relaxed text-[#6E4D08]"
    >
      {authError ? (
        authError
      ) : (
        <>
          Supabase n’est pas encore configuré. Renseignez{' '}
          <span className="font-mono font-semibold">SUPABASE_URL</span> et{' '}
          <span className="font-mono font-semibold">SUPABASE_PUBLISHABLE_KEY</span> dans les
          variables d’environnement pour activer la connexion.
        </>
      )}
    </div>
  ) : null;

  const renderSignInForm = (showBackOnMobile: boolean) => (
    <form onSubmit={(e) => void handleSignInSubmit(e)} className="space-y-3.5" noValidate>
      {showBackOnMobile && (
        <div className="flex items-center pb-1 md:hidden">
          <button
            type="button"
            onClick={() => {
              setMode('welcome');
              setError(null);
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-medium text-[#043F46]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{t.common.close}</span>
          </button>
        </div>
      )}

      <div className="flex items-end justify-center gap-1 pb-2">
        <h2 className="pb-1.5 font-display text-xl font-semibold tracking-tight text-[#0F2027]">
          {t.auth.logInto}
        </h2>
        <img
          src="/assets/aistudio/nosyr_bba84a26.jpg"
          alt="nosyRide"
          referrerPolicy="no-referrer"
          className="h-16 w-16 shrink-0 object-contain"
        />
      </div>

      {configWarningBanner}

      {notice && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl bg-[#EEF8F2] px-4 py-2.5 text-xs font-medium text-[#155C34]"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <div>
        <label htmlFor="auth-identifier" className="sr-only">
          {t.auth.email}
        </label>
        <input
          id="auth-identifier"
          type="email"
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          placeholder={t.auth.email}
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="next"
          className="h-[54px] w-full rounded-2xl border border-[#CBD6DA] bg-white px-4 text-base text-[#0F2027] placeholder:text-[#667B83] transition-colors focus:border-[#043F46] focus:outline-none focus:ring-2 focus:ring-[#043F46]/15"
        />
      </div>

      <div className="relative">
        <label htmlFor="auth-password" className="sr-only">
          {t.auth.passwordPlaceholder}
        </label>
        <input
          id="auth-password"
          type={showPassword ? 'text' : 'password'}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={t.auth.passwordPlaceholder}
          autoComplete="current-password"
          enterKeyHint="go"
          className="h-[54px] w-full rounded-2xl border border-[#CBD6DA] bg-white px-4 pe-12 text-base text-[#0F2027] placeholder:text-[#667B83] transition-colors focus:border-[#043F46] focus:outline-none focus:ring-2 focus:ring-[#043F46]/15"
        />
        <button
          type="button"
          onClick={() => setShowPassword((v) => !v)}
          aria-label={showPassword ? 'Masquer' : 'Afficher'}
          className="absolute end-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-[#667B83] transition-colors hover:bg-[#F2F5F6] hover:text-[#0F2027]"
        >
          {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>

      {(error || authError) && (
        <p
          role="alert"
          className="rounded-xl bg-[#FDF4F3] px-4 py-2.5 text-xs font-medium text-[#9F2E24]"
        >
          {error || authError}
        </p>
      )}

      <div className="pt-1">
        <button
          type="submit"
          disabled={submitting}
          className="flex h-[52px] w-full items-center justify-center rounded-full bg-[#043F46] px-6 text-[15px] font-semibold text-white transition-colors hover:bg-[#06555F] active:scale-[0.99] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#043F46] focus-visible:ring-offset-2"
        >
          {submitting ? 'Connexion…' : t.auth.signInBtn}
        </button>
      </div>

      <div className="flex flex-col items-center pt-1">
        <button
          type="button"
          onClick={openForgotPage}
          className="min-h-[36px] text-sm font-semibold text-[#0F2027] transition-colors hover:text-[#043F46]"
        >
          {t.auth.forgotPassword}
        </button>
      </div>

      <div className="pt-7">
        <button
          type="button"
          onClick={() => {
            setMode('signup');
            setError(null);
            setNotice(null);
          }}
          className="flex h-[52px] w-full items-center justify-center rounded-full border-[1.5px] border-[#043F46] bg-white px-6 text-[15px] font-semibold text-[#043F46] transition-colors hover:bg-[#EEF6F7] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#043F46] focus-visible:ring-offset-2"
        >
          {t.auth.createAccountBtn}
        </button>
      </div>
    </form>
  );

  const renderSignUpForm = () => (
    <form onSubmit={(e) => void handleSignUpSubmit(e)} className="space-y-3.5" noValidate>
      <div className="flex items-center justify-between gap-2 pb-1">
        <h2 className="font-display text-xl font-bold text-[#0F2027]">
          {t.auth.createAccountBtn}
        </h2>
        <button
          type="button"
          onClick={() => {
            setMode('welcome');
            setError(null);
          }}
          className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-[#043F46] hover:text-[#0E7C94]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>{t.auth.backToSignIn}</span>
        </button>
      </div>

      {configWarningBanner}

      {/* Sélecteur de type de compte : Client / Chauffeur / Gestionnaire de flotte (jamais Admin / Super Admin) */}
      <fieldset className="space-y-1.5">
        <legend className="text-xs font-semibold text-[#354A52]">
          Type de compte
        </legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {signupRoles.map((roleOpt) => {
            const isSelected = accountType === roleOpt.code;
            const isDriver = roleOpt.code === 'DRIVER';
            const isFleet = roleOpt.code === 'FLEET_MANAGER';
            return (
              <button
                key={roleOpt.code}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => {
                  setAccountType(roleOpt.code);
                  setError(null);
                }}
                className={`flex flex-row items-center gap-3 rounded-2xl border p-3 text-left transition-colors sm:flex-col sm:items-start sm:gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#043F46] ${
                  isSelected
                    ? isDriver
                      ? 'border-[#0F2027] bg-[#0F2027] text-white'
                      : isFleet
                        ? 'border-[#0B3138] bg-[#0B3138] text-white'
                        : 'border-[#043F46] bg-[#EEF6F7] text-[#043F46]'
                    : 'border-[#CBD6DA] bg-white text-[#0F2027] hover:border-[#043F46]/50'
                }`}
              >
                <div className="flex shrink-0 items-center justify-between gap-2 sm:w-full">
                  {isDriver ? (
                    <CarFront
                      className={`h-5 w-5 shrink-0 ${isSelected ? 'text-[#5ED1E5]' : 'text-[#51666F]'}`}
                    />
                  ) : isFleet ? (
                    <Building2
                      className={`h-5 w-5 shrink-0 ${isSelected ? 'text-[#5ED1E5]' : 'text-[#51666F]'}`}
                    />
                  ) : (
                    <UserRound
                      className={`h-5 w-5 shrink-0 ${isSelected ? 'text-[#043F46]' : 'text-[#51666F]'}`}
                    />
                  )}
                  <span
                    className={`hidden h-3.5 w-3.5 rounded-full border sm:block ${
                      isSelected
                        ? isDriver || isFleet
                          ? 'border-[#5ED1E5] bg-[#5ED1E5]'
                          : 'border-[#043F46] bg-[#043F46]'
                        : 'border-[#CBD6DA] bg-white'
                    }`}
                    aria-hidden="true"
                  />
                </div>
                <div className="min-w-0">
                  <span className="block text-xs font-bold leading-tight">
                    {isFleet ? 'Flotte' : roleOpt.label}
                  </span>
                  <span
                    className={`mt-0.5 block text-[10px] leading-snug ${
                      isSelected
                        ? isDriver || isFleet
                          ? 'text-slate-300'
                          : 'text-[#354A52]'
                        : 'text-[#667B83]'
                    }`}
                  >
                    {isDriver
                      ? 'Assurer des courses'
                      : isFleet
                        ? 'Gérer des chauffeurs'
                        : 'Réserver un trajet'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="grid grid-cols-2 gap-2.5">
        <input
          type="text"
          value={firstName}
          onChange={(e) => setFirstName(e.target.value)}
          placeholder="Prénom"
          autoComplete="given-name"
          enterKeyHint="next"
          maxLength={40}
          required
          className="h-[52px] w-full rounded-2xl border border-[#CBD6DA] bg-white px-4 text-base placeholder:text-[#667B83] focus:border-[#043F46] focus:outline-none focus:ring-2 focus:ring-[#043F46]/15"
        />
        <input
          type="text"
          value={lastName}
          onChange={(e) => setLastName(e.target.value)}
          placeholder="Nom"
          autoComplete="family-name"
          enterKeyHint="next"
          maxLength={40}
          required
          className="h-[52px] w-full rounded-2xl border border-[#CBD6DA] bg-white px-4 text-base placeholder:text-[#667B83] focus:border-[#043F46] focus:outline-none focus:ring-2 focus:ring-[#043F46]/15"
        />
      </div>

      <input
        type="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder={t.auth.email}
        autoComplete="email"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="next"
        required
        className="h-[52px] w-full rounded-2xl border border-[#CBD6DA] bg-white px-4 text-base placeholder:text-[#667B83] focus:border-[#043F46] focus:outline-none focus:ring-2 focus:ring-[#043F46]/15"
      />

      <input
        type="tel"
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        placeholder={t.auth.phone}
        autoComplete="tel"
        enterKeyHint="next"
        maxLength={24}
        className="h-[52px] w-full rounded-2xl border border-[#CBD6DA] bg-white px-4 text-base tabular-nums placeholder:text-[#667B83] focus:border-[#043F46] focus:outline-none focus:ring-2 focus:ring-[#043F46]/15"
      />

      <div className="relative">
        <input
          type={showSignupPassword ? 'text' : 'password'}
          value={signupPassword}
          onChange={(e) => setSignupPassword(e.target.value)}
          placeholder="Mot de passe (6 car. min.)"
          autoComplete="new-password"
          enterKeyHint="go"
          required
          className="h-[52px] w-full rounded-2xl border border-[#CBD6DA] bg-white px-4 pe-12 text-base placeholder:text-[#667B83] focus:border-[#043F46] focus:outline-none focus:ring-2 focus:ring-[#043F46]/15"
        />
        <button
          type="button"
          onClick={() => setShowSignupPassword((v) => !v)}
          aria-label={showSignupPassword ? 'Masquer' : 'Afficher'}
          className="absolute end-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-[#667B83] transition-colors hover:bg-[#F2F5F6] hover:text-[#0F2027]"
        >
          {showSignupPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>

      {accountType === 'DRIVER' && (
        <div className="space-y-2.5 rounded-2xl border border-[#DCE6E9] bg-[#F4F7F8] p-3.5">
          <p className="text-xs font-semibold text-[#0F2027]">
            Informations chauffeur
          </p>
          <input
            type="text"
            value={licenseNumber}
            onChange={(e) => setLicenseNumber(e.target.value)}
            placeholder="Numéro de permis de conduire *"
            maxLength={40}
            required
            className="h-[48px] w-full rounded-xl border border-[#CBD6DA] bg-white px-3.5 text-sm placeholder:text-[#667B83] focus:border-[#043F46] focus:outline-none focus:ring-2 focus:ring-[#043F46]/15"
          />
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <select
              value={desiredVehicleType}
              onChange={(e) => setDesiredVehicleType(e.target.value)}
              aria-label="Type de véhicule souhaité"
              className="h-[48px] w-full rounded-xl border border-[#CBD6DA] bg-white px-3.5 text-sm text-[#0F2027] focus:border-[#043F46] focus:outline-none focus:ring-2 focus:ring-[#043F46]/15"
            >
              <option value="">Type de véhicule (optionnel)</option>
              {vehicleCategories.map((cat) => (
                <option key={cat.id} value={cat.label}>
                  {cat.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={desiredPlateNumber}
              onChange={(e) => setDesiredPlateNumber(e.target.value)}
              placeholder="Plaque (optionnel)"
              maxLength={24}
              className="h-[48px] w-full rounded-xl border border-[#CBD6DA] bg-white px-3.5 text-sm uppercase placeholder:normal-case placeholder:text-[#667B83] focus:border-[#043F46] focus:outline-none focus:ring-2 focus:ring-[#043F46]/15"
            />
          </div>
          <div className="space-y-2 rounded-xl border border-[#DCE6E9] bg-white p-2.5">
            <p className="text-[11px] font-semibold text-[#0F2027]">
              Statut d’affiliation
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setDriverLinkMode('independent');
                  setFleetKey('');
                }}
                className={`rounded-lg border px-2.5 py-2 text-[11px] font-semibold transition-colors ${
                  driverLinkMode === 'independent'
                    ? 'border-[#043F46] bg-[#043F46] text-white'
                    : 'border-[#DCE6E9] bg-[#F4F7F8] text-[#354A52] hover:bg-[#EAF0F2]'
                }`}
              >
                Indépendant
              </button>
              <button
                type="button"
                onClick={() => setDriverLinkMode('fleet')}
                className={`rounded-lg border px-2.5 py-2 text-[11px] font-semibold transition-colors ${
                  driverLinkMode === 'fleet'
                    ? 'border-[#043F46] bg-[#043F46] text-white'
                    : 'border-[#DCE6E9] bg-[#F4F7F8] text-[#354A52] hover:bg-[#EAF0F2]'
                }`}
              >
                Lié à une flotte
              </button>
            </div>
            {driverLinkMode === 'fleet' ? (
              <div className="space-y-1.5 pt-1">
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#667B83]" />
                  <input
                    type="text"
                    value={fleetKey}
                    onChange={(e) => setFleetKey(e.target.value.toUpperCase())}
                    placeholder="Code PIN de liaison (ex: NRF-XXXXXXXX)"
                    maxLength={20}
                    className="h-[46px] w-full rounded-xl border border-[#CBD6DA] bg-white ps-10 pe-3.5 font-mono text-sm uppercase placeholder:font-sans placeholder:normal-case placeholder:text-[#667B83] focus:border-[#043F46] focus:outline-none focus:ring-2 focus:ring-[#043F46]/15"
                  />
                </div>
                <p className="text-[11px] leading-relaxed text-[#51666F]">
                  Votre demande sera envoyée au gestionnaire de flotte : la liaison deviendra
                  active uniquement après sa validation.
                </p>
              </div>
            ) : (
              <p className="text-[11px] leading-relaxed text-[#51666F]">
                Vous travaillerez en indépendant. Vous pourrez toujours demander à rejoindre
                une flotte plus tard depuis votre espace chauffeur.
              </p>
            )}
          </div>
          <p className="text-[11px] leading-relaxed text-[#51666F]">
            Votre profil chauffeur et votre véhicule (Bajaja, Taxi, Moto…) seront
            vérifiés et contrôlés par l’administration avant votre première mise en ligne.
          </p>
        </div>
      )}

      {accountType === 'FLEET_MANAGER' && (
        <div className="space-y-2.5 rounded-2xl border border-[#DCE6E9] bg-[#F4F7F8] p-3.5">
          <p className="text-xs font-semibold text-[#0B3138]">
            Informations gestionnaire de flotte
          </p>
          <input
            type="text"
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            placeholder="Nom de votre flotte ou entreprise (facultatif)"
            maxLength={80}
            className="h-[48px] w-full rounded-xl border border-[#CBD6DA] bg-white px-3.5 text-sm placeholder:text-[#667B83] focus:border-[#0B3138] focus:outline-none focus:ring-2 focus:ring-[#0B3138]/15"
          />
          <p className="text-[11px] leading-relaxed text-[#51666F]">
            Une clé permanente unique sera générée automatiquement pour permettre à vos
            chauffeurs de rejoindre votre flotte.
          </p>
        </div>
      )}

      {(error || authError) && (
        <p
          role="alert"
          className="rounded-xl bg-[#FDF4F3] px-4 py-2.5 text-xs font-medium text-[#9F2E24]"
        >
          {error || authError}
        </p>
      )}

      <div className="pt-1">
        <button
          type="submit"
          disabled={submitting}
          className={`flex h-[52px] w-full items-center justify-center rounded-full px-6 text-[15px] font-semibold text-white transition-colors active:scale-[0.99] disabled:opacity-60 ${
            accountType === 'DRIVER'
              ? 'bg-[#0F2027] hover:bg-[#1B313B]'
              : accountType === 'FLEET_MANAGER'
                ? 'bg-[#0B3138] hover:bg-[#12454E]'
                : 'bg-[#043F46] hover:bg-[#06555F]'
          }`}
        >
          {submitting
            ? 'Création…'
            : accountType === 'DRIVER'
              ? 'Créer mon compte chauffeur'
              : accountType === 'FLEET_MANAGER'
                ? 'Créer mon compte flotte'
                : 'Créer mon compte client'}
        </button>
      </div>

      <p className="text-center text-[11px] leading-relaxed text-[#667B83]">
        {accountType === 'DRIVER'
          ? 'Un compte chauffeur est dédié aux courses et ne permet pas de réserver de véhicule.'
          : accountType === 'FLEET_MANAGER'
            ? 'Pilotez vos chauffeurs liés, leurs revenus et leurs positions en temps réel.'
            : 'Un compte client permet de réserver vos trajets à Nosy Be immédiatement.'}
      </p>
    </form>
  );

  if (recoveryMode) {
    return (
      <div className="flex min-h-dvh flex-col bg-white px-5 pt-safe pb-safe text-[#0F2027]">
        <div className="mx-auto flex w-full max-w-[540px] flex-1 flex-col pt-8 sm:pt-14">
          <div className="mb-6 flex items-center gap-2">
            <img
              src="/assets/aistudio/nosyr_bba84a26.jpg"
              alt="nosyRide"
              referrerPolicy="no-referrer"
              className="h-9 w-9 object-contain"
            />
            <span className="font-display text-lg font-bold text-[#0F2027]">
              nosyRide
            </span>
          </div>

          <h1 className="font-display text-[26px] font-bold tracking-tight text-[#0F2027]">
            Nouveau mot de passe
          </h1>
          <p className="mt-1.5 text-[15px] text-[#354A52]">
            Choisissez un nouveau mot de passe sécurisé pour votre compte.
          </p>

          <form
            onSubmit={(e) => void handleUpdatePasswordSubmit(e)}
            className="mt-6 space-y-4"
            noValidate
          >
            <div className="relative">
              <input
                type={showNewPassword ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Nouveau mot de passe (6 car. min.)"
                autoComplete="new-password"
                className="h-[56px] w-full rounded-2xl border border-[#CBD6DA] bg-white px-4 pe-12 text-base text-[#0F2027] placeholder:text-[#667B83] focus:border-[#043F46] focus:outline-none focus:ring-2 focus:ring-[#043F46]/15"
              />
              <button
                type="button"
                onClick={() => setShowNewPassword((v) => !v)}
                aria-label={showNewPassword ? 'Masquer' : 'Afficher'}
                className="absolute end-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-[#667B83] hover:bg-[#F2F5F6]"
              >
                {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            <input
              type={showNewPassword ? 'text' : 'password'}
              value={confirmNewPassword}
              onChange={(e) => setConfirmNewPassword(e.target.value)}
              placeholder="Confirmer le mot de passe"
              autoComplete="new-password"
              className="h-[56px] w-full rounded-2xl border border-[#CBD6DA] bg-white px-4 text-base text-[#0F2027] placeholder:text-[#667B83] focus:border-[#043F46] focus:outline-none focus:ring-2 focus:ring-[#043F46]/15"
            />

            {error && (
              <p
                role="alert"
                className="rounded-xl bg-[#FDF4F3] px-4 py-2.5 text-xs font-medium text-[#9F2E24]"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex h-[52px] w-full items-center justify-center rounded-full bg-[#043F46] px-6 text-[15px] font-semibold text-white transition-colors hover:bg-[#06555F] active:scale-[0.99] disabled:opacity-60"
            >
              {submitting ? 'Enregistrement…' : 'Enregistrer le mot de passe'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (mode === 'forgot') {
    return (
      <div className="flex min-h-dvh flex-col bg-white px-5 pt-safe pb-safe text-[#0F2027]">
        <div className="mx-auto flex w-full max-w-[540px] flex-1 flex-col pt-6 sm:pt-12">
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setError(null);
              setForgotSent(false);
            }}
            aria-label="Retour à la connexion"
            className="-ml-2 mb-4 inline-flex h-10 w-10 items-center justify-center rounded-full text-[#0F2027] transition-colors hover:bg-[#F2F5F6]"
          >
            <ChevronLeft className="h-6 w-6 stroke-[1.8]" />
          </button>

          {forgotSent ? (
            <div className="space-y-5">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#EEF8F2] text-[#155C34]">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div>
                <h1 className="font-display text-[26px] font-bold tracking-tight text-[#0F2027]">
                  Vérifiez votre boîte e-mail
                </h1>
                <p className="mt-2 text-[15px] leading-relaxed text-[#354A52]">
                  Si un compte est associé à{' '}
                  <span className="font-semibold text-[#0F2027]">{forgotEmail}</span>, vous
                  recevrez un lien pour réinitialiser votre mot de passe dans quelques
                  instants.
                </p>
              </div>
              <div className="space-y-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setIdentifier(forgotEmail);
                    setMode('signin');
                    setForgotSent(false);
                  }}
                  className="flex h-[52px] w-full items-center justify-center rounded-full bg-[#043F46] px-6 text-[15px] font-semibold text-white transition-colors hover:bg-[#06555F]"
                >
                  Retour à la connexion
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setForgotSent(false);
                    setError(null);
                  }}
                  className="flex h-[44px] w-full items-center justify-center text-sm font-semibold text-[#043F46] hover:text-[#0E7C94]"
                >
                  Utiliser une autre adresse e-mail
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={(e) => void handleForgotSubmit(e)} className="space-y-4" noValidate>
              <div>
                <h1 className="font-display text-[26px] font-bold tracking-tight text-[#0F2027]">
                  Trouvez votre compte
                </h1>
                <p className="mt-1.5 text-[15px] text-[#354A52]">
                  Entrez votre adresse e-mail.
                </p>
              </div>

              {configWarningBanner}

              <div className="pt-2">
                <label htmlFor="forgot-email" className="sr-only">
                  Adresse e-mail
                </label>
                <input
                  id="forgot-email"
                  type="email"
                  autoFocus
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder="Adresse e-mail"
                  autoComplete="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="send"
                  className="h-[56px] w-full rounded-2xl border border-[#CBD6DA] bg-white px-4 text-base text-[#0F2027] placeholder:text-[#667B83] transition-colors focus:border-[#043F46] focus:outline-none focus:ring-2 focus:ring-[#043F46]/15"
                />
              </div>

              {error && (
                <p
                  role="alert"
                  className="rounded-xl bg-[#FDF4F3] px-4 py-2.5 text-xs font-medium text-[#9F2E24]"
                >
                  {error}
                </p>
              )}

              <div className="pt-1">
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex h-[52px] w-full items-center justify-center rounded-full bg-[#043F46] px-6 text-[15px] font-semibold text-white transition-colors hover:bg-[#06555F] active:scale-[0.99] disabled:opacity-60"
                >
                  {submitting ? 'Envoi…' : 'Continuer'}
                </button>
              </div>
            </form>
          )}
        </div>

        <footer className="pb-5 text-center">
          <p className="font-mono text-[11px] tracking-wide text-[#51666F]">
            {t.auth.copyright}
          </p>
        </footer>
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col bg-white text-[#0F2027]">
      {/* === MOBILE WELCOME SCREEN === */}
      {mode === 'welcome' && (
        <div className="flex min-h-dvh flex-col justify-between bg-white px-6 pt-safe pb-safe md:hidden">
          <div className="flex items-center justify-between pt-5">
            <button
              type="button"
              onClick={() => setInfoOpen(true)}
              aria-label="Informations"
              className="flex h-11 w-11 items-center justify-center rounded-full text-[#0F2027] transition-colors hover:bg-[#F2F5F6]"
            >
              <Info className="h-6 w-6 stroke-[1.7]" />
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={isDark ? 'Activer le thème clair' : 'Activer le thème sombre'}
                title={isDark ? 'Thème clair' : 'Thème sombre'}
                className="flex h-[44px] w-[44px] items-center justify-center rounded-full border border-[#D4DFE2] bg-white text-[#043F46] transition-colors hover:bg-[#F4F7F8]"
              >
                {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
              <label className="relative inline-flex h-[44px] items-center gap-2 rounded-full border border-[#D4DFE2] bg-white px-4 text-sm font-semibold text-[#043F46] transition-colors hover:bg-[#F4F7F8]">
                <Globe className="h-4 w-4 text-[#0E7C94] shrink-0" aria-hidden="true" />
                <LangFlag code={lang} />
                <span className="tracking-wide">{LANG_BADGE[lang]}</span>
                <select
                  value={lang}
                  onChange={(e) => onLangChange(e.target.value as LanguageCode)}
                  aria-label="Language"
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                >
                  {visibleLanguages.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.nativeName}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          <div className="flex flex-1 flex-col items-center justify-center py-8">
            <img
              src="/assets/aistudio/nosyr_bba84a26.jpg"
              alt="nosyRide"
              referrerPolicy="no-referrer"
              className="h-56 w-56 object-contain sm:h-64 sm:w-64"
            />

            <div className="mt-10 flex w-full max-w-[300px] flex-col gap-3.5">
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError(null);
                  setNotice(null);
                }}
                className="flex h-[54px] w-full items-center justify-center rounded-full bg-[#043F46] px-6 text-[16px] font-semibold text-white transition-colors hover:bg-[#06555F] active:scale-[0.98]"
              >
                {t.auth.createAccountBtn}
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setError(null);
                }}
                className="flex h-[54px] w-full items-center justify-center rounded-full border-[1.5px] border-[#043F46] bg-white px-6 text-[16px] font-semibold text-[#043F46] transition-colors hover:bg-[#EEF6F7] active:scale-[0.98]"
              >
                {t.auth.signInTab}
              </button>
            </div>
          </div>

          <footer className="pb-5 text-center">
            <p className="font-mono text-[11px] tracking-wide text-[#334850]">
              {t.auth.copyright}
            </p>
          </footer>
        </div>
      )}

      {/* === MOBILE FORM VIEW === */}
      {mode !== 'welcome' && (
        <div className="flex min-h-dvh flex-col bg-white px-5 pt-safe pb-safe md:hidden">
          <div className="flex items-center justify-between py-4">
            <div className="flex items-center gap-2">
              <img
                src="/assets/aistudio/nosyr_bba84a26.jpg"
                alt="nosyRide"
                referrerPolicy="no-referrer"
                className="h-8 w-8 object-contain"
              />
              <span className="font-display text-base font-bold text-[#0F2027]">
                nosyRide
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={isDark ? 'Activer le thème clair' : 'Activer le thème sombre'}
                title={isDark ? 'Thème clair' : 'Thème sombre'}
                className="flex h-[38px] w-[38px] items-center justify-center rounded-full border border-[#D4DFE2] bg-white text-[#043F46] transition-colors hover:bg-[#F4F7F8]"
              >
                {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              </button>
              <label className="relative inline-flex h-[38px] items-center gap-1.5 rounded-full border border-[#D4DFE2] bg-white px-3 text-xs font-semibold text-[#043F46]">
                <Globe className="h-3.5 w-3.5 text-[#0E7C94]" aria-hidden="true" />
                <LangFlag code={lang} />
                <span>{LANG_BADGE[lang]}</span>
                <select
                  value={lang}
                  onChange={(e) => onLangChange(e.target.value as LanguageCode)}
                  aria-label="Language"
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                >
                  {visibleLanguages.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.nativeName}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          <div className="mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-center py-6">
            {mode === 'signin' ? renderSignInForm(true) : renderSignUpForm()}
          </div>

          <footer className="pb-5 text-center">
            <p className="font-mono text-[11px] tracking-wide text-[#51666F]">
              {t.auth.copyright}
            </p>
          </footer>
        </div>
      )}

      {/* === DESKTOP VIEW (2 colonnes épurées) === */}
      <div className="hidden min-h-dvh flex-col bg-white md:flex">
        <header className="bg-white">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-6">
            <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
              <img
                src="/assets/aistudio/nosyr_bba84a26.jpg"
                alt="nosyRide"
                referrerPolicy="no-referrer"
                className="h-9 w-9 rounded-lg object-contain bg-white"
              />
              <span className="font-display text-lg font-bold tracking-tight text-[#0F2027]">
                nosyRide
              </span>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={isDark ? 'Activer le thème clair' : 'Activer le thème sombre'}
                title={isDark ? 'Thème clair' : 'Thème sombre'}
                className="flex min-h-[40px] w-[40px] items-center justify-center rounded-full border border-[#DCE6E9] bg-[#F4F7F8] text-[#0F2027] transition-colors hover:border-[#043F46]/40"
              >
                {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
              <label className="relative inline-flex min-h-[40px] items-center gap-2 rounded-full border border-[#DCE6E9] bg-[#F4F7F8] px-3.5 text-xs font-medium text-[#0F2027] transition-colors hover:border-[#043F46]/40">
                <Globe className="h-3.5 w-3.5 text-[#51666F]" aria-hidden="true" />
                <LangFlag code={lang} />
                <select
                  value={lang}
                  onChange={(e) => onLangChange(e.target.value as LanguageCode)}
                  aria-label="Language"
                  className="bg-transparent pr-1 text-xs font-medium focus:outline-none cursor-pointer"
                >
                  {visibleLanguages.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.nativeName}
                    </option>
                  ))}
                </select>
              </label>
              <PWAInstallButton variant="compact" />
            </div>
          </div>
          <div
            className="h-5 w-full border-y border-[#E8EEF0] bg-[#F2F5F6]"
            aria-hidden="true"
          />
        </header>

        <main className="mx-auto flex w-full max-w-6xl flex-1 items-center px-6 py-14">
          <div className="grid w-full grid-cols-12 items-center gap-12">
            <div className="col-span-6 flex flex-col items-start text-start">
              <h1 className="font-display text-4xl font-bold tracking-tight text-[#0F2027] text-balance">
                {t.auth.title}
              </h1>
              <p className="mt-3 max-w-md text-[15px] leading-relaxed text-[#51666F]">
                {t.auth.subtitle}
              </p>
            </div>

            <div className="col-span-6 mx-auto w-full max-w-[440px]">
              {mode === 'signup' ? renderSignUpForm() : renderSignInForm(false)}
            </div>
          </div>
        </main>

        <footer className="bg-white px-4 py-6 text-center">
          <p className="font-mono text-xs tracking-wide text-[#51666F]">
            {t.auth.copyright}
          </p>
        </footer>
      </div>

      {/* === FEUILLE INFO MOBILE === */}
      {infoOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F2027]/40 p-4 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label="À propos de nosyRide"
        >
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <img
                  src="/assets/aistudio/nosyr_bba84a26.jpg"
                  alt="nosyRide"
                  referrerPolicy="no-referrer"
                  className="h-9 w-9 object-contain"
                />
                <h2 className="font-display text-lg font-bold text-[#0F2027]">
                  nosyRide
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setInfoOpen(false)}
                aria-label={t.common.close}
                className="flex h-10 w-10 items-center justify-center rounded-full text-[#51666F] hover:bg-[#F2F5F6]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="mt-3 text-sm leading-relaxed text-[#51666F]">
              {t.auth.subtitle}
            </p>

            <div className="mt-5">
              <PWAInstallButton />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
