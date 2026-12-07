const STILL_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);

export const isStillPhoto = (media) => STILL_MIMES.has(media?.mime);

export function splitStoredMedia(record) {
  const result = { photos: [], animations: [], unknown: [] };
  const metadata = new Map((Array.isArray(record?.photo_media) ? record.photo_media : [])
    .filter(item => typeof item?.id === "string" && typeof item.mime === "string")
    .map(item => [item.id, item.mime]));
  for (const id of Array.isArray(record?.photos) ? record.photos : []) {
    if (typeof id !== "string") continue;
    const media = { id, mime: metadata.get(id) ?? null };
    if (isStillPhoto(media)) result.photos.push(media);
    else if (media.mime === "image/gif") result.animations.push(media);
    else result.unknown.push(media);
  }
  return result;
}
