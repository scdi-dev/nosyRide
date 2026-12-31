import {requireSupabase} from '../../lib/supabase';
import {formatUserError} from '../../utils/errorMessages';
import {rpc} from './http';
import type {DriverLocation, DriverProfile, DriverStats} from './types';

export async function getDriverProfile(): Promise<DriverProfile | null> {
  return rpc<DriverProfile | null>('get_driver_profile');
}

export async function getDriverStats(): Promise<DriverStats> {
  return rpc<DriverStats>('get_driver_stats');
}

export async function saveMyDriverCustomData(
  customData: Record<string, unknown>,
): Promise<DriverProfile> {
  return rpc<DriverProfile>('save_my_driver_custom_data', {
    p_custom_data: customData,
  });
}

export async function updateDriverProfile(params: {
  licenseNumber?: string | null;
  plateNumber?: string | null;
  categoryId?: string | null;
}): Promise<DriverProfile> {
  return rpc<DriverProfile>('update_driver_profile', {
    p_license_number: params.licenseNumber ?? null,
    p_plate_number: params.plateNumber ?? null,
    p_category_id: params.categoryId ?? null,
  });
}

export async function driverUpsertOwnVehicle(params: {
  categoryId: string;
  plateNumber: string;
  brand?: string;
  model?: string;
  color?: string;
}): Promise<DriverProfile> {
  return rpc<DriverProfile>('driver_upsert_own_vehicle', {
    p_category_id: params.categoryId,
    p_plate_number: params.plateNumber,
    p_brand: params.brand ?? '',
    p_model: params.model ?? '',
    p_color: params.color ?? '',
  });
}

export async function setDriverAvailability(
  status: 'online' | 'offline',
  coords?: {lat: number; lng: number} | null,
): Promise<void> {
  await rpc('set_driver_availability', {
    p_status: status,
    p_lat: coords?.lat ?? null,
    p_lng: coords?.lng ?? null,
  });
}

export async function updateDriverLocation(lat: number, lng: number): Promise<void> {
  await rpc('update_driver_location', {
    p_lat: lat,
    p_lng: lng,
  });
}

export async function getDriverLocation(driverId: string): Promise<DriverLocation | null> {
  const client = requireSupabase();
  const {data, error} = await client
    .from('driver_locations')
    .select('driver_id, lat, lng, vehicle_category_id, is_available, updated_at')
    .eq('driver_id', driverId)
    .maybeSingle();

  if (error) {
    throw new Error(
      formatUserError(
        error,
        'Impossible de récupérer la position du chauffeur pour le moment.',
      ),
    );
  }

  return (data as DriverLocation | null) ?? null;
}

export async function ingestGpsPoint(params: {
  orgId: string;
  vehicleId: string;
  eventId: string;
  ts: string;
  lat: number;
  lng: number;
  accuracy?: number | null;
  meta?: Record<string, unknown>;
}): Promise<boolean> {
  return rpc<boolean>('ingest_gps_point', {
    p_org_id: params.orgId,
    p_vehicle_id: params.vehicleId,
    p_event_id: params.eventId,
    p_ts: params.ts,
    p_lat: params.lat,
    p_lng: params.lng,
    p_accuracy: params.accuracy ?? null,
    p_meta: params.meta ?? {},
  });
}
