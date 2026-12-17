/**
 * Shapes reel rows for API responses. Storage keys, filesystem paths and
 * other internal fields never leave this module.
 */
import { signFileToken } from '../auth/crypto.js';
import { config } from '../config.js';
import { reelsRoot } from './media.js';

export type ReelVariant = 'video' | 'thumbnail' | 'original';
/** Token "bucket" names for signed previews (distinct from the /files buckets, which reject them). */
export const REEL_TOKEN_BUCKET: Record<ReelVariant, string> = { video: 'reel-video', thumbnail: 'reel-thumbnail', original: 'reel-original' };

const base = () => config.reelsPublicBaseUrl;
export const publicVideoUrl = (id: string) => `${base()}/v1/reels/${id}/video`;
export const publicThumbnailUrl = (id: string) => `${base()}/v1/reels/${id}/thumbnail`;

/** Short-lived link to a reel file that isn't public (host/admin preview). */
export async function signedReelUrl(id: string, variant: ReelVariant, ttlSeconds = 600) {
  const token = await signFileToken(REEL_TOKEN_BUCKET[variant], id, ttlSeconds);
  const route = variant === 'thumbnail' ? 'thumbnail' : variant === 'original' ? 'original' : 'video';
  return `${base()}/v1/reels/${id}/${route}?token=${encodeURIComponent(token)}`;
}

/** Row of public.published_reels (+ optional viewer flags) -> public card. */
export function publicReel(r: Record<string, any>) {
  return {
    id: r.reel_id,
    caption: r.caption,
    duration_seconds: r.duration_seconds,
    width: r.width,
    height: r.height,
    published_at: r.published_at,
    playback_url: publicVideoUrl(r.reel_id),
    thumbnail_url: publicThumbnailUrl(r.reel_id),
    mime_type: 'video/mp4',
    stats: { likes: r.like_count, views: r.view_count, saves: r.save_count, shares: r.share_count },
    viewer: r.liked === undefined ? null : { liked: !!r.liked, saved: !!r.saved },
    property: {
      id: r.property_id,
      title: r.property_title,
      type: r.property_type,
      city: r.city,
      country_code: r.country_code,
      location: `${r.city}, ${r.country_code}`,
      capacity: r.capacity,
      verified: r.property_verified,
    },
  };
}

export type ReelStatus = 'archived' | 'failed' | 'processing' | 'rejected' | 'approved' | 'pending_review';

export function reelStatus(r: Record<string, any>): ReelStatus {
  if (r.archived_at) return 'archived';
  if (r.processing_status === 'failed') return 'failed';
  if (r.processing_status !== 'ready') return 'processing';
  if (r.moderation_status === 'rejected') return 'rejected';
  if (r.moderation_status === 'approved') return 'approved';
  return 'pending_review';
}

/** Removes absolute paths from tool output before it is stored or shown. */
export function scrubPaths(text: string) {
  const variants = [reelsRoot, reelsRoot.replace(/\\/g, '/')];
  let out = text;
  for (const v of variants) out = out.split(v).join('<reels>');
  return out;
}

/** What a host sees: friendly processing errors only (validation reasons are our own wording). */
function hostProcessingMessage(r: Record<string, any>) {
  const e: string | null = r.processing_error;
  if (!e) return null;
  if (e.startsWith('invalid_video:')) return e.slice('invalid_video:'.length).trim();
  if (r.processing_status === 'failed') return 'Processing failed. Please try uploading the video again.';
  return 'Processing is delayed; it will be retried automatically.';
}

export async function hostReel(r: Record<string, any>) {
  const ready = r.processing_status === 'ready';
  return {
    id: r.id,
    property_id: r.property_id,
    caption: r.caption,
    status: reelStatus(r),
    processing_status: r.processing_status,
    processing_message: hostProcessingMessage(r),
    moderation_status: r.moderation_status,
    rejection_reason: r.rejection_reason,
    is_published: r.is_published,
    published_at: r.published_at,
    archived_at: r.archived_at,
    original_filename: r.original_filename,
    file_size_bytes: r.file_size_bytes,
    duration_seconds: r.duration_seconds,
    width: r.width,
    height: r.height,
    stats: { likes: r.like_count, views: r.view_count, saves: r.save_count, shares: r.share_count },
    preview: ready
      ? { video_url: await signedReelUrl(r.id, 'video'), thumbnail_url: await signedReelUrl(r.id, 'thumbnail'), expires_in: 600 }
      : null,
    created_at: r.created_at,
    updated_at: r.updated_at,
  };
}

export async function adminReel(r: Record<string, any>, withOriginal = false) {
  const ready = r.processing_status === 'ready';
  return {
    id: r.id,
    property_id: r.property_id,
    property_title: r.property_title,
    property_city: r.property_city,
    property_status: r.property_status,
    host_user_id: r.host_user_id,
    host_name: r.host_name,
    host_email: r.host_email,
    caption: r.caption,
    status: reelStatus(r),
    processing_status: r.processing_status,
    processing_error: r.processing_error ? scrubPaths(r.processing_error) : null,
    processed_at: r.processed_at,
    moderation_status: r.moderation_status,
    rejection_reason: r.rejection_reason,
    reviewed_by: r.reviewed_by,
    reviewed_at: r.reviewed_at,
    is_published: r.is_published,
    published_at: r.published_at,
    archived_at: r.archived_at,
    original_filename: r.original_filename,
    file_size_bytes: r.file_size_bytes,
    processed_size_bytes: r.processed_size_bytes,
    duration_seconds: r.duration_seconds,
    width: r.width,
    height: r.height,
    stats: { likes: r.like_count, views: r.view_count, saves: r.save_count, shares: r.share_count },
    preview: {
      video_url: ready ? await signedReelUrl(r.id, 'video') : null,
      thumbnail_url: ready ? await signedReelUrl(r.id, 'thumbnail') : null,
      original_url: withOriginal ? await signedReelUrl(r.id, 'original') : null,
      expires_in: 600,
    },
    created_at: r.created_at,
    updated_at: r.updated_at,
  };
}
