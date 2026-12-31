import {useEffect, useMemo, useState} from 'react';
import {
  Building2,
  Car,
  Clock,
  Globe,
  Home,
  LayoutDashboard,
  LogOut,
  Moon,
  ShieldCheck,
  Sun,
  User,
} from 'lucide-react';
import {useAuth} from './context/AuthContext';
import {useTheme} from './context/ThemeContext';
import {usePresenceLocation} from './hooks/usePresenceLocation';
import {AuthView} from './components/AuthView';
import {ClientHomeView} from './components/ClientHomeView';
import {HistoryView} from './components/HistoryView';
import {DriverSpaceView} from './components/DriverSpaceView';
import {FleetSpaceView} from './components/FleetSpaceView';
import {AdminDashboardView} from './components/AdminDashboardView';
import {ProfileAccountView, type WorkspaceTab} from './components/ProfileAccountView';
import {PWAInstallButton} from './components/PWAInstallButton';
import {OfflineIndicator} from './components/OfflineIndicator';
import {LANGUAGES, TRANSLATIONS} from './i18n/translations';
import {DRIVER_STATUS_META, ROLE_LABELS} from './services/bookingLabels';
import type {LanguageCode} from './types/ride';

function getDefaultTabForRole(role: string): WorkspaceTab {
  if (role === 'SUPER_ADMIN' || role === 'ADMIN') return 'admin';
  if (role === 'FLEET_MANAGER') return 'fleet';
  if (role === 'DRIVER') return 'driver';
  return 'home';
}

