import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type {Session} from '@supabase/supabase-js';
import {isSupabaseConfigured, supabase, supabaseConfigError} from '../lib/supabase';
import {
  getMyContext,
  type SignupRoleCode,
  type UserContext,
} from '../services/api';
import {formatUserError} from '../utils/errorMessages';

interface AuthContextValue {
  configured: boolean;
  session: Session | null;
  context: UserContext | null;
  loading: boolean;
  error: string | null;
  refreshContext: () => Promise<void>;
  signInWithPassword: (email: string, password: string) => Promise<{error: string | null}>;
  signUpWithPassword: (payload: {
    email: string;
    password: string;
    firstName: string;
    lastName: string;
    phone: string;
    accountType?: SignupRoleCode;
    licenseNumber?: string;
    desiredVehicleType?: string;
    desiredPlateNumber?: string;
    fleetKey?: string;
    companyName?: string;
  }) => Promise<{error: string | null; needsEmailConfirmation?: boolean}>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<{error: string | null}>;
  passwordRecovery: boolean;
  updatePassword: (newPassword: string) => Promise<{error: string | null}>;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({children}: {children: ReactNode}) {
  const [session, setSession] = useState<Session | null>(null);
  const [context, setContext] = useState<UserContext | null>(null);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [error, setError] = useState<string | null>(supabaseConfigError);
  const [passwordRecovery, setPasswordRecovery] = useState<boolean>(false);

  const loadContext = useCallback(async (activeSession: Session | null) => {
    if (!activeSession) {
      setContext(null);
      return;
    }
    try {
      const ctx = await getMyContext();
      setContext(ctx);
      setError(null);
    } catch (err) {
      setContext(null);
      setError(
        formatUserError(
          err,
          'Impossible de charger votre espace pour le moment. Veuillez vous reconnecter.',
        ),
      );
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setLoading(false);
      return;
    }

    let cancelled = false;

    supabase.auth
      .getSession()
      .then(async ({data}) => {
        if (cancelled) return;
        setSession(data.session);
        await loadContext(data.session);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    const {data: listener} = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'PASSWORD_RECOVERY') {
        setPasswordRecovery(true);
      }
      setSession(nextSession);
      void loadContext(nextSession);
    });

    return () => {
      cancelled = true;
      listener.subscription.unsubscribe();
    };
  }, [loadContext]);

  const refreshContext = useCallback(async () => {
    await loadContext(session);
  }, [loadContext, session]);

  const signInWithPassword = useCallback(async (email: string, password: string) => {
    if (!isSupabaseConfigured || !supabase) {
      const msg =
        supabaseConfigError ||
        'Supabase n’est pas configuré (SUPABASE_URL et SUPABASE_PUBLISHABLE_KEY requis).';
      setError(msg);
      return {error: msg};
    }
    setError(null);
    const {error: signInError} = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (signInError) {
      const msg = formatUserError(signInError, undefined, 'auth-signin');
      setError(msg);
      return {error: msg};
    }
    return {error: null};
  }, []);

