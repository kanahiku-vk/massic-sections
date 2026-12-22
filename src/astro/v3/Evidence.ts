import { object, text, webUrl, type RenderOptions, type Data } from '../types.ts';

export function visiblePhoto(item: Data, options?: RenderOptions) {
  return Boolean(text(item.caption) || text(item.label) || asset(item.image_ref, options));
}

export const values = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
export const lines = (value: unknown) => values(value).map(text).filter(Boolean);
export const display = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? String(value) : text(value);

export function asset(value: unknown, options?: RenderOptions) {
  const media = object(value);
  if (!Object.keys(media).length) return;
  return webUrl(options?.resolveAsset?.(text(object(media.asset)._ref), media));
}

export function rating(value: unknown) {
  const score = Number(display(value));
  return score > 0 && score <= 5 ? score : undefined;
}
