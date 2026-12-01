export type Data = Record<string, unknown>;
export type Section = Data & { _key: string; _type: string };

export const object = (value: unknown): Data =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Data) : {};
export const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
export const records = (value: unknown): Data[] => (Array.isArray(value) ? value.map(object) : []);

export function safeHref(value: unknown, base?: string): string | undefined {
  const href = text(value);
  if (
    !href ||
    href.startsWith('//') ||
    [...href].some(
      (character) => character.charCodeAt(0) <= 32 || character.charCodeAt(0) === 127 || character === '\\'
    )
  )
    return;
  if (href.startsWith('#')) return href;
  if (href.startsWith('/') && !base) return href;
  try {
    const url = new URL(href, base);
    if (['http:', 'https:', 'mailto:', 'tel:'].includes(url.protocol) && !url.username && !url.password) {
      return url.href;
    }
  } catch {
    return;
  }
}

export function webUrl(value: unknown, base?: string): string | undefined {
  const href = safeHref(value, base);
  return href && /^https?:\/\//.test(href) ? href : undefined;
}

export function pagePath(value: string): string | undefined {
  if (!/^\/(?:[a-z0-9]+(?:-[a-z0-9]+)*\/)*[a-z0-9]+(?:-[a-z0-9]+)*\/?$/.test(value)) return;
  return value.endsWith('/') ? value : value + '/';
}

export const blogSlug = (value: string) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);

export const imageRef = /^image-([a-z0-9]+)-(\d+)x(\d+)-([a-z0-9]+)$/i;
export const videoRef = /^file-([a-z0-9]+)-(mp4|webm|ogv|mov)$/i;
