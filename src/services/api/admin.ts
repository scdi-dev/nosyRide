import {rpc} from './http';
import type {
  AdminBookingRecord,
  AdminDriverRecord,
  AdminPaymentsResponse,
  AdminStatsResponse,
  AdminUserRecord,
  AdminVehicleCategoryRecord,
  AdminVehicleRecord,
  CustomFieldContext,
  CustomFieldDefinition,
  CustomFieldTargetRole,
  CustomFieldType,
  UserRoleCode,
  VehicleIconKey,
} from './types';

export async function adminGetUsers(): Promise<AdminUserRecord[]> {
  return rpc<AdminUserRecord[]>('admin_get_users');
}

export async function adminSetUserStatus(
  userId: string,
  status: 'active' | 'deactivated',
): Promise<void> {
  await rpc<void>('admin_set_user_status', {
    p_user_id: userId,
    p_status: status,
  });
}

export async function adminSetUserRole(
  userId: string,
  roleCode: UserRoleCode,
): Promise<void> {
  await rpc<void>('admin_set_user_role', {
    p_user_id: userId,
    p_role_code: roleCode,
  });
}

export async function adminGetDrivers(): Promise<AdminDriverRecord[]> {
  return rpc<AdminDriverRecord[]>('admin_get_drivers');
}

export async function adminPromoteDriver(params: {
  userId: string;
  licenseNumber: string;
  vehicleId?: string | null;
  plateNumber?: string | null;
  categoryId?: string | null;
  isVerified?: boolean;
}): Promise<void> {
  await rpc('admin_promote_driver', {
    p_user_id: params.userId,
    p_license_number: params.licenseNumber,
    p_vehicle_id: params.vehicleId ?? null,
    p_plate_number: params.plateNumber ?? null,
    p_category_id: params.categoryId ?? null,
    p_is_verified: params.isVerified ?? true,
  });
}

export async function adminSetDriverStatus(
  driverId: string,
  status?: 'online' | 'offline' | 'suspended' | null,
  isVerified?: boolean | null,
): Promise<void> {
  await rpc<void>('admin_set_driver_status', {
    p_driver_id: driverId,
    p_status: status ?? null,
    p_is_verified: isVerified ?? null,
  });
}

export async function adminGetBookings(): Promise<AdminBookingRecord[]> {
  return rpc<AdminBookingRecord[]>('admin_get_bookings');
}

export async function adminGetPayments(): Promise<AdminPaymentsResponse> {
  return rpc<AdminPaymentsResponse>('admin_get_payments');
}

export async function adminGetStats(): Promise<AdminStatsResponse> {
  return rpc<AdminStatsResponse>('admin_get_stats');
}

export async function adminUpdateCommission(rate: number): Promise<void> {
  await rpc<void>('admin_update_commission', {
    p_rate: rate,
  });
}

export async function adminRecordRefund(
  bookingId: string,
  amount: number,
): Promise<void> {
  await rpc<void>('record_refund', {
    p_booking_id: bookingId,
    p_amount: amount,
  });
}

// === Types de véhicules (Bajaja, Taxi, Moto + ajout libre par Super Admin) ===

export async function adminGetVehicleCategories(): Promise<AdminVehicleCategoryRecord[]> {
  return rpc<AdminVehicleCategoryRecord[]>('admin_get_vehicle_categories');
}

export async function adminUpsertVehicleCategory(params: {
  id?: string | null;
  code?: string | null;
  label: string;
  description?: string;
  iconKey: VehicleIconKey;
  baseCapacity: number;
  sortOrder: number;
  isActive: boolean;
  baseFare: number;
  perKmRate: number;
  minimumFare: number;
}): Promise<void> {
  await rpc('admin_upsert_vehicle_category', {
    p_id: params.id ?? null,
    p_code: params.code ?? null,
    p_label: params.label,
    p_description: params.description ?? '',
    p_icon_key: params.iconKey,
    p_base_capacity: params.baseCapacity,
    p_sort_order: params.sortOrder,
    p_is_active: params.isActive,
    p_base_fare: params.baseFare,
    p_per_km_rate: params.perKmRate,
    p_minimum_fare: params.minimumFare,
  });
}

export async function adminDeleteVehicleCategory(
  categoryId: string,
): Promise<{mode: 'deleted' | 'deactivated'}> {
  return rpc<{mode: 'deleted' | 'deactivated'}>('admin_delete_vehicle_category', {
    p_category_id: categoryId,
  });
}

// === Flotte & affectation véhicules ===

export async function adminGetVehicles(): Promise<AdminVehicleRecord[]> {
  return rpc<AdminVehicleRecord[]>('admin_get_vehicles');
}

export async function adminUpsertVehicle(params: {
  id?: string | null;
  categoryId: string;
  plateNumber: string;
  brand?: string;
  model?: string;
  color?: string;
  status?: 'active' | 'maintenance' | 'inactive';
}): Promise<void> {
  await rpc('admin_upsert_vehicle', {
    p_id: params.id ?? null,
    p_category_id: params.categoryId,
    p_plate_number: params.plateNumber,
    p_brand: params.brand ?? '',
    p_model: params.model ?? '',
    p_color: params.color ?? '',
    p_status: params.status ?? 'active',
  });
}

export async function adminAssignVehicle(
  driverId: string,
  vehicleId: string | null,
): Promise<void> {
  await rpc('admin_assign_vehicle', {
    p_driver_id: driverId,
    p_vehicle_id: vehicleId,
  });
}

// === Champs personnalisés (Super Admin) ===

export async function adminGetCustomFields(): Promise<CustomFieldDefinition[]> {
  return rpc<CustomFieldDefinition[]>('admin_get_custom_fields');
}

export async function adminUpsertCustomField(params: {
  id?: string | null;
  targetRole: CustomFieldTargetRole;
  context: CustomFieldContext;
  fieldKey?: string | null;
  label: string;
  placeholder?: string;
  fieldType: CustomFieldType;
  options?: string[];
  isRequired: boolean;
  isActive: boolean;
  sortOrder: number;
}): Promise<void> {
  await rpc('admin_upsert_custom_field', {
    p_id: params.id ?? null,
    p_target_role: params.targetRole,
    p_context: params.context,
    p_field_key: params.fieldKey ?? null,
    p_label: params.label,
    p_placeholder: params.placeholder ?? '',
    p_field_type: params.fieldType,
    p_options: params.options ?? [],
    p_is_required: params.isRequired,
    p_is_active: params.isActive,
    p_sort_order: params.sortOrder,
  });
}

export async function adminDeleteCustomField(fieldId: string): Promise<void> {
  await rpc('admin_delete_custom_field', {
    p_field_id: fieldId,
  });
}

// === Localisation temps réel (Super Admin & Administrateur) ===

export async function updateMyLiveLocation(
  lat: number,
  lng: number,
  accuracyM: number | null = null,
  heading: number | null = null,
  speedKmh: number | null = null,
): Promise<void> {
  await rpc('update_my_live_location', {
    p_lat: lat,
    p_lng: lng,
    p_accuracy_m: accuracyM,
    p_heading: heading,
    p_speed_kmh: speedKmh,
  });
}

export async function adminGetLiveLocations(): Promise<
  import('./types').LiveUserLocation[]
> {
  return rpc<import('./types').LiveUserLocation[]>('admin_get_live_locations');
}
