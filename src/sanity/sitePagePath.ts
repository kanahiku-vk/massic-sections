import type { ValidationContext } from 'sanity';
import { object } from '../core/links.ts';
import {
  normalizePublishingPath,
  publishingRouteId,
  publishingRouteType,
  type PublishingRoute,
} from '../core/publishing.ts';

export type MassicSitePagePathOptions = {
  /** @deprecated Every URL the site serves is protected by its route claim since 0.6. */
  nativePagePaths?: readonly string[];
  isReservedPath?: (path: string) => boolean;
};

/**
 * Validate a sitePage address. A page Massic published may use any URL its route claim owns, including the homepage
 * and URLs the site serves itself. A hand-made page needs a free path.
 */
export function createMassicSitePagePathValidator({
  nativePagePaths = [],
  isReservedPath,
}: MassicSitePagePathOptions = {}) {
  const native = new Set(nativePagePaths.flatMap((path) => normalizePublishingPath(path) ?? []));
  const unavailable = 'Enter a full, available path with a trailing slash';
  const reserved = 'This URL is already served by the website. Start the replacement in Massic.';

  return (value: unknown, context: ValidationContext): true | string | Promise<true | string> => {
    if (typeof value !== 'string' || normalizePublishingPath(value) !== value) return unavailable;
    const id = context.document?._id?.replace(/^drafts\./, '');
    const source = object(context.document?.massicSource);
    const published = Boolean(
      id && typeof source.publicationId === 'string' && source.publicationId && source.publicationPath === value
    );
    if (!published) {
      if (value === '/' || native.has(value)) return reserved;
      return isReservedPath?.(value) ? unavailable : true;
    }

    return (async () => {
      const client = context.getClient({ apiVersion: '2025-02-19' }).withConfig({ perspective: 'raw', useCdn: false });
      const route = await client.getDocument<PublishingRoute>(await publishingRouteId(value));
      return (
        (route?._type === publishingRouteType &&
          ['page', 'replacement'].includes(route.kind) &&
          route.path === value &&
          route.documentId === id &&
          route.documentType === 'sitePage') ||
        reserved
      );
    })();
  };
}
