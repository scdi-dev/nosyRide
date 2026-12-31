import {requireSupabase} from '../../lib/supabase';
import {formatUserError} from '../../utils/errorMessages';
import type {BookingMessage} from './types';

export async function listMessages(bookingId: string): Promise<BookingMessage[]> {
  const client = requireSupabase();
  const {data, error} = await client
    .from('booking_messages')
    .select('id, booking_id, sender_id, content, read_at, created_at')
    .eq('booking_id', bookingId)
    .order('created_at', {ascending: true});

  if (error) {
    throw new Error(
      formatUserError(error, 'Impossible de charger les messages pour le moment.'),
    );
  }

  return (data ?? []) as BookingMessage[];
}

export async function sendMessage(
  bookingId: string,
  content: string,
): Promise<BookingMessage> {
  const client = requireSupabase();
  const {
    data: {user},
    error: authError,
  } = await client.auth.getUser();
  if (authError || !user) {
    throw new Error('Authentification requise');
  }

  const trimmed = content.trim();
  if (!trimmed || trimmed.length > 2000) {
    throw new Error('Le message doit contenir entre 1 et 2000 caractères');
  }

  const {data, error} = await client
    .from('booking_messages')
    .insert({booking_id: bookingId, sender_id: user.id, content: trimmed})
    .select('id, booking_id, sender_id, content, read_at, created_at')
    .single();

  if (error) {
    throw new Error(
      formatUserError(error, 'Impossible d’envoyer votre message pour le moment.'),
    );
  }

  return data as BookingMessage;
}

export async function markMessagesRead(bookingId: string): Promise<void> {
  const client = requireSupabase();
  const {
    data: {user},
  } = await client.auth.getUser();
  if (!user) return;

  await client
    .from('booking_messages')
    .update({read_at: new Date().toISOString()})
    .eq('booking_id', bookingId)
    .neq('sender_id', user.id)
    .is('read_at', null);
}

export function subscribeToMessages(
  bookingId: string,
  onNewMessage: (msg: BookingMessage) => void,
): () => void {
  const client = requireSupabase();
  const channel = client
    .channel(`booking-messages-${bookingId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'booking_messages',
        filter: `booking_id=eq.${bookingId}`,
      },
      (payload) => {
        if (payload.new) {
          onNewMessage(payload.new as BookingMessage);
        }
      },
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}
