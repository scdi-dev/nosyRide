import {requireSupabase} from '../../lib/supabase';
import {formatUserError} from '../../utils/errorMessages';
import {rpc} from './http';
import type {ProfileRecord, UserContext} from './types';

export async function getMyContext(): Promise<UserContext> {
  return rpc<UserContext>('get_my_context');
}

export async function updateOwnProfile(patch: {
  first_name?: string;
  last_name?: string;
  phone?: string | null;
  avatar_url?: string | null;
  custom_data?: Record<string, unknown>;
}): Promise<ProfileRecord> {
  const client = requireSupabase();
  const {
    data: {user},
    error: authError,
  } = await client.auth.getUser();
  if (authError || !user) {
    throw new Error('Authentification requise');
  }

  const {data, error} = await client
    .from('profiles')
    .update(patch)
    .eq('id', user.id)
    .select()
    .single();

  if (error) {
    throw new Error(
      formatUserError(error, 'Impossible de mettre à jour votre profil pour le moment.'),
    );
  }

  return data as ProfileRecord;
}

export async function uploadAvatar(file: File): Promise<string> {
  const client = requireSupabase();
  const {
    data: {user},
    error: authError,
  } = await client.auth.getUser();
  if (authError || !user) {
    throw new Error('Authentification requise');
  }

  const allowed = ['image/jpeg', 'image/png', 'image/webp'];
  if (!allowed.includes(file.type)) {
    throw new Error('Format non supporté (JPG, PNG ou WebP uniquement)');
  }
  if (file.size > 2 * 1024 * 1024) {
    throw new Error('Image trop lourde (2 Mo maximum)');
  }

  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  const path = `${user.id}/avatar.${ext}`;

  const {error: uploadError} = await client.storage
    .from('avatars')
    .upload(path, file, {upsert: true, contentType: file.type});

  if (uploadError) {
    throw new Error(
      formatUserError(
        uploadError,
        'Impossible d’enregistrer votre photo pour le moment.',
        'upload',
      ),
    );
  }

  const {data} = client.storage.from('avatars').getPublicUrl(path);
  const publicUrl = `${data.publicUrl}?t=${Date.now()}`;
  await updateOwnProfile({avatar_url: publicUrl});
  return publicUrl;
}