export default function App() {
  const {
    configured,
    session,
    context,
    loading,
    error: authError,
    refreshContext,
    signInWithPassword,
    signUpWithPassword,
    signOut,
    resetPassword,
    passwordRecovery,
    updatePassword,
  } = useAuth();

  const {isDark, toggleTheme} = useTheme();
  const [lang, setLang] = useState<LanguageCode>('fr');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('home');
  const [focusBookingId, setFocusBookingId] = useState<string | null>(null);
  const [initializedUserId, setInitializedUserId] = useState<string | null>(null);

  // Partage discret de la position GPS pour la carte temps réel Admin / Super Admin
  usePresenceLocation(context?.profile.id, Boolean(session && context));

  const t = TRANSLATIONS[lang];

  useEffect(() => {
    const meta = LANGUAGES.find((l) => l.code === lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = meta?.dir ?? 'ltr';
  }, [lang]);

  // Définir l'onglet d'accueil strict selon le rôle dès la connexion
  useEffect(() => {
    if (!context) {
      setInitializedUserId(null);
      return;
    }
    if (initializedUserId !== context.profile.id) {
      setActiveTab(getDefaultTabForRole(context.role));
      setInitializedUserId(context.profile.id);
    }
  }, [context, initializedUserId]);

  const role = context?.role ?? 'CLIENT';
  const isDriverSpace = role === 'DRIVER';
  const isFleetSpace = role === 'FLEET_MANAGER';
  const isAdminSpace = role === 'SUPER_ADMIN' || role === 'ADMIN';

  const navItems = useMemo<Array<{id: WorkspaceTab; label: string; icon: typeof Home}>>(() => {
    if (isAdminSpace) {
      return [
        {id: 'admin', label: 'Administration', icon: LayoutDashboard},
        {id: 'profile', label: 'Profil', icon: User},
      ];
    }
    if (isFleetSpace) {
      return [
        {id: 'fleet', label: 'Ma flotte', icon: Building2},
        {id: 'profile', label: 'Profil', icon: User},
      ];
    }
    if (isDriverSpace) {
      return [
        {id: 'driver', label: 'Cockpit', icon: Car},
        {id: 'rides', label: 'Historique', icon: Clock},
        {id: 'profile', label: 'Profil', icon: User},
      ];
    }
    return [
      {id: 'home', label: 'Réserver', icon: Home},
      {id: 'rides', label: 'Mes courses', icon: Clock},
      {id: 'profile', label: 'Profil', icon: User},
    ];
  }, [isAdminSpace, isFleetSpace, isDriverSpace]);

  // Garde stricte : empêcher un rôle d'accéder à un onglet interdit
  useEffect(() => {
    if (!context) return;
    if (!navItems.some((item) => item.id === activeTab)) {
      setActiveTab(getDefaultTabForRole(context.role));
    }
  }, [activeTab, context, navItems]);

  if (loading) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-white px-6 text-center">
        <img
          src="/assets/aistudio/nosyr_bba84a26.jpg"
          alt="nosyRide"
          className="h-24 w-24 object-contain"
        />
        <p className="mt-4 text-sm font-medium text-[#51666F]">
          Chargement de nosyRide…
        </p>
      </div>
    );
  }

  if (!session || !context || passwordRecovery) {
    return (
      <>
        <AuthView
          t={t}
          lang={lang}
          onLangChange={setLang}
          onSignIn={signInWithPassword}
          onSignUp={signUpWithPassword}
          onResetPassword={resetPassword}
          recoveryMode={passwordRecovery}
          onUpdatePassword={updatePassword}
          authError={authError}
          configured={configured}
        />
        <OfflineIndicator />
      </>
    );
  }

  const handleOpenBooking = (bookingId: string) => {
    setFocusBookingId(bookingId);
    setActiveTab('rides');
  };

  // Thèmes visuels distincts selon l'espace (Passager vs Cockpit Chauffeur vs Espace Flotte vs Console Admin)
  const isDarkHeader = isDriverSpace || isFleetSpace;
  const headerClass = isDriverSpace
    ? 'border-[#1E3540] bg-[#0F2027]/95 text-white'
    : isFleetSpace
      ? 'border-[#164A54] bg-[#0B3138]/95 text-white'
      : isAdminSpace
        ? 'border-[#D5E1E5] bg-[#FFFFFF]/95 text-[#0F2027]'
        : 'border-[#DCE6E9] bg-white/95 text-[#0F2027]';

  const pageBgClass = isDriverSpace
    ? 'bg-[#EAEFF1]'
    : isFleetSpace
      ? 'bg-[#ECF2F4]'
      : isAdminSpace
        ? 'bg-[#EFF3F5]'
        : 'bg-[#F4F7F8]';

  const spaceSubtitle = isAdminSpace
    ? ROLE_LABELS[context.role]
    : isFleetSpace
      ? 'Espace Flotte'
      : isDriverSpace
        ? 'Espace Chauffeur'
        : 'Espace Client';

  return (
    <div className={`flex min-h-dvh flex-col text-[#0F2027] ${pageBgClass}`}>
      {/* En-tête adapté au rôle */}
      <header className={`sticky top-0 z-30 border-b backdrop-blur ${headerClass}`}>
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => setActiveTab(getDefaultTabForRole(context.role))}
            className="flex items-center gap-2.5 shrink-0"
          >
            <img
              src="/assets/aistudio/nosyr_bba84a26.jpg"
              alt="nosyRide"
              className={`h-9 w-9 rounded-lg object-contain ${isDarkHeader ? 'bg-white p-0.5' : ''}`}
            />
            <div className="text-left">
              <span
                className={`block font-display text-lg font-bold leading-none ${
                  isDarkHeader ? 'text-white' : 'text-[#0F2027]'
                }`}
              >
                nosyRide
              </span>
              <span
                className={`inline-flex items-center gap-1 text-[10px] font-semibold ${
                  isDarkHeader
                    ? 'text-[#5ED1E5]'
                    : isAdminSpace
                      ? 'text-[#043F46]'
                      : 'text-[#0E7C94]'
                }`}
              >
                {isAdminSpace && <ShieldCheck className="h-3 w-3" />}
                {spaceSubtitle}
              </span>
            </div>
          </button>

          {/* Navigation desktop strictement filtrée */}
          <nav className="hidden items-center gap-1 md:flex" aria-label="Navigation principale">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`inline-flex h-10 items-center gap-2 rounded-full px-4 text-xs font-semibold transition-colors ${
                    active
                      ? isDarkHeader
                        ? 'bg-[#0E7C94] text-white'
                        : 'bg-[#043F46] text-white'
                      : isDarkHeader
                        ? 'text-slate-300 hover:bg-white/10 hover:text-white'
                        : 'text-[#51666F] hover:bg-[#F4F7F8] hover:text-[#0F2027]'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Actions droite */}
          <div className="flex items-center gap-2 shrink-0">
            {isDriverSpace && context.driver_status && (
              <span
                className={`hidden rounded-full px-3 py-1 text-[11px] font-bold sm:inline-flex ${DRIVER_STATUS_META[context.driver_status].badgeClass}`}
              >
                {DRIVER_STATUS_META[context.driver_status].label}
              </span>
            )}
            <label
              className={`relative hidden h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold sm:inline-flex ${
                isDarkHeader
                  ? 'border-white/20 bg-white/10 text-white'
                  : 'border-[#DCE6E9] bg-[#F4F7F8] text-[#0F2027]'
              }`}
            >
              <Globe className={`h-3.5 w-3.5 ${isDarkHeader ? 'text-slate-300' : 'text-[#51666F]'}`} />
              <select
                value={lang}
                onChange={(e) => setLang(e.target.value as LanguageCode)}
                aria-label="Langue"
                className="cursor-pointer bg-transparent text-xs font-semibold focus:outline-none"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code} className="text-[#0F2027]">
                    {l.code.toUpperCase()}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Passer au thème clair' : 'Passer au thème sombre'}
              title={isDark ? 'Thème clair' : 'Thème sombre'}
              className={`flex h-9 w-9 items-center justify-center rounded-full border transition-colors ${
                isDarkHeader
                  ? 'border-white/20 bg-white/10 text-amber-300 hover:bg-white/20'
                  : 'border-[#DCE6E9] bg-[#F4F7F8] text-[#043F46] hover:bg-[#EEF6F7]'
              }`}
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <div className="hidden lg:block">
              <PWAInstallButton variant="compact" />
            </div>
            <button
              type="button"
              onClick={() => void signOut()}
              aria-label="Déconnexion"
              className={`flex h-9 w-9 items-center justify-center rounded-full border transition-colors ${
                isDarkHeader
                  ? 'border-white/20 text-slate-200 hover:border-red-400/50 hover:bg-red-500/20 hover:text-red-200'
                  : 'border-[#DCE6E9] text-[#51666F] hover:border-[#D4A09B] hover:bg-[#FDF4F3] hover:text-[#9A2C22]'
              }`}
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Contenu principal strictement cloisonné par rôle */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5 pb-24 sm:px-6 md:pb-8">
        {!isDriverSpace && !isFleetSpace && !isAdminSpace && activeTab === 'home' && (
          <ClientHomeView
            onBookingCreated={handleOpenBooking}
            onOpenBooking={handleOpenBooking}
          />
        )}
        {!isAdminSpace && !isFleetSpace && activeTab === 'rides' && (
          <HistoryView
            currentUserId={context.profile.id}
            initialBookingId={focusBookingId}
            onClearInitialBooking={() => setFocusBookingId(null)}
          />
        )}
        {isDriverSpace && activeTab === 'driver' && (
          <DriverSpaceView
            onRefreshContext={refreshContext}
            onOpenBooking={handleOpenBooking}
          />
        )}
        {isFleetSpace && activeTab === 'fleet' && <FleetSpaceView />}
        {isAdminSpace && activeTab === 'admin' && (
          <AdminDashboardView isSuperAdmin={context.is_super_admin} />
        )}
        {activeTab === 'profile' && (
          <ProfileAccountView
            context={context}
            lang={lang}
            onLangChange={setLang}
            onRefreshContext={refreshContext}
            onNavigateTab={setActiveTab}
            onSignOut={signOut}
          />
        )}
      </main>

      {/* Navigation mobile en bas adaptée au rôle */}
      <nav
        aria-label="Navigation mobile"
        className={`fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around border-t px-2 py-2 pb-safe backdrop-blur md:hidden ${
          isDriverSpace
            ? 'border-[#1E3540] bg-[#0F2027]/95'
            : isFleetSpace
              ? 'border-[#164A54] bg-[#0B3138]/95'
              : 'border-[#DCE6E9] bg-white/95'
        }`}
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex min-w-[64px] flex-col items-center gap-0.5 rounded-2xl px-2 py-1 text-[10px] font-semibold transition-colors ${
                active
                  ? isDarkHeader
                    ? 'text-[#5ED1E5]'
                    : 'text-[#043F46]'
                  : isDarkHeader
                    ? 'text-slate-400'
                    : 'text-[#667B83]'
              }`}
            >
              <Icon className={`h-5 w-5 ${active ? 'stroke-[2.3]' : ''}`} />
              <span className="truncate max-w-[78px]">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <OfflineIndicator />
    </div>
  );
}
