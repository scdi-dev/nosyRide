import {requireSupabase} from '../../lib/supabase';
import {formatUserError} from '../../utils/errorMessages';

/**
 * Wrapper générique typé pour les appels RPC PostgreSQL (Supabase PostgREST).
 * Normalise toutes les erreurs en message professionnel en français.
 */
export async function rpc<T>(
  name: string,
  params?: Record<string, unknown>,
): Promise<T> {
  const client = requireSupabase();
  const {data, error} = await client.rpc(name, params);

  if (error) {
    throw new Error(
      formatUserError(error, 'Une erreur est survenue. Veuillez réessayer.'),
    );
  }

  return data as T;
}
