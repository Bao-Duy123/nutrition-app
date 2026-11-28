import { supabase, logSupabaseError, logUnexpectedError } from './supabase';
import { Profile } from '../types/database';

export interface ProfileServiceResponse<T> {
  data: T | null;
  error: any | null;
}

/**
 * Lấy thông tin profile người dùng theo userId
 */
export const getProfile = async (userId: string): Promise<ProfileServiceResponse<Profile>> => {
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      logSupabaseError('profileService.getProfile', error);
      return { data: null, error };
    }
    return { data: data as Profile, error: null };
  } catch (err) {
    logUnexpectedError('profileService.getProfile', err);
    return { data: null, error: err };
  }
};

/**
 * Upsert thông tin profile người dùng, tự động thêm updated_at
 */
export const upsertProfile = async (
  profile: Pick<Profile, 'id'> & Partial<Omit<Profile, 'id'>>
): Promise<ProfileServiceResponse<Profile>> => {
  try {
    const payload = {
      ...profile,
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from('profiles')
      .upsert(payload, { onConflict: 'id' })
      .select()
      .single();

    if (error) {
      logSupabaseError('profileService.upsertProfile', error);
      return { data: null, error };
    }
    return { data: data as Profile, error: null };
  } catch (err) {
    logUnexpectedError('profileService.upsertProfile', err);
    return { data: null, error: err };
  }
};

/**
 * Cập nhật thông tin profile của người dùng
 */
export const updateProfile = async (
  userId: string,
  updates: Partial<Profile>
): Promise<ProfileServiceResponse<Profile>> => {
  try {
    const payload = {
      ...updates,
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from('profiles')
      .update(payload)
      .eq('id', userId)
      .select()
      .single();

    if (error) {
      logSupabaseError('profileService.updateProfile', error);
      return { data: null, error };
    }
    return { data: data as Profile, error: null };
  } catch (err) {
    logUnexpectedError('profileService.updateProfile', err);
    return { data: null, error: err };
  }
};

export interface AvatarUploadInput {
  uri: string;
  mimeType?: string | null;
  base64?: string | null;
}

const AVATAR_BUCKET = 'avatars';
const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

const base64ToArrayBuffer = (base64: string): ArrayBuffer => {
  const cleaned = base64.replace(/[^A-Za-z0-9+/=]/g, '');
  const padding = cleaned.endsWith('==') ? 2 : cleaned.endsWith('=') ? 1 : 0;
  const byteLength = Math.floor((cleaned.length * 3) / 4) - padding;
  const bytes = new Uint8Array(byteLength);

  let byteIndex = 0;
  for (let i = 0; i < cleaned.length; i += 4) {
    const c1 = BASE64_CHARS.indexOf(cleaned[i]);
    const c2 = BASE64_CHARS.indexOf(cleaned[i + 1]);
    const c3 = cleaned[i + 2] === '=' ? 0 : BASE64_CHARS.indexOf(cleaned[i + 2]);
    const c4 = cleaned[i + 3] === '=' ? 0 : BASE64_CHARS.indexOf(cleaned[i + 3]);

    const triplet = (c1 << 18) | (c2 << 12) | (c3 << 6) | c4;
    if (byteIndex < byteLength) bytes[byteIndex++] = (triplet >> 16) & 0xff;
    if (byteIndex < byteLength) bytes[byteIndex++] = (triplet >> 8) & 0xff;
    if (byteIndex < byteLength) bytes[byteIndex++] = triplet & 0xff;
  }

  return bytes.buffer;
};

const resolveImageMimeAndExt = (
  uri: string,
  mimeType?: string | null
): { contentType: string; ext: 'jpg' | 'png' | 'webp' } => {
  const normalizedMime = (mimeType || '').toLowerCase();
  if (normalizedMime === 'image/png') return { contentType: 'image/png', ext: 'png' };
  if (normalizedMime === 'image/webp') return { contentType: 'image/webp', ext: 'webp' };
  if (normalizedMime === 'image/jpeg' || normalizedMime === 'image/jpg') {
    return { contentType: 'image/jpeg', ext: 'jpg' };
  }

  const lowerUri = uri.toLowerCase().split('?')[0];
  if (lowerUri.endsWith('.png')) return { contentType: 'image/png', ext: 'png' };
  if (lowerUri.endsWith('.webp')) return { contentType: 'image/webp', ext: 'webp' };
  return { contentType: 'image/jpeg', ext: 'jpg' };
};

const mapStorageErrorMessage = (error: any): string => {
  const raw = String(error?.message || '').toLowerCase();
  if (raw.includes('bucket not found') || raw.includes('not found')) {
    return 'Bucket lưu trữ ảnh đại diện (avatars) chưa được khởi tạo trên Supabase Storage. Vui lòng chạy lại tệp supabase/rls.sql trên Supabase SQL Editor.';
  }
  if (raw.includes('row-level security') || raw.includes('unauthorized') || error?.statusCode === '403') {
    return 'Chưa có quyền tải ảnh lên Supabase Storage. Vui lòng kiểm tra policy RLS cho bucket avatars trong supabase/rls.sql.';
  }
  if (raw.includes('payload too large') || raw.includes('size')) {
    return 'Ảnh quá lớn (tối đa 5MB). Vui lòng chọn ảnh có dung lượng nhỏ hơn.';
  }
  return error?.message || 'Không thể tải ảnh đại diện lên máy chủ.';
};

/**
 * Tải ảnh đại diện lên Supabase Storage (bucket avatars/<userId>/avatar.<ext>)
 * và cập nhật profiles.avatar_url
 */
export const uploadUserAvatar = async (
  userId: string,
  asset: AvatarUploadInput
): Promise<ProfileServiceResponse<Profile>> => {
  try {
    const { contentType, ext } = resolveImageMimeAndExt(asset.uri, asset.mimeType);
    const filePath = `${userId}/avatar.${ext}`;

    let fileData: ArrayBuffer;
    if (asset.base64) {
      fileData = base64ToArrayBuffer(asset.base64);
    } else {
      const response = await fetch(asset.uri);
      fileData = await response.arrayBuffer();
    }

    const { error: uploadError } = await supabase.storage
      .from(AVATAR_BUCKET)
      .upload(filePath, fileData, {
        contentType,
        upsert: true,
        cacheControl: '3600',
      });

    if (uploadError) {
      logSupabaseError('storage.avatars.upload', uploadError);
      return {
        data: null,
        error: { ...uploadError, message: mapStorageErrorMessage(uploadError) },
      };
    }

    const { data: publicUrlData } = supabase.storage.from(AVATAR_BUCKET).getPublicUrl(filePath);
    const avatarUrl = `${publicUrlData.publicUrl}?t=${Date.now()}`;

    return await updateProfile(userId, { avatar_url: avatarUrl });
  } catch (err: any) {
    logUnexpectedError('profileService.uploadUserAvatar', err);
    return {
      data: null,
      error: { message: err?.message || 'Không thể xử lý ảnh đại diện.' },
    };
  }
};

/**
 * Xóa ảnh đại diện khỏi Supabase Storage và đặt profiles.avatar_url = null
 */
export const removeUserAvatar = async (
  userId: string
): Promise<ProfileServiceResponse<Profile>> => {
  try {
    await supabase.storage
      .from(AVATAR_BUCKET)
      .remove([`${userId}/avatar.jpg`, `${userId}/avatar.png`, `${userId}/avatar.webp`])
      .catch(() => {});

    return await updateProfile(userId, { avatar_url: null });
  } catch (err: any) {
    logUnexpectedError('profileService.removeUserAvatar', err);
    return {
      data: null,
      error: { message: err?.message || 'Không thể xóa ảnh đại diện.' },
    };
  }
};

/**
 * Gọi RPC backend để xóa auth user và dữ liệu liên quan.
 * Hàm SQL/RPC sẽ được triển khai trên Supabase; client không dùng service-role key.
 */
export const deleteCurrentUserAccount = async (): Promise<{ error: any | null }> => {
  try {
    const { error } = await supabase.rpc('delete_user_account');
    if (error) {
      logSupabaseError('profileService.deleteCurrentUserAccount', error);
      return { error };
    }
    return { error: null };
  } catch (error) {
    logUnexpectedError('profileService.deleteCurrentUserAccount', error);
    return { error };
  }
};
