import type { SupabaseClient } from "@supabase/supabase-js";

export const PHOTO_BUCKET = "listing-photos";
export const MAX_PHOTOS_PER_LISTING = 20;
/** Photos are shrunk in the browser to this long edge before upload. */
export const PHOTO_MAX_EDGE = 1600;
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;

const SIGNED_URL_SECONDS = 60 * 60;

/**
 * The photo bucket is private. This turns storage paths into links that work
 * for an hour. The caller's own session decides which paths it may sign, so a
 * path the user may not see comes back without a link.
 */
export async function signedPhotoUrls(
  supabase: SupabaseClient,
  paths: string[],
): Promise<Map<string, string>> {
  const urls = new Map<string, string>();
  const unique = [...new Set(paths)];
  if (unique.length === 0) return urls;
  const { data } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(unique, SIGNED_URL_SECONDS);
  for (const item of data ?? []) {
    if (item.path && item.signedUrl) urls.set(item.path, item.signedUrl);
  }
  return urls;
}