  const signUpWithPassword = useCallback(
    async (payload: {
      email: string;
      password: string;
      firstName: string;
      lastName: string;
      phone: string;
      accountType?: SignupRoleCode;
      licenseNumber?: string;
      desiredVehicleType?: string;
      desiredPlateNumber?: string;
      fleetKey?: string;
      companyName?: string;
    }) => {
      if (!isSupabaseConfigured || !supabase) {
        const msg =
          supabaseConfigError ||
          'Supabase n’est pas configuré (SUPABASE_URL et SUPABASE_PUBLISHABLE_KEY requis).';
        setError(msg);
        return {error: msg};
      }
      if (payload.password.length < 6) {
        const msg = 'Le mot de passe doit contenir au moins 6 caractères.';
        setError(msg);
        return {error: msg};
      }

      // Liste blanche stricte côté client (en complément de la vérification serveur Supabase)
      const safeAccountType: SignupRoleCode =
        payload.accountType === 'DRIVER'
          ? 'DRIVER'
          : payload.accountType === 'FLEET_MANAGER'
            ? 'FLEET_MANAGER'
            : 'CLIENT';

      const metadata: Record<string, string> = {
        first_name: payload.firstName.trim(),
        last_name: payload.lastName.trim(),
        phone: payload.phone.trim(),
        account_type: safeAccountType,
      };

      if (safeAccountType === 'DRIVER') {
        const license = (payload.licenseNumber ?? '').trim();
        if (license.length < 3) {
          const msg = 'Veuillez renseigner votre numéro de permis de conduire.';
          setError(msg);
          return {error: msg};
        }
        metadata.license_number = license;
        if (payload.desiredVehicleType?.trim()) {
          metadata.desired_vehicle_type = payload.desiredVehicleType.trim();
        }
        if (payload.desiredPlateNumber?.trim()) {
          metadata.desired_plate_number = payload.desiredPlateNumber.trim().toUpperCase();
        }
        if (payload.fleetKey?.trim()) {
          metadata.fleet_key = payload.fleetKey.trim().toUpperCase();
        }
      }

      if (safeAccountType === 'FLEET_MANAGER' && payload.companyName?.trim()) {
        metadata.company_name = payload.companyName.trim();
      }

      setError(null);
      const {data, error: signUpError} = await supabase.auth.signUp({
        email: payload.email.trim(),
        password: payload.password,
        options: {
          data: metadata,
        },
      });
      if (signUpError) {
        const msg = formatUserError(signUpError, undefined, 'auth-signup');
        setError(msg);
        return {error: msg};
      }
      const needsEmailConfirmation = Boolean(data.user && !data.session);
      return {error: null, needsEmailConfirmation};
    },
    [],
  );

  const signOut = useCallback(async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setSession(null);
    setContext(null);
    setError(null);
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    if (!isSupabaseConfigured || !supabase) {
      return {
        error:
          supabaseConfigError ||
          'Supabase n’est pas configuré (SUPABASE_URL et SUPABASE_PUBLISHABLE_KEY requis).',
      };
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return {error: 'Veuillez saisir une adresse e-mail valide.'};
    }
    const origin =
      typeof window !== 'undefined' && window.location.origin.startsWith('http')
        ? window.location.origin
        : undefined;
    const {error: resetError} = await supabase.auth.resetPasswordForEmail(
      cleanEmail,
      origin ? {redirectTo: origin} : undefined,
    );
    if (resetError) {
      return {
        error: formatUserError(resetError, undefined, 'auth-reset'),
      };
    }
    return {error: null};
  }, []);

  const updatePassword = useCallback(async (newPassword: string) => {
    if (!isSupabaseConfigured || !supabase) {
      return {
        error:
          supabaseConfigError ||
          'Supabase n’est pas configuré (SUPABASE_URL et SUPABASE_PUBLISHABLE_KEY requis).',
      };
    }
    if (newPassword.length < 6) {
      return {error: 'Le mot de passe doit contenir au moins 6 caractères.'};
    }
    const {error: updateError} = await supabase.auth.updateUser({
      password: newPassword,
    });
    if (updateError) {
      return {
        error: formatUserError(updateError, undefined, 'auth-update-password'),
      };
    }
    setPasswordRecovery(false);
    return {error: null};
  }, []);

  const clearError = useCallback(() => setError(null), []);

  const value = useMemo<AuthContextValue>(
    () => ({
      configured: isSupabaseConfigured,
      session,
      context,
      loading,
      error,
      refreshContext,
      signInWithPassword,
      signUpWithPassword,
      signOut,
      resetPassword,
      passwordRecovery,
      updatePassword,
      clearError,
    }),
    [
      session,
      context,
      loading,
      error,
      refreshContext,
      signInWithPassword,
      signUpWithPassword,
      signOut,
      resetPassword,
      passwordRecovery,
      updatePassword,
      clearError,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth doit être utilisé dans un AuthProvider');
  }
  return ctx;
}
