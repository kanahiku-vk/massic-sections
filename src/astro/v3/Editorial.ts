import { object, records, safeHref, text, webUrl, type Data, type RenderOptions } from '../types.ts';
import { markdownBlocks } from '../../core/markdown.ts';

// Decide layout from the same safe URL that Media will render, not from an asset brief or a dangling reference.
export function editorialMedia(value: unknown, options?: RenderOptions) {
  const media = object(value);
  if (!Object.keys(media).length) return;
  const src = webUrl(options?.resolveAsset?.(text(object(media.asset)._ref), media));
  if (src) return { value: media, resolveAsset: () => src };
}

export function editorialBody(value: unknown, key: string): Data[] {
  if (Array.isArray(value)) return records(value).filter((block) => block._type === 'block');
  const source = text(value);
  if (!source) return [];
  try {
    return markdownBlocks(source, key, safeHref);
  } catch {
    // Publishing validates Markdown. A malformed Studio edit should still render as escaped text.
    return [{ _type: 'block', children: [{ text: source }] }];
  }
}
