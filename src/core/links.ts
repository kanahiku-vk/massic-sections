export type Data = Record<string, unknown>;
export type Section = Data & { _key: string; _type: string };

export const object = (value: unknown): Data =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Data) : {};
export const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
export const records = (value: unknown): Data[] => (Array.isArray(value) ? value.map(object) : []);

export function safeHref(value: unknown, base?: string): string | undefined {
  const href = text(value);
  // Display-formatted phone numbers are common in generated CTAs. Never strip spaces from other URLs.
  if (/^tel: *\+?[0-9(). -]+$/i.test(href)) {
    const number = href.slice(4).replace(/[(). -]/g, '');
    return /\d/.test(number) ? `tel:${number}` : undefined;
  }
  if (
    !href ||
    /^tel:$/i.test(href) ||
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

/** A Studio crop or hotspot coordinate: a fraction of the image, 0 when missing or out of range. */
export const unitValue = (value: unknown) => (typeof value === 'number' && value >= 0 && value <= 1 ? value : 0);

export type ImageGeometry = {
  id: string;
  format: string;
  /** Source pixel size. */
  sourceWidth: number;
  sourceHeight: number;
  /** Pixel size after the Studio crop. */
  width: number;
  height: number;
  /** Crop rectangle as `left,top,width,height`, when the image has a crop. */
  rect?: string;
};

/** Size and crop of a Sanity image reference such as `image-<id>-1400x928-jpg`. */
export function imageGeometry(reference: string, media: Data): ImageGeometry | undefined {
  const match = imageRef.exec(reference);
  if (!match) return;
  const [, id, w, h, format] = match;
  const [sourceWidth, sourceHeight] = [Number(w), Number(h)];
  const geometry = {
    id,
    format: format.toLowerCase(),
    sourceWidth,
    sourceHeight,
    width: sourceWidth,
    height: sourceHeight,
  };
  const crop = object(media.crop);
  if (!Object.keys(crop).length) return geometry;
  const left = Math.round(unitValue(crop.left) * sourceWidth);
  const top = Math.round(unitValue(crop.top) * sourceHeight);
  const width = Math.round(sourceWidth - left - unitValue(crop.right) * sourceWidth);
  const height = Math.round(sourceHeight - top - unitValue(crop.bottom) * sourceHeight);
  return width > 0 && height > 0 ? { ...geometry, width, height, rect: `${left},${top},${width},${height}` } : geometry;
}
