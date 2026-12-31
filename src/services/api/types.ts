export type UserRoleCode =
  | 'SUPER_ADMIN'
  | 'ADMIN'
  | 'FLEET_MANAGER'
  | 'DRIVER'
  | 'CLIENT';
export type SignupRoleCode = Exclude<UserRoleCode, 'ADMIN' | 'SUPER_ADMIN'>;

export interface SignupRoleOption {
  code: SignupRoleCode;
  label: string;
}

export type VehicleIconKey =
  | 'bajaja'
  | 'taxi'
  | 'moto'
  | 'car'
  | 'van'
  | 'suv'
  | 'boat'
  | 'bike';

export type CustomFieldTargetRole = 'CLIENT' | 'DRIVER';
export type CustomFieldContext = 'profile' | 'booking';
export type CustomFieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'tel'
  | 'select'
  | 'checkbox'
  | 'date';

export interface CustomFieldDefinition {
  id: string;
  target_role: CustomFieldTargetRole;
  context: CustomFieldContext;
  field_key: string;
  label: string;
  placeholder: string;
  field_type: CustomFieldType;
  options: string[];
  is_required: boolean;
  is_active: boolean;
  sort_order: number;
  created_at?: string;
}

export type BookingStatus =
  | 'requested'
  | 'offered'
  | 'accepted'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export type SupabasePaymentMethod =
  | 'mvola'
  | 'orange_money'
  | 'airtel_money'
  | 'card'
  | 'cash';

export type PaymentStatus =
  | 'pending'
  | 'paid'
  | 'refunded'
  | 'failed'
  | 'cancelled';

export type DriverAvailabilityStatus =
  | 'online'
  | 'offline'
  | 'busy'
  | 'suspended';

export interface ProfileRecord {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  phone: string | null;
  status: 'active' | 'deactivated';
  avatar_url: string | null;
  custom_data?: Record<string, unknown>;
  created_at?: string;
  updated_at?: string;
}

export interface UserContext {
  profile: ProfileRecord;
  role: UserRoleCode;
  org_id: string | null;
  is_driver: boolean;
  driver_status: DriverAvailabilityStatus | null;
  driver_verified: boolean;
  is_fleet_manager?: boolean;
  fleet_key?: string | null;
  is_admin: boolean;
  is_super_admin: boolean;
}

export interface VehicleCategory {
  id: string;
  code: string;
  label: string;
  description?: string;
  icon_key?: VehicleIconKey;
  base_capacity: number;
  sort_order: number;
  is_active: boolean;
}

export interface AdminVehicleCategoryRecord extends VehicleCategory {
  base_fare: number;
  per_km_rate: number;
  minimum_fare: number;
  currency: string;
  vehicles_count: number;
  bookings_count: number;
}

export interface AdminVehicleRecord {
  id: string;
  org_id: string;
  category_id: string;
  category_label: string;
  category_icon?: VehicleIconKey;
  plate_number: string;
  brand: string;
  model: string;
  color: string;
  status: 'active' | 'maintenance' | 'inactive';
  driver_id: string | null;
  driver_name: string | null;
  created_at: string;
}

export interface PriceEstimateRow {
  category_id: string;
  category_label: string;
  distance_km: number;
  base_fare: number;
  per_km_rate: number;
  minimum_fare: number;
  estimated_price: number;
  currency: string;
}

