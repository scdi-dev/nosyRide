import {rpc} from './http';
import type {
  DriverProfile,
  FleetDashboardData,
  FleetDriverActivity,
  FleetDriverRide,
  FleetManagerInfo,
  FleetPayoutMethod,
  FleetPayoutStatus,
  FleetVehicleRecord,
} from './types';

export async function getMyFleetDashboard(): Promise<FleetDashboardData> {
  return rpc<FleetDashboardData>('get_my_fleet_dashboard');
}

export async function updateMyFleetCompany(
  companyName: string,
): Promise<FleetManagerInfo> {
  return rpc<FleetManagerInfo>('update_my_fleet_company', {
    p_company_name: companyName.trim(),
  });
}

export async function fleetReviewLinkRequest(
  requestId: string,
  decision: 'approved' | 'rejected',
  note = '',
): Promise<FleetDashboardData> {
  return rpc<FleetDashboardData>('fleet_review_link_request', {
    p_request_id: requestId,
    p_decision: decision,
    p_note: note.trim(),
  });
}

export async function fleetUnlinkDriver(driverId: string): Promise<void> {
  await rpc('fleet_unlink_driver', {
    p_driver_id: driverId,
  });
}

export async function fleetGetDriverRides(
  driverId: string,
): Promise<FleetDriverRide[]> {
  return rpc<FleetDriverRide[]>('fleet_get_driver_rides', {
    p_driver_id: driverId,
  });
}

export async function fleetGetDriverActivity(
  driverId: string,
): Promise<FleetDriverActivity> {
  return rpc<FleetDriverActivity>('fleet_get_driver_activity', {
    p_driver_id: driverId,
  });
}

export async function fleetUpsertVehicle(params: {
  id?: string | null;
  categoryId: string;
  plateNumber: string;
  brand?: string;
  model?: string;
  color?: string;
  status?: 'active' | 'maintenance' | 'inactive';
}): Promise<FleetVehicleRecord> {
  return rpc<FleetVehicleRecord>('fleet_upsert_vehicle', {
    p_id: params.id ?? null,
    p_category_id: params.categoryId,
    p_plate_number: params.plateNumber.trim().toUpperCase(),
    p_brand: (params.brand ?? '').trim(),
    p_model: (params.model ?? '').trim(),
    p_color: (params.color ?? '').trim(),
    p_status: params.status ?? 'active',
  });
}

export async function fleetAssignVehicle(
  vehicleId: string,
  driverId: string | null,
): Promise<FleetDashboardData> {
  return rpc<FleetDashboardData>('fleet_assign_vehicle', {
    p_vehicle_id: vehicleId,
    p_driver_id: driverId,
  });
}

export async function fleetRecordPayout(params: {
  driverId: string;
  amount: number;
  paymentMethod: FleetPayoutMethod;
  reference?: string;
  note?: string;
  status?: 'recorded' | 'confirmed';
}): Promise<FleetDashboardData> {
  return rpc<FleetDashboardData>('fleet_record_payout', {
    p_driver_id: params.driverId,
    p_amount: params.amount,
    p_payment_method: params.paymentMethod,
    p_reference: (params.reference ?? '').trim(),
    p_note: (params.note ?? '').trim(),
    p_status: params.status ?? 'recorded',
  });
}

export async function fleetUpdatePayoutStatus(
  payoutId: string,
  status: FleetPayoutStatus,
): Promise<FleetDashboardData> {
  return rpc<FleetDashboardData>('fleet_update_payout_status', {
    p_payout_id: payoutId,
    p_status: status,
  });
}

export async function driverLinkFleetByKey(
  fleetKey: string,
): Promise<DriverProfile> {
  return rpc<DriverProfile>('driver_link_fleet_by_key', {
    p_fleet_key: fleetKey.trim().toUpperCase(),
  });
}

export async function driverCancelFleetRequest(): Promise<DriverProfile> {
  return rpc<DriverProfile>('driver_cancel_fleet_request');
}

export async function driverUnlinkFleet(): Promise<DriverProfile> {
  return rpc<DriverProfile>('driver_unlink_fleet');
}
