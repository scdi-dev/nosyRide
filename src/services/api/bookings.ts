import {rpc} from './http';
import type {
  AvailableBooking,
  BookingDetails,
  BookingRecord,
  BookingStatus,
  BookingSummary,
  NearbyVehicle,
  PriceEstimateRow,
  SupabasePaymentMethod,
} from './types';

export async function estimatePrice(params: {
  pickupLat: number;
  pickupLng: number;
  dropoffLat: number;
  dropoffLng: number;
  categoryId?: string | null;
}): Promise<PriceEstimateRow[]> {
  return rpc<PriceEstimateRow[]>('estimate_price', {
    p_pickup_lat: params.pickupLat,
    p_pickup_lng: params.pickupLng,
    p_dropoff_lat: params.dropoffLat,
    p_dropoff_lng: params.dropoffLng,
    p_category_id: params.categoryId ?? null,
  });
}

export async function createBookingRequest(params: {
  pickupLat: number;
  pickupLng: number;
  dropoffLat: number;
  dropoffLng: number;
  categoryId?: string | null;
  paymentMethod: SupabasePaymentMethod;
  pickupAddress?: string | null;
  dropoffAddress?: string | null;
  serviceType?: 'immediate' | 'scheduled';
  scheduledAt?: string | null;
  notes?: string | null;
  customData?: Record<string, unknown>;
}): Promise<BookingRecord> {
  return rpc<BookingRecord>('create_booking_request', {
    p_pickup_lat: params.pickupLat,
    p_pickup_lng: params.pickupLng,
    p_dropoff_lat: params.dropoffLat,
    p_dropoff_lng: params.dropoffLng,
    p_category_id: params.categoryId ?? null,
    p_payment_method: params.paymentMethod,
    p_pickup_address: params.pickupAddress ?? null,
    p_dropoff_address: params.dropoffAddress ?? null,
    p_service_type: params.serviceType ?? 'immediate',
    p_scheduled_at: params.scheduledAt ?? null,
    p_notes: params.notes ?? null,
    p_custom_data: params.customData ?? {},
  });
}

export async function getMyBookings(): Promise<BookingSummary[]> {
  return rpc<BookingSummary[]>('get_my_bookings');
}

export async function getBookingDetails(bookingId: string): Promise<BookingDetails> {
  return rpc<BookingDetails>('get_booking_details', {
    p_booking_id: bookingId,
  });
}

export async function getAvailableBookings(): Promise<AvailableBooking[]> {
  return rpc<AvailableBooking[]>('get_available_bookings');
}

export async function acceptBooking(bookingId: string): Promise<BookingRecord> {
  return rpc<BookingRecord>('accept_booking', {
    p_booking_id: bookingId,
  });
}

export async function rejectBookingOffer(bookingId: string): Promise<void> {
  await rpc<void>('reject_booking_offer', {
    p_booking_id: bookingId,
  });
}

export async function updateBookingStatus(
  bookingId: string,
  status: Extract<BookingStatus, 'in_progress' | 'completed' | 'cancelled'>,
): Promise<BookingRecord> {
  return rpc<BookingRecord>('update_booking_status', {
    p_booking_id: bookingId,
    p_status: status,
  });
}

export async function submitRating(
  bookingId: string,
  rating: number,
  comment?: string,
): Promise<void> {
  await rpc('submit_rating', {
    p_booking_id: bookingId,
    p_rating: rating,
    p_comment: comment ?? null,
  });
}

export async function getNearbyVehicles(params: {
  lat: number;
  lng: number;
  radiusKm?: number;
  categoryId?: string | null;
}): Promise<NearbyVehicle[]> {
  return rpc<NearbyVehicle[]>('nearby_vehicles', {
    p_lat: params.lat,
    p_lng: params.lng,
    p_radius_km: params.radiusKm ?? 10,
    p_category_id: params.categoryId ?? null,
  });
}
