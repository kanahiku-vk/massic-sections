import type { ValidationContext } from 'sanity';
import { pagePath, object } from '../core/links.ts';
import { publishingRouteId, publishingRouteType, type PublishingRoute } from '../core/publishing.ts';

export type MassicSitePagePathOptions = {
  nativePagePaths?: readonly string[];
  isReservedPath?: (path: string) => boolean;
};

/** Validate a sitePage address, including a native URL owned by a Massic replacement. */
export function createMassicSitePagePathValidator({
  nativePagePaths = [],
  isReservedPath,
}: MassicSitePagePathOptions = {}) {
  const native = new Set(nativePagePaths.map((path) => pagePath(path)));
  const unavailable = 'Enter a full, available path with a trailing slash';

  return (value: unknown, context: ValidationContext): true | string | Promise<true | string> => {
    if (typeof value !== 'string' || pagePath(value) !== value) return unavailable;
    if (!native.has(value)) return isReservedPath?.(value) ? unavailable : true;

    const id = context.document?._id?.replace(/^drafts\./, '');
    const source = object(context.document?.massicSource);
    const reserved = 'This URL is already served by the website. Start the replacement in Massic.';
    if (!id || typeof source.publicationId !== 'string' || !source.publicationId || source.publicationPath !== value) {
      return reserved;
    }

    return (async () => {
      const client = context.getClient({ apiVersion: '2025-02-19' }).withConfig({ perspective: 'raw', useCdn: false });
      const route = await client.getDocument<PublishingRoute>(await publishingRouteId(value));
      return (
        (route?._type === publishingRouteType &&
          route.kind === 'replacement' &&
          route.path === value &&
          route.documentId === id &&
          route.documentType === 'sitePage') ||
        reserved
      );
    })();
  };
}
