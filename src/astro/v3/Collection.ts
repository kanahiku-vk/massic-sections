import { markdownBlocks } from '../../core/markdown.ts';
import { object, records, safeHref, text, webUrl, type RenderOptions } from '../types.ts';

export const strings = (value: unknown): string[] => (Array.isArray(value) ? value.map(text).filter(Boolean) : []);
export const href = (value: unknown) => safeHref(object(value).href);

export function picture(value: unknown, options?: RenderOptions) {
  const media = object(value);
  if (!Object.keys(media).length) return;
  const src = webUrl(options?.resolveAsset?.(text(object(media.asset)._ref), media));
  if (src) return { value: media, resolveAsset: () => src };
}

export function prose(value: unknown) {
  if (Array.isArray(value)) return records(value).filter((block) => block._type === 'block');
  const source = text(value);
  if (!source) return [];
  try {
    return markdownBlocks(source, 'collection', safeHref);
  } catch {
    // Preserve readable text for unsupported or invalid Markdown in Studio edits.
    return [{ _type: 'block', children: [{ text: source }] }];
  }
}
