import { defaultDocuments, type DocumentNames } from './config.ts';
import { pagePath } from './links.ts';

export const publishingRouteType = 'massicPublishingRoute';
export const publishingDocumentPrefix = 'massic-web-v2-';
export const publishingEndpoint = '/api/massic-publishing';
/** Capability protocol. 2 adds the catalog, eligibility per URL and the batch request; protocol 1 fields stay. */
export const publishingProtocol = 2;
/** Internal route the request middleware rewrites a published URL to. Never reachable on its own. */
export const publishingRenderRoute = '/_massic/render';
/** Response header that tells Massic and `massic doctor` how the publishing runtime served a URL. */
export const publishingStateHeader = 'X-Massic-Publishing';

export type PublishingRoute = {
  _id: string;
  _type: typeof publishingRouteType;
  _rev: string;
  path: string;
  documentId: string;
  documentType: string;
  kind: 'page' | 'replacement' | 'redirect' | 'released';
  baseRevision?: string;
};

export type PublicationSource = { publicationId?: string; publicationPath?: string };

export function normalizePublishingPath(path: string): string | undefined {
  if (path === '/') return path;
  const normalized = pagePath(path);
  if (!normalized || normalized.length > 256 || normalized.split('/').some((segment) => segment.length > 63)) return;
  return normalized;
}

export async function publishingRouteId(path: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(path));
  return `massic-publishing-route-${Array.from(new Uint8Array(bytes), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('')}`;
}

export function hasPublishingDocumentNames(documents: DocumentNames) {
  return (Object.keys(defaultDocuments) as (keyof DocumentNames)[]).every(
    (name) => defaultDocuments[name] === documents[name]
  );
}
