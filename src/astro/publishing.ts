import { isMassicSection, registryVersion } from '../core/catalog.ts';
import {
  hasPublishingDocumentNames,
  normalizePublishingPath,
  publishingDocumentPrefix,
  publishingRouteId,
  publishingRouteType,
  type PublishingRoute,
} from '../core/publishing.ts';
import config from 'virtual:massic/config';
import publishing, { nativePagePaths, rendererVersion } from 'virtual:massic/publishing';
import { getMassicPage, getSanityReader, type MassicPageData } from './content.ts';

export type MassicPublishingPath = {
  pattern: string;
  pathname: string | null;
  regexp: string;
  type: string;
  prerendered: boolean;
};

export type MassicPublishingSettings = {
  workspace: string;
  profile: string;
  replacementPaths: string[];
  routes: MassicPublishingPath[];
  servesPages: boolean;
  blogRoute?: string;
  reservedPaths: string[];
  trailingSlash: 'always' | 'never';
};

type PublishedDocument = MassicPageData & {
  _id: string;
  _type: string;
  _rev: string;
  slug?: { current?: string };
};

export type MassicPublication = { page: MassicPageData } | { blogDocumentId: string } | { redirect: string };

const normalized = normalizePublishingPath;
const bare = (path: string) => path.replace(/\/$/, '') || '/';
const reader = () => getSanityReader()?.withConfig({ maxRetries: 0, timeout: 2500 });
const siteReady = () =>
  publishing &&
  hasPublishingDocumentNames(config.documents) &&
  Boolean(config.sanity.projectId && config.sanity.dataset);
const blogSlug = (path: string) => /^\/blog\/([a-z0-9]+(?:-[a-z0-9]+)*)\/$/.exec(path)?.[1];

/** Registered native URLs, including those currently rendering their original template. */
export function getMassicNativePagePaths(): string[] {
  return [...nativePagePaths];
}

function pathPolicy(path: string) {
  const routes =
    publishing?.routes.filter((route) => {
      if (route.pathname) return (normalized(route.pathname) ?? route.pathname) === path;
      const pattern = new RegExp(route.regexp);
      return pattern.test(path) || pattern.test(bare(path));
    }) ?? [];
  const blogRoute = publishing?.blogRoute;
  const ownBlog = Boolean(
    blogSlug(path) &&
    blogRoute &&
    routes.some((route) => route.pattern === blogRoute && route.type === 'page' && !route.prerendered)
  );
  const native = routes.some((route) => !ownBlog || route.pattern !== blogRoute);
  const reserved =
    (!ownBlog && path.startsWith('/blog/')) ||
    path === '/' ||
    /^\/(?:api|studio|404)(?:\/|$)/.test(path) ||
    config.isReservedPath(path) ||
    Boolean(publishing?.reservedPaths.includes(path)) ||
    routes.some((route) => route.type !== 'page');
  const replaceable =
    native &&
    !reserved &&
    Boolean(publishing?.replacementPaths.includes(path)) &&
    routes.every((route) => !route.prerendered);
  const redirectCapable = !reserved && (replaceable || (!native && (ownBlog || Boolean(publishing?.servesPages))));
  return { ownBlog, native, reserved, replaceable, redirectCapable };
}

function docPath(doc: Pick<PublishedDocument, '_type' | 'path' | 'slug'>) {
  if (doc._type === 'sitePage') return doc.path && normalized(doc.path);
  if (doc._type === 'blogPost' && doc.slug?.current) return normalized(`/blog/${doc.slug.current}/`);
}

function validPage(doc: PublishedDocument) {
  const hero = doc.massicHero ?? [];
  const sections = doc.sections ?? [];
  return Boolean(
    typeof doc.title === 'string' &&
    doc.title.trim() &&
    Array.isArray(hero) &&
    Array.isArray(sections) &&
    hero.length <= 1 &&
    hero.length + sections.length > 0 &&
    [...hero, ...sections].every(isMassicSection)
  );
}

function activeRoute(route: PublishingRoute | undefined | null, path: string) {
  return (
    route?._type === publishingRouteType &&
    route.path === path &&
    /^[a-z0-9_][a-z0-9_.-]{0,127}$/i.test(route.documentId) &&
    !/^(?:drafts\.|versions\.|_\.)/.test(route.documentId) &&
    ['sitePage', 'blogPost'].includes(route.documentType) &&
    ['page', 'replacement', 'redirect'].includes(route.kind)
  );
}

function rendersHere(route: PublishingRoute, doc: PublishedDocument, path: string) {
  const policy = pathPolicy(path);
  if (
    policy.reserved ||
    (policy.native && !policy.replaceable) ||
    route.documentType !== doc._type ||
    route.documentId !== doc._id ||
    docPath(doc) !== path
  )
    return false;
  if (doc._type === 'blogPost') return policy.ownBlog && route.kind === 'page';
  return (
    validPage(doc) &&
    (route.kind === 'replacement'
      ? policy.replaceable
      : route.kind === 'page' && !policy.native && Boolean(publishing?.servesPages))
  );
}

