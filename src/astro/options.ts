import type { MassicConfig } from '../core/config.ts';
import { imageGeometry, object, unitValue, videoRef } from '../core/links.ts';
import type { AssetResolver, RenderOptions } from './types.ts';

/** Sanity CDN URLs for asset references, applying the Studio crop and hotspot. */
export function createSanityAssetResolver(projectId: string, dataset: string): AssetResolver {
  if (!/^[a-z0-9]+$/.test(projectId) || !/^[a-z0-9_-]+$/.test(dataset)) return () => undefined;
  return (reference, media) => {
    const image = imageGeometry(reference, media);
    if (image) {
      const { id, sourceWidth, sourceHeight, format, rect } = image;
      const url = new URL(
        `https://cdn.sanity.io/images/${projectId}/${dataset}/${id}-${sourceWidth}x${sourceHeight}.${format}`
      );
      url.searchParams.set('auto', 'format');
      if (rect) url.searchParams.set('rect', rect);
      const hotspot = object(media.hotspot);
      if (typeof hotspot.x === 'number' && typeof hotspot.y === 'number') {
        url.searchParams.set('fp-x', String(unitValue(hotspot.x)));
        url.searchParams.set('fp-y', String(unitValue(hotspot.y)));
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
