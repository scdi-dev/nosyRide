import {requireSupabase} from '../../lib/supabase';
import {formatUserError} from '../../utils/errorMessages';
import {rpc} from './http';
import type {
  CustomFieldContext,
  CustomFieldDefinition,
  CustomFieldTargetRole,
  SignupRoleCode,
  SignupRoleOption,
  VehicleCategory,
} from './types';

const DEFAULT_SIGNUP_ROLES: SignupRoleOption[] = [
  {code: 'CLIENT', label: 'Client'},
  {code: 'DRIVER', label: 'Chauffeur'},
  {code: 'FLEET_MANAGER', label: 'Gestionnaire de flotte'},
];

const ALLOWED_SIGNUP_ROLE_CODES = new Set<string>([
  'CLIENT',
  'DRIVER',
  'FLEET_MANAGER',
]);

export async function listSignupRoles(): Promise<SignupRoleOption[]> {
  try {
    const rows = await rpc<Array<{code: string; label: string}>>('list_signup_roles');
    const safeRows = (rows ?? [])
      .map((r) => ({
        code: String(r.code ?? '').trim().toUpperCase(),
        label: String(r.label ?? '').trim(),
      }))
      .filter(
        (r): r is SignupRoleOption =>
          Boolean(r.label) &&
          r.code !== 'ADMIN' &&
          r.code !== 'SUPER_ADMIN' &&
          ALLOWED_SIGNUP_ROLE_CODES.has(r.code),
      );
    return safeRows.length > 0 ? safeRows : DEFAULT_SIGNUP_ROLES;
  } catch {
    return DEFAULT_SIGNUP_ROLES;
  }
}

export async function listVehicleCategories(): Promise<VehicleCategory[]> {
  const client = requireSupabase();
  const {data, error} = await client
    .from('vehicle_categories')
    .select('id, code, label, description, icon_key, base_capacity, sort_order, is_active')
    .eq('is_active', true)
    .order('sort_order', {ascending: true});

  if (error) {
    // Repli lecture seule si la migration 0015 n'a pas encore été exécutée
    const fallback = await client
      .from('vehicle_categories')
      .select('id, code, label, base_capacity, sort_order, is_active')
      .eq('is_active', true)
      .order('sort_order', {ascending: true});
    if (fallback.error) {
      throw new Error(
        formatUserError(
          fallback.error,
          'Impossible de charger les types de véhicules pour le moment.',
        ),
      );
    }
    return (fallback.data ?? []) as VehicleCategory[];
  }

  return (data ?? []) as VehicleCategory[];
}

export async function listCustomFields(
  targetRole?: CustomFieldTargetRole,
  context?: CustomFieldContext,
): Promise<CustomFieldDefinition[]> {
  try {
    return await rpc<CustomFieldDefinition[]>('list_custom_fields', {
      p_target_role: targetRole ?? null,
      p_context: context ?? null,
    });
  } catch {
    return [];
  }
}

export type {SignupRoleCode};