/** Resolves a published route by exact document ID. A missing or invalid replacement falls back to its native route. */
export async function getMassicPublication(pathname: string): Promise<MassicPublication | null> {
  const path = normalized(pathname);
  const client = siteReady() && reader();
  if (!path || !client) return null;
  const policy = pathPolicy(path);
  if (policy.reserved || (policy.native && !policy.replaceable)) return null;

  try {
    const route = await client.getDocument<PublishingRoute>(await publishingRouteId(path));
    if (!route || !activeRoute(route, path)) return null;
    const doc = await client.getDocument<PublishedDocument>(route.documentId);
    if (!doc || doc._type !== route.documentType) return null;
    const canonical = docPath(doc);
    if (route.kind === 'redirect' && policy.redirectCapable && canonical && canonical !== path) {
      const target = await client.getDocument<PublishingRoute>(await publishingRouteId(canonical));
      return target && activeRoute(target, canonical) && rendersHere(target, doc, canonical)
        ? { redirect: canonical }
        : null;
    }
    if (!rendersHere(route, doc, path)) return null;
    return doc._type === 'blogPost' ? { blogDocumentId: doc._id } : { page: doc };
  } catch {
    // A provider outage must leave native content available.
    return null;
  }
}

/** Resolves a native replacement or a page handled by a site's own catch-all. */
export async function resolveMassicPageRequest(pathname: string, { fallback = false } = {}) {
  const publication = await getMassicPublication(pathname);
  if (publication && 'redirect' in publication)
    return { redirect: massicRedirectResponse(publication.redirect), page: null };
  if (publication && 'page' in publication) return { redirect: null, page: publication.page };
  const page = fallback ? await getMassicPage(pathname).catch(() => null) : null;
  return { redirect: null, page };
}

export function massicRedirectResponse(path: string) {
  const safe = normalized(path);
  if (!safe) throw new Error('Invalid Massic redirect destination.');
  return new Response(null, {
    status: 301,
    headers: { Location: publishing?.trailingSlash === 'never' ? bare(safe) : safe, 'Cache-Control': 'no-store' },
  });
}

/** Returns only public capability metadata. Credentials stay in the server-side site config. */
export async function getMassicPublishingCapability(pathname: string | null) {
  const client = siteReady() && reader();
  if (!publishing || !client) return null;
  const { projectId, dataset } = config.sanity;
  const info = {
    protocol: 1,
    projectId,
    dataset,
    rendererVersion,
    registryVersion,
    workspace: publishing.workspace,
    profile: publishing.profile,
    delivery: 'server',
    trailingSlash: publishing.trailingSlash,
  };
  if (pathname === null) return info;
  const path = normalized(pathname);
  if (!path) return null;
  const policy = pathPolicy(path);
  const [blog, redirect] = policy.reserved
    ? [false, false]
    : await Promise.all([
        policy.ownBlog
          ? client.fetch<boolean>('defined(*[_type == "blogPost" && slug.current == $slug][0]._id)', {
              slug: blogSlug(path),
            })
          : false,
        client.fetch<boolean>('defined(*[_type == "redirect" && from in $paths][0]._id)', {
          paths: [path, bare(path)],
        }),
      ]);
  const reserved = policy.reserved || redirect || (!policy.ownBlog && !policy.native && !publishing.servesPages);
  return {
    ...info,
    path,
    reserved,
    native: policy.native || blog,
    nativeDocumentType: blog ? 'blogPost' : null,
    nativeDocumentTypes: blog ? ['blogPost'] : [],
    available: !reserved && !policy.native && !blog,
    replaceable: !reserved && policy.replaceable,
    redirectCapable: !reserved && policy.redirectCapable,
  };
}

/** Paths that have an active, renderable redirect destination. Use to filter a site's existing sitemap. */
export async function getMassicMovedPaths(): Promise<string[]> {
  const client = siteReady() && reader();
  if (!client) return [];
  const routes = await client.fetch<Array<PublishingRoute & { target?: PublishedDocument }>>(
    `*[_type == $type && kind in ["page", "replacement", "redirect"]]{
      ..., kind != "redirect" => {"target": *[_id == ^.documentId][0]{
        _id, _type, title, path, slug, massicHero[]{_type, _key}, sections[]{_type, _key}
      }}
    }`,
    { type: publishingRouteType }
  );
  const destinations = new Map(
    routes.filter((route) => route.kind !== 'redirect').map((route) => [route.documentId, route])
  );
  return routes.flatMap((route) => {
    const path = normalized(route.path);
    if (
      !path ||
      path !== route.path ||
      route.kind !== 'redirect' ||
      !activeRoute(route, path) ||
      !pathPolicy(path).redirectCapable
    )
      return [];
    const destination = destinations.get(route.documentId);
    if (
      !destination?.target ||
      !activeRoute(destination, destination.path) ||
      !rendersHere(destination, destination.target, destination.path)
    )
      return [];
    return [bare(path)];
  });
}

/** Add this filter to the fallback branch of a site's blog query when no route owner is present. */
export const massicLegacyDocumentFilter = `!string::startsWith(_id, "${publishingDocumentPrefix}")`;
