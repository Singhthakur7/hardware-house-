import { supabase } from '../lib/supabaseClient';

// Verified Cloudinary cloud name matching existing project configuration (src/services/videoUploadService.ts)
export const CLOUDINARY_CLOUD_NAME = 'dibcnnwfe';
// Unsigned Cloudinary upload preset (replace with a dedicated unsigned image preset if preferred)
export const CLOUDINARY_BANNER_UPLOAD_PRESET = 'Hardware House video';
export const CLOUDINARY_BANNER_IMAGE_ENDPOINT = `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`;
export const MAX_BANNER_IMAGE_MB = 10;
export const MAX_BANNER_IMAGE_BYTES = MAX_BANNER_IMAGE_MB * 1024 * 1024;

export interface StorefrontBanner {
  id: string;
  imageUrl: string;
  title: string;
  targetLink: string;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
}

export interface BannerImageUploadResult {
  secureUrl: string;
  publicId: string;
}

export interface CreateBannerInput {
  imageUrl: string;
  title?: string;
  targetLink?: string;
  sortOrder?: number;
  isActive?: boolean;
}

function mapBannerRow(row: Record<string, unknown>): StorefrontBanner {
  const parsedSort = Number(row.sort_order ?? 0);
  return {
    id: String(row.id || ''),
    imageUrl: String(row.image_url || ''),
    title: String(row.title || ''),
    targetLink: String(row.target_link || ''),
    sortOrder: Number.isFinite(parsedSort) ? Math.trunc(parsedSort) : 0,
    isActive: row.is_active !== false,
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

function isMissingBannersTableError(
  err: { code?: string; message?: string } | null
): boolean {
  if (!err) return false;
  const msg = String(err.message || '').toLowerCase();
  return (
    err.code === '42P01' ||
    err.code === 'PGRST204' ||
    err.code === 'PGRST205' ||
    (msg.includes('banners') && msg.includes('does not exist')) ||
    msg.includes('could not find the table') ||
    msg.includes('schema cache')
  );
}

/**
 * Uploads a storefront banner image directly to Cloudinary using an unsigned upload preset
 * and returns its HTTPS `secure_url`.
 */
export async function uploadBannerImageToCloudinary(
  file: File
): Promise<BannerImageUploadResult> {
  if (!file.type || !file.type.startsWith('image/')) {
    throw new Error('Please select a valid image file (JPG, PNG, or WebP).');
  }

  if (file.size > MAX_BANNER_IMAGE_BYTES) {
    throw new Error(
      `Banner image exceeds the ${MAX_BANNER_IMAGE_MB} MB limit. Please compress or choose a smaller image.`
    );
  }

  const formData = new FormData();
  formData.append('file', file);
  formData.append('upload_preset', CLOUDINARY_BANNER_UPLOAD_PRESET);

  let response: Response;
  try {
    response = await fetch(CLOUDINARY_BANNER_IMAGE_ENDPOINT, {
      method: 'POST',
      body: formData,
    });
  } catch {
    throw new Error(
      'Network error while uploading banner image to Cloudinary. Please try again.'
    );
  }

  let parsed: {
    secure_url?: string;
    url?: string;
    public_id?: string;
    error?: { message?: string };
  } | null = null;

  try {
    parsed = (await response.json()) as {
      secure_url?: string;
      url?: string;
      public_id?: string;
      error?: { message?: string };
    };
  } catch {
    parsed = null;
  }

  if (!response.ok) {
    const cloudMsg = parsed?.error?.message;
    throw new Error(
      cloudMsg
        ? `Cloudinary upload failed: ${cloudMsg}`
        : 'Unable to upload banner image to Cloudinary right now. Please try again.'
    );
  }

  const secureUrl = parsed?.secure_url || parsed?.url || '';
  if (!secureUrl) {
    throw new Error('Cloudinary upload did not return a valid image URL.');
  }

  return {
    secureUrl,
    publicId: parsed?.public_id || '',
  };
}

/**
 * Fetches all saved banners (active and inactive) for Super Admin management,
 * ordered by sort_order ascending then newest first.
 */
export async function fetchAllBanners(): Promise<StorefrontBanner[]> {
  const { data, error } = await supabase
    .from('banners')
    .select('*')
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: false });

  if (error) {
    if (isMissingBannersTableError(error)) {
      throw new Error(
        'Table "banners" not found yet. Run the Banners SQL migration in Supabase SQL Editor.'
      );
    }
    throw new Error(error.message || 'Could not load banners.');
  }

  return ((data || []) as Record<string, unknown>[]).map(mapBannerRow);
}

/**
 * Fetches only active banners ordered by sort_order ascending then newest first.
 * Gracefully returns an empty array if the table has not been migrated yet.
 */
export async function fetchActiveBanners(): Promise<StorefrontBanner[]> {
  const { data, error } = await supabase
    .from('banners')
    .select('*')
    .eq('is_active', true)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: false });

  if (error) {
    if (isMissingBannersTableError(error)) {
      return [];
    }
    throw new Error(error.message || 'Could not load active banners.');
  }

  return ((data || []) as Record<string, unknown>[]).map(mapBannerRow);
}

/**
 * Inserts a new banner record into the Supabase `banners` table.
 */
export async function createBanner(
  input: CreateBannerInput
): Promise<StorefrontBanner> {
  const cleanUrl = String(input.imageUrl || '').trim();
  if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) {
    throw new Error('Please upload a banner image before saving.');
  }

  const parsedOrder = Number(input.sortOrder ?? 0);
  const safeSortOrder = Number.isFinite(parsedOrder)
    ? Math.trunc(parsedOrder)
    : 0;

  const payload = {
    image_url: cleanUrl,
    title: String(input.title || '').trim(),
    target_link: String(input.targetLink || '').trim(),
    sort_order: safeSortOrder,
    is_active: input.isActive !== false,
  };

  const { data, error } = await supabase
    .from('banners')
    .insert(payload)
    .select('*')
    .single();

  if (error || !data) {
    if (isMissingBannersTableError(error)) {
      throw new Error(
        'Table "banners" not found yet. Run the Banners SQL migration in Supabase SQL Editor.'
      );
    }
    throw new Error(error?.message || 'Could not save banner.');
  }

  return mapBannerRow(data as Record<string, unknown>);
}

/**
 * Toggles a banner's `is_active` status in Supabase.
 */
export async function toggleBannerStatus(
  id: string,
  isActive: boolean
): Promise<StorefrontBanner> {
  const { data, error } = await supabase
    .from('banners')
    .update({ is_active: isActive })
    .eq('id', id)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Could not update banner status.');
  }

  return mapBannerRow(data as Record<string, unknown>);
}

/**
 * Deletes a banner record from Supabase by ID.
 */
export async function deleteBanner(id: string): Promise<void> {
  const { error } = await supabase.from('banners').delete().eq('id', id);

  if (error) {
    throw new Error(error.message || 'Could not delete banner.');
  }
}

export const bannerService = {
  uploadBannerImageToCloudinary,
  fetchAllBanners,
  fetchActiveBanners,
  createBanner,
  toggleBannerStatus,
  deleteBanner,
};