export interface BookingRecord {
  id: string;
  org_id: string;
  customer_id: string;
  driver_id: string | null;
  vehicle_id: string | null;
  category_id: string;
  service_type: 'immediate' | 'scheduled';
  status: BookingStatus;
  pickup_lat: number;
  pickup_lng: number;
  pickup_address: string | null;
  dropoff_lat: number;
  dropoff_lng: number;
  dropoff_address: string | null;
  distance_km: number;
  estimated_price: number;
  final_price: number | null;
  currency: string;
  payment_method: SupabasePaymentMethod;
  payment_status: PaymentStatus;
  scheduled_at: string | null;
  notes: string | null;
  custom_data?: Record<string, unknown>;
  completed_at: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface BookingSummary {
  id: string;
  customer_id: string;
  driver_id: string | null;
  is_driver: boolean;
  category_id: string;
  category_label: string;
  status: BookingStatus;
  service_type: 'immediate' | 'scheduled';
  pickup_address: string | null;
  pickup_lat: number;
  pickup_lng: number;
  dropoff_address: string | null;
  dropoff_lat: number;
  dropoff_lng: number;
  distance_km: number;
  estimated_price: number;
  final_price: number | null;
  currency: string;
  payment_method: SupabasePaymentMethod;
  payment_status: PaymentStatus;
  vehicle_plate: string | null;
  counterpart_name: string | null;
  has_rating: boolean;
  scheduled_at: string | null;
  created_at: string;
  completed_at: string | null;
  cancelled_at: string | null;
}

export interface PaymentIntentRecord {
  id: string;
  booking_id?: string;
  provider: SupabasePaymentMethod;
  provider_reference: string;
  amount: number;
  currency?: string;
  status: 'pending' | 'captured' | 'refunded' | 'failed';
  captured_at: string | null;
  created_at?: string;
  customer_name?: string;
  driver_name?: string;
  booking_status?: BookingStatus;
}

export interface TransactionRecord {
  id: string;
  booking_id: string | null;
  type: 'payment' | 'refund' | 'commission' | 'adjustment' | 'payout';
  amount: number;
  commission_amount: number;
  net_amount: number;
  currency: string;
  created_at: string;
}

export interface BookingDetails {
  id: string;
  org_id: string;
  customer_id: string;
  driver_id: string | null;
  vehicle_id: string | null;
  category_id: string;
  category_label: string;
  service_type: 'immediate' | 'scheduled';
  status: BookingStatus;
  pickup_lat: number;
  pickup_lng: number;
  pickup_address: string | null;
  dropoff_lat: number;
  dropoff_lng: number;
  dropoff_address: string | null;
  distance_km: number;
  estimated_price: number;
  final_price: number | null;
  currency: string;
  payment_method: SupabasePaymentMethod;
  payment_status: PaymentStatus;
  notes: string | null;
  custom_data?: Record<string, unknown>;
  scheduled_at: string | null;
  created_at: string;
  completed_at: string | null;
  cancelled_at: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  driver_name: string | null;
  driver_phone: string | null;
  driver_rating: number | null;
  vehicle_label: string | null;
  vehicle_plate: string | null;
  status_history: {
    old_status: string | null;
    new_status: string;
    created_at: string;
  }[];
  payment_intent: PaymentIntentRecord | null;
  transactions: TransactionRecord[];
  rating: {rating: number; comment: string | null} | null;
}

export interface AvailableBooking {
  id: string;
  customer_name: string;
  category_id: string;
  category_label: string;
  status: BookingStatus;
  service_type: 'immediate' | 'scheduled';
  pickup_address: string | null;
  pickup_lat: number;
  pickup_lng: number;
  dropoff_address: string | null;
  dropoff_lat: number;
  dropoff_lng: number;
  distance_km: number;
  estimated_price: number;
  currency: string;
  payment_method: SupabasePaymentMethod;
  notes: string | null;
  custom_data?: Record<string, unknown>;
  scheduled_at: string | null;
  created_at: string;
  my_offer_status: string | null;
}

export interface NearbyVehicle {
  driver_id: string;
  first_name: string;
  last_name: string;
  rating: number;
  rating_count: number;
  category_id: string;
  category_label: string;
  plate_number: string;
  status: DriverAvailabilityStatus;
  lat: number;
  lng: number;
  distance_km: number;
}

export interface DriverProfile {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string | null;
  avatar_url: string | null;
  org_id: string;
  license_number: string;
  national_id_number: string | null;
  rating: number;
  rating_count: number;
  status: DriverAvailabilityStatus;
  is_verified: boolean;
  custom_data?: Record<string, unknown>;
  category_id: string | null;
  category_label: string | null;
  category_icon?: VehicleIconKey | null;
  fleet_manager?: LinkedFleetManager | null;
  pending_fleet_request?: PendingFleetRequest | null;
  fleet_payouts_total?: number;
  vehicle: {
    id: string;
    brand: string;
    model: string;
    color: string;
    plate_number: string;
  } | null;
}

export interface PendingFleetRequest {
  id: string;
  fleet_manager_id: string;
  company_name: string;
  manager_name: string;
  fleet_key: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  created_at: string;
}

export interface LinkedFleetManager {
  id: string;
  name: string;
  company_name: string;
  phone: string | null;
  email: string;
}

export interface FleetManagerInfo {
  id: string;
  company_name: string;
  fleet_key: string;
  created_at: string;
}

export interface FleetDashboardStats {
  total_drivers: number;
  online_drivers: number;
  busy_drivers: number;
  offline_drivers: number;
  pending_requests_count?: number;
  vehicles_count?: number;
  total_rides: number;
  today_rides: number;
  gross_revenue: number;
  net_earnings: number;
  total_payouts?: number;
}

export interface FleetDriverRecord {
  id: string;
  name: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string | null;
  avatar_url: string | null;
  license_number: string;
  rating: number;
  rating_count: number;
  status: DriverAvailabilityStatus;
  is_verified: boolean;
  category_label: string | null;
  category_icon?: VehicleIconKey | null;
  vehicle_label: string | null;
  vehicle_plate: string | null;
  completed_rides: number;
  today_rides: number;
  gross_revenue: number;
  net_earnings: number;
  total_payouts?: number;
  lat: number | null;
  lng: number | null;
  is_available: boolean;
  location_updated_at: string | null;
}

export interface FleetLinkRequestRecord {
  id: string;
  driver_id: string;
  driver_name: string;
  email: string;
  phone: string | null;
  avatar_url: string | null;
  license_number: string;
  is_verified: boolean;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  note: string;
  created_at: string;
}

export interface FleetVehicleRecord {
  id: string;
  category_id: string;
  category_label: string;
  category_icon?: VehicleIconKey | null;
  plate_number: string;
  brand: string;
  model: string;
  color: string;
  status: 'active' | 'maintenance' | 'inactive';
  driver_id: string | null;
  driver_name: string | null;
  created_at: string;
}

export type FleetPayoutMethod =
  | 'cash'
  | 'mvola'
  | 'orange_money'
  | 'airtel_money'
  | 'bank_transfer';

export type FleetPayoutStatus = 'recorded' | 'confirmed' | 'cancelled';

export interface FleetPayoutRecord {
  id: string;
  driver_id?: string;
  driver_name?: string;
  amount: number;
  currency: string;
  payment_method: FleetPayoutMethod;
  reference: string;
  note: string;
  status: FleetPayoutStatus;
  paid_at: string;
  created_at: string;
}

export interface FleetDashboardData {
  manager: FleetManagerInfo;
  stats: FleetDashboardStats;
  drivers: FleetDriverRecord[];
  pending_requests?: FleetLinkRequestRecord[];
  vehicles?: FleetVehicleRecord[];
  payouts?: FleetPayoutRecord[];
}

export interface FleetDriverRide {
  id: string;
  status: BookingStatus;
  pickup_address: string | null;
  dropoff_address: string | null;
  distance_km: number;
  price: number;
  currency: string;
  payment_method: SupabasePaymentMethod;
  payment_status: PaymentStatus;
  category_label: string;
  created_at: string;
  completed_at: string | null;
}

export interface FleetDriverActivity {
  rides: FleetDriverRide[];
  payouts: FleetPayoutRecord[];
}

export interface LiveUserLocation {
  id: string;
  name: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string | null;
  avatar_url: string | null;
  role: UserRoleCode;
  profile_status: 'active' | 'deactivated';
  driver_status: DriverAvailabilityStatus | null;
  vehicle_type: string | null;
  vehicle_plate: string | null;
  lat: number;
  lng: number;
  accuracy_m: number | null;
  speed_kmh: number | null;
  updated_at: string;
}

export interface DriverStats {
  total_rides: number;
  today_rides: number;
  active_rides: number;
  accepted: number;
  gross_revenue: number;
  net_earnings: number;
  commission_total: number;
  rating: number;
  rating_count: number;
  status: DriverAvailabilityStatus;
  is_verified: boolean;
  day: string;
}

export interface DriverLocation {
  driver_id: string;
  lat: number | null;
  lng: number | null;
  vehicle_category_id: string | null;
  is_available: boolean;
  updated_at: string;
}

export interface BookingMessage {
  id: string;
  booking_id: string;
  sender_id: string;
  content: string;
  read_at: string | null;
  created_at: string;
}

export interface AdminUserRecord {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  phone: string | null;
  avatar_url: string | null;
  status: 'active' | 'deactivated';
  role: UserRoleCode;
  is_driver: boolean;
  fleet_key?: string | null;
  rides_count: number;
  custom_data?: Record<string, unknown>;
  created_at: string;
}

export interface AdminDriverRecord {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string | null;
  avatar_url: string | null;
  org_id: string;
  license_number: string;
  national_id_number: string | null;
  rating: number;
  rating_count: number;
  status: DriverAvailabilityStatus;
  is_verified: boolean;
  profile_status: 'active' | 'deactivated';
  vehicle_id?: string | null;
  category_id: string | null;
  category_label: string | null;
  category_icon?: VehicleIconKey | null;
  vehicle_label: string | null;
  vehicle_plate: string | null;
  custom_data?: Record<string, unknown>;
  completed_rides: number;
  gross_revenue: number;
  net_earnings: number;
  created_at: string;
}

export interface AdminBookingRecord {
  id: string;
  customer_id: string;
  customer_name: string;
  driver_id: string | null;
  driver_name: string | null;
  category_label: string;
  status: BookingStatus;
  service_type: 'immediate' | 'scheduled';
  pickup_address: string | null;
  pickup_lat: number;
  pickup_lng: number;
  dropoff_address: string | null;
  dropoff_lat: number;
  dropoff_lng: number;
  distance_km: number;
  estimated_price: number;
  final_price: number | null;
  currency: string;
  payment_method: SupabasePaymentMethod;
  payment_status: PaymentStatus;
  vehicle_plate: string | null;
  custom_data?: Record<string, unknown>;
  rating: number | null;
  scheduled_at: string | null;
  created_at: string;
  completed_at: string | null;
  cancelled_at: string | null;
}

export interface AdminPaymentsResponse {
  commission_rate: number;
  totals: {
    gross_revenue: number;
    commission_total: number;
    net_drivers_total: number;
    refunds_total: number;
    paid_bookings: number;
  };
  intents: PaymentIntentRecord[];
  transactions: TransactionRecord[];
}

export interface AdminStatsResponse {
  rides_total: number;
  rides_today: number;
  rides_week: number;
  rides_month: number;
  rides_active: number;
  rides_completed: number;
  rides_cancelled: number;
  rides_requested: number;
  revenue_total: number;
  revenue_today: number;
  revenue_month: number;
  commission_total: number;
  refunds_total: number;
  average_fare: number;
  satisfaction_rate: number;
  ratings_count: number;
  drivers_total: number;
  drivers_online: number;
  drivers_pending: number;
  drivers_suspended: number;
  users_total: number;
  users_active: number;
  users_pending_drivers: number;
  rides_by_status: Record<string, number>;
  rides_by_method: Record<string, number>;
  revenue_last_7_days: {day: string; amount: number}[];
  recent_rides: {
    id: string;
    status: BookingStatus;
    estimated_price: number;
    pickup_address: string | null;
    dropoff_address: string | null;
    created_at: string;
  }[];
}
