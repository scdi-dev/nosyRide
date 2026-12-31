import {createClient, type SupabaseClient} from '@supabase/supabase-js';

function normalizeSupabaseUrl(raw: string): {url: string; error: string | null} {
  const cleaned = raw.trim().replace(/^['"]|['"]$/g, '');
  if (!cleaned) {
    return {url: '', error: null};
  }
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return {
        url: '',
        error:
          'SUPABASE_URL doit commencer par https:// (ex. https://xxxxx.supabase.co).',
      };
    }
    if (parsed.hostname.includes('supabase.com') && parsed.pathname.includes('/dashboard')) {
      return {
        url: '',
        error:
          'SUPABASE_URL pointe vers le Dashboard Supabase au lieu de l’URL API (utilisez https://<project-ref>.supabase.co).',
      };
    }
    // Garder uniquement l’origine (évite les erreurs "Invalid path specified in request URL" si /rest/v1 ou /auth/v1 a été copié)
    return {url: parsed.origin, error: null};
  } catch {
    return {
      url: '',
      error:
        'SUPABASE_URL est invalide (format attendu : https://<project-ref>.supabase.co).',
    };
  }
}

function normalizePublishableKey(raw: string): {key: string; error: string | null} {
  const cleaned = raw.trim().replace(/^['"]|['"]$/g, '');
  if (!cleaned) {
    return {key: '', error: null};
  }
  if (cleaned.startsWith('sb_secret_')) {
    return {
      key: '',
      error:
        'Clé invalide : renseignez votre clé publique Supabase (sb_publishable_...), jamais une clé secrète (sb_secret_...).',
    };
  }
  return {key: cleaned, error: null};
}

const runtimeConfig =
  typeof window !== 'undefined' ? window.__NOSYRIDE_CONFIG__ : undefined;

const rawSupabaseUrl =
  (runtimeConfig?.supabaseUrl || '').trim() ||
  (typeof __SUPABASE_URL__ !== 'undefined' ? __SUPABASE_URL__ : '');

const rawSupabasePublishableKey =
  (runtimeConfig?.supabasePublishableKey || '').trim() ||
  (typeof __SUPABASE_PUBLISHABLE_KEY__ !== 'undefined'
    ? __SUPABASE_PUBLISHABLE_KEY__
    : '');

const normalized = normalizeSupabaseUrl(rawSupabaseUrl);
const normalizedKey = normalizePublishableKey(rawSupabasePublishableKey);

export const supabaseConfigError: string | null =
  normalized.error || normalizedKey.error;

export const isSupabaseConfigured =
  !normalized.error &&
  !normalizedKey.error &&
  normalized.url.length > 0 &&
  normalizedKey.key.length > 0;

/**
 * Client Supabase unique de l'application (PKCE + session persistée).
 * Initialisé uniquement via SUPABASE_URL et SUPABASE_PUBLISHABLE_KEY.
 */
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(normalized.url, normalizedKey.key, {
      auth: {
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export function requireSupabase(): SupabaseClient {
  if (supabaseConfigError) {
    throw new Error(supabaseConfigError);
  }
  if (!supabase) {
    throw new Error(
      'Supabase n’est pas configuré. Renseignez SUPABASE_URL et SUPABASE_PUBLISHABLE_KEY.',
    );
  }
  return supabase;
}
