import type { SanityClient } from '@sanity/client';
import type { PendingMedia } from '../core/convert.ts';

const maxBytes = { image: 20 * 1024 * 1024, video: 200 * 1024 * 1024 };

async function download({ url, kind }: PendingMedia) {
  if (new URL(url).protocol !== 'https:') throw new Error(`${url} must use HTTPS`);
  const response = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`${url} returned HTTP ${response.status}`);
  const type = response.headers.get('content-type') ?? '';
  if (!type.startsWith(kind === 'image' ? 'image/' : 'video/')) throw new Error(`${url} is ${type || 'not'} a ${kind}`);
  const body = Buffer.from(await response.arrayBuffer());
  if (body.byteLength > maxBytes[kind]) throw new Error(`${url} is larger than ${maxBytes[kind] / 1024 / 1024} MB`);
  return { body, type };
}

/**
 * Uploads each source URL once per dataset. An asset already uploaded from the same URL is reused,
 * and Sanity deduplicates identical files by content hash.
 */
export async function uploadMedia(client: SanityClient, media: readonly PendingMedia[], log: (line: string) => void) {
  const assets: Record<string, string> = {};
  if (!media.length) return assets;
  const existing = await client.fetch<{ _id: string; url: string }[]>(
    '*[_type in ["sanity.imageAsset", "sanity.fileAsset"] && source.name == "massic" && source.id in $urls]{_id, "url": source.id}',
    { urls: media.map(({ url }) => url) }
  );
  for (const { _id, url } of existing) assets[url] = _id;
  for (const item of media) {
    if (assets[item.url]) continue;
    const { body, type } = await download(item);
    const filename = decodeURIComponent(new URL(item.url).pathname.split('/').pop() || item.kind);
    const asset = await client.assets.upload(item.kind === 'image' ? 'image' : 'file', body, {
      filename,
      contentType: type,
      source: { name: 'massic', id: item.url, url: item.url },
    });
    assets[item.url] = asset._id;
    log(`Uploaded ${item.url} → ${asset._id}`);
  }
  return assets;
}
