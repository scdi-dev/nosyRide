import {rpc} from './http';
import type {PaymentIntentRecord, SupabasePaymentMethod} from './types';

export async function initiatePayment(
  bookingId: string,
  method: Exclude<SupabasePaymentMethod, 'cash'>,
): Promise<PaymentIntentRecord> {
  return rpc<PaymentIntentRecord>('initiate_payment', {
    p_booking_id: bookingId,
    p_method: method,
  });
}

export async function confirmCashPayment(
  bookingId: string,
): Promise<PaymentIntentRecord> {
  return rpc<PaymentIntentRecord>('confirm_cash_payment', {
    p_booking_id: bookingId,
  });
}
