import {rpc} from './http';
import type {
  DriverProfile,
  FleetDashboardData,
  FleetDriverRide,
  FleetManagerInfo,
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

export async function driverLinkFleetByKey(
  fleetKey: string,
): Promise<DriverProfile> {
  return rpc<DriverProfile>('driver_link_fleet_by_key', {
    p_fleet_key: fleetKey.trim().toUpperCase(),
  });
}

export async function driverUnlinkFleet(): Promise<DriverProfile> {
  return rpc<DriverProfile>('driver_unlink_fleet');
}
