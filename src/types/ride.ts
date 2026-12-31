export type CityId = 'nosy-be' | 'antananarivo' | 'toamasina';

export type VehicleType = 'tuktuk' | 'confort' | 'suv' | 'moto';

export type PaymentMethod = 'cash' | 'mvola' | 'orange_money' | 'airtel_money';

export type UserRole =
  | 'passenger'
  | 'driver'
  | 'enterprise'
  | 'partner'
  | 'admin';

export type AccountStatus = 'active' | 'pending' | 'rejected';

export type MapMode = 'plan' | 'satellite' | 'eco';

export type LanguageCode = 'fr' | 'en' | 'mg' | 'de' | 'ar' | 'it' | 'ru' | 'zh';

export type RideStatus =
  | 'searching'
  | 'assigned'
  | 'arriving'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export interface Place {
  id: string;
  cityId: CityId;
  name: string;
  district: string;
  category: 'beach' | 'airport' | 'port' | 'center' | 'hotel' | 'landmark';
  lat: number;
  lng: number;
  mapX: number;
  mapY: number;
}

export interface City {
  id: CityId;
  name: string;
  region: string;
  tagline: string;
  avgSpeedKmh: number;
  center: {lat: number; lng: number};
  places: Place[];
}

export interface VehicleFareRule {
  label: string;
  subtitle: string;
  capacity: number;
  baseAr: number;
  perKmAr: number;
  baseEta: number;
}

export interface VehicleOption {
  type: VehicleType;
  label: string;
  subtitle: string;
  capacity: number;
  etaMinutes: number;
  distanceKm: number;
  durationMinutes: number;
  baseFareAr: number;
  distanceFareAr: number;
  totalFareAr: number;
}

export interface EstimateResponse {
  cityId: CityId;
  pickup: Place;
  dropoff: Place;
  distanceKm: number;
  durationMinutes: number;
  currency: 'MGA';
  options: VehicleOption[];
  generatedAt: string;
}

export interface AiEstimateResult {
  recommendedVehicle: VehicleType;
  suggestedFareAr: number;
  rangeMinAr: number;
  rangeMaxAr: number;
  summary: string;
  tip: string;
  source: 'gemini' | 'offline';
}

export interface DriverInfo {
  name: string;
  rating: number;
  trips: number;
  vehicleModel: string;
  plateNumber: string;
  phoneMask: string;
}

export interface AppUser {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  role: UserRole;
  status: AccountStatus;
  commissionPct: number;
  companyName?: string;
  companyId?: string;
  defaultCityId: CityId;
  defaultPayment: PaymentMethod;
  createdAt: string;
}

export interface FleetVehicle {
  id: string;
  companyId: string;
  label: string;
  category: 'bajaj' | 'taxi' | 'moto' | 'suv';
  plateNumber: string;
  driverName: string;
  status: 'online' | 'busy' | 'maintenance';
  mapX: number;
  mapY: number;
}

export interface InviteCode {
  id: string;
  companyId: string;
  code: string;
  role: 'driver';
  createdAt: string;
  used: boolean;
}

export interface PromoCode {
  id: string;
  code: string;
  discountPct: number;
  createdByRole: 'partner' | 'admin';
  partnerName?: string;
  active: boolean;
  uses: number;
}

export interface DisputeTicket {
  id: string;
  rideReference: string;
  reporterName: string;
  reporterRole: UserRole;
  subject: string;
  description: string;
  status: 'open' | 'reviewing' | 'resolved';
  createdAt: string;
}

export interface RideBooking {
  id: string;
  reference: string;
  cityId: CityId;
  pickup: Place;
  dropoff: Place;
  vehicleType: VehicleType;
  vehicleLabel: string;
  paymentMethod: PaymentMethod;
  fareAr: number;
  commissionAr: number;
  distanceKm: number;
  durationMinutes: number;
  etaMinutes: number;
  status: RideStatus;
  driver: DriverInfo;
  passengerId?: string;
  passengerName?: string;
  bookedByRole?: UserRole;
  partnerName?: string;
  promoCode?: string;
  note?: string;
  queuedOffline?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SavedPlace {
  id: string;
  label: string;
  placeId: string;
  cityId: CityId;
  name: string;
  district: string;
  presetType: 'home' | 'work' | 'airport' | 'favorite';
}

export interface UserProfile {
  fullName: string;
  phone: string;
  defaultCityId: CityId;
  defaultPayment: PaymentMethod;
  hapticsEnabled: boolean;
}

export interface CreateRideRequest {
  cityId: CityId;
  pickupId: string;
  dropoffId: string;
  vehicleType: VehicleType;
  paymentMethod: PaymentMethod;
  note?: string;
}

export interface EncryptedMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  senderRole: UserRole;
  ciphertext: string;
  iv: string;
  createdAt: string;
}

export interface ChatRoom {
  id: string;
  name: string;
  type: 'direct' | 'group';
  membersLabel: string;
  lastMessageAt: string;
}

export interface AiSettings {
  enabled: boolean;
  peakSurchargePct: number;
  nightSurchargePct: number;
  rainSurchargePct: number;
  localContextNote: string;
}

export interface PlatformConfig {
  fareRules: Record<VehicleType, VehicleFareRule>;
  defaultDriverCommissionPct: number;
  defaultPartnerCommissionPct: number;
  enabledLanguages: Record<LanguageCode, boolean>;
  aiSettings: AiSettings;
}

export interface LanguageMeta {
  code: LanguageCode;
  name: string;
  nativeName: string;
  dir: 'ltr' | 'rtl';
}
