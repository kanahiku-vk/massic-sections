import type { MassicConfig } from '../core/config.ts';
import { imageRef, object, videoRef } from '../core/links.ts';
import type { AssetResolver, RenderOptions } from './types.ts';

const ratio = (value: unknown) => (typeof value === 'number' && value >= 0 && value <= 1 ? value : 0);

/** Sanity CDN URLs for asset references, applying the Studio crop and hotspot. */
export function createSanityAssetResolver(projectId: string, dataset: string): AssetResolver {
  if (!/^[a-z0-9]+$/.test(projectId) || !/^[a-z0-9_-]+$/.test(dataset)) return () => undefined;
  return (reference, media) => {
    const image = imageRef.exec(reference);
    if (image) {
      const [, id, width, height, format] = image;
      const url = new URL(`https://cdn.sanity.io/images/${projectId}/${dataset}/${id}-${width}x${height}.${format}`);
      url.searchParams.set('auto', 'format');
      const crop = object(media.crop);
      if (Object.keys(crop).length) {
        const [w, h] = [Number(width), Number(height)];
        const left = Math.round(ratio(crop.left) * w);
        const top = Math.round(ratio(crop.top) * h);
        const cropWidth = Math.round(w - left - ratio(crop.right) * w);
        const cropHeight = Math.round(h - top - ratio(crop.bottom) * h);
        if (cropWidth > 0 && cropHeight > 0) url.searchParams.set('rect', `${left},${top},${cropWidth},${cropHeight}`);
      }
      const hotspot = object(media.hotspot);
      if (typeof hotspot.x === 'number' && typeof hotspot.y === 'number') {
        url.searchParams.set('fp-x', String(ratio(hotspot.x)));
        url.searchParams.set('fp-y', String(ratio(hotspot.y)));
      }
      return url.href;
    }
    const video = videoRef.exec(reference);
    if (video) return `https://cdn.sanity.io/files/${projectId}/${dataset}/${video[1]}.${video[2]}`;
  };
}

export function createRenderOptions(config: MassicConfig): RenderOptions {
  return {
    ...config.render,
    resolveAsset: createSanityAssetResolver(config.sanity.projectId, config.sanity.dataset),
  };
}
