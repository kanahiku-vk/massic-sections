import { isMassicSection, registryVersion, sectionIds } from '../core/catalog.ts';
import { PublishingEligibility, type PathEligibility, type SiteRoute } from '../core/eligibility.ts';
import {
  hasPublishingDocumentNames,
  publishingDocumentPrefix,
  publishingProtocol,
  publishingRouteId,
  publishingRouteType,
  type PublishingRoute,
} from '../core/publishing.ts';
import config from 'virtual:massic/config';
import publishing, { nativePagePaths, rendererVersion } from 'virtual:massic/publishing';
import { getMassicPage, getSanityReader, type MassicPageData } from './content.ts';
import { massicStaticArtifacts } from './runtime/static.ts';

export type MassicPublishingPath = SiteRoute;

export type MassicPublishingSettings = {
  workspace: string;
  profile: string;
  routes: SiteRoute[];
  blogRoute?: string;
  reservedPaths: string[];
  redirectPaths: string[];
  staticPaths?: string[];
  guidePath: string | null;
  studioPath: string | null;
  trailingSlash: 'always' | 'never';
  /** The internal render route in the form the site's `trailingSlash` setting matches. */
  renderPath: string;
  /** Serve published `sitePage` documents that have no route claim (pages published before 0.6) on a 404. */
  legacyPages: boolean;
  routing: 'vercel-build-output' | 'server';
};

type PublishedDocument = MassicPageData & {
  _id: string;
  _type: string;
  _rev: string;
  slug?: { current?: string };
  body?: unknown[];
};

export type MassicPublication = { page: MassicPageData } | { blogDocumentId: string } | { redirect: string };

export type MassicPathCapability = PathEligibility & {
  claim: { kind: PublishingRoute['kind']; documentId: string; documentType: string } | null;
  document: { id: string; type: string } | null;
  /** `in-place` updates the Massic document already at the URL; `replacement` overlays a site page; `new` creates one. */
  mode: 'in-place' | 'replacement' | 'new' | null;
};

const bare = PublishingEligibility.bare;
const normalized = PublishingEligibility.normalize;
const reader = () => getSanityReader()?.withConfig({ maxRetries: 0, timeout: 2500 });
const siteReady = () =>
  publishing &&
  hasPublishingDocumentNames(config.documents) &&
  Boolean(config.sanity.projectId && config.sanity.dataset);
const blogSlug = (path: string) => /^\/blog\/([a-z0-9]+(?:-[a-z0-9]+)*)\/$/.exec(path)?.[1];

let rules: PublishingEligibility | undefined;
/** The publishing rules for this deployment, built once from the resolved routes. */
export function getMassicEligibility(): PublishingEligibility | undefined {
  if (!publishing) return;
  rules ??= new PublishingEligibility({
    routes: publishing.routes,
    reservedPaths: publishing.reservedPaths,
    redirectPaths: publishing.redirectPaths,
    staticPaths: publishing.staticPaths,
    guidePath: publishing.guidePath,
    studioPath: publishing.studioPath,
    isReservedPath: (path) => config.isReservedPath(path),
  });
  return rules;
}

/** Registered native URLs (deprecated `nativePages` option). */
export function getMassicNativePagePaths(): string[] {
  return [...nativePagePaths];
}

function ownBlog(path: string) {
  const blogRoute = publishing?.blogRoute;
  if (!blogRoute || !blogSlug(path)) return false;
  return Boolean(
    getMassicEligibility()
      ?.matchingRoutes(path)
      .some((route) => route.pattern === blogRoute && route.type === 'page' && !route.prerendered)
  );
}

function docPath(doc: Pick<PublishedDocument, '_type' | 'path' | 'slug'>) {
  if (doc._type === 'sitePage') return doc.path && normalized(doc.path);
  if (doc._type === 'blogPost' && doc.slug?.current) return normalized(`/blog/${doc.slug.current}/`);
}

function pageData(doc: PublishedDocument): MassicPageData {
  return doc._type === 'blogPost' ? { ...doc, path: docPath(doc) ?? '', sections: doc.body ?? [], blog: true } : doc;
}

function validPage(page: MassicPageData) {
  const hero = page.massicHero ?? [];
  const sections = page.sections ?? [];
  return Boolean(
    typeof page.title === 'string' &&
    page.title.trim() &&
    Array.isArray(hero) &&
    Array.isArray(sections) &&
    hero.length <= 1 &&
    hero.length + sections.length > 0 &&
    [...hero, ...sections].every(isMassicSection)
  );
}

function activeRoute(route: PublishingRoute | undefined | null, path: string): route is PublishingRoute {
  return Boolean(
    route?._type === publishingRouteType &&
    route.path === path &&
    /^[a-z0-9_][a-z0-9_.-]{0,127}$/i.test(route.documentId) &&
    !/^(?:drafts\.|versions\.|_\.)/.test(route.documentId) &&
    ['sitePage', 'blogPost'].includes(route.documentType) &&
    ['page', 'replacement', 'redirect'].includes(route.kind)
  );
}

function rendersHere(route: PublishingRoute, doc: PublishedDocument, path: string) {
  if (!getMassicEligibility()?.check(path).eligible) return false;
  if (route.kind === 'redirect' || route.documentType !== doc._type || route.documentId !== doc._id) return false;
  if (docPath(doc) !== path) return false;
  if (doc._type === 'blogPost' && ownBlog(path)) return true;
  return validPage(pageData(doc));
}

/** Resolves the published claim for one exact URL. Anything missing, invalid or unreachable leaves the site's page. */
export async function getMassicPublication(pathname: string): Promise<MassicPublication | null> {
  const path = normalized(pathname);
  const client = siteReady() && reader();
  if (!path || !client || !getMassicEligibility()?.check(path).eligible) return null;
  try {
    const route = await client.getDocument<PublishingRoute>(await publishingRouteId(path));
    if (!activeRoute(route, path)) return null;
    const doc = await client.getDocument<PublishedDocument>(route.documentId);
    if (!doc || doc._type !== route.documentType) return null;
    const canonical = docPath(doc);
    if (route.kind === 'redirect') {
      if (!canonical || canonical === path) return null;
      const target = await client.getDocument<PublishingRoute>(await publishingRouteId(canonical));
      return activeRoute(target, canonical) && rendersHere(target, doc, canonical) ? { redirect: canonical } : null;
    }
    if (!rendersHere(route, doc, path)) return null;
    if (doc._type === 'blogPost' && ownBlog(path)) return { blogDocumentId: doc._id };
    return { page: pageData(doc) };
  } catch {
    // A provider outage must leave the site's own page available.
    return null;
  }
}

/** A published Massic page with no route claim, served where the site itself has nothing (pages from before 0.6). */
export async function getMassicLegacyPage(pathname: string): Promise<MassicPageData | null> {
  if (!publishing?.legacyPages || !getMassicEligibility()?.check(pathname).eligible) return null;
  const page = await getMassicPage(pathname).catch(() => null);
  return page && validPage(page) ? page : null;
}

/** Resolves a replacement for a site's own route handler. The middleware already does this for every page. */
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

let catalogHash: Promise<string> | undefined;
async function catalogFingerprint() {
  catalogHash ??= crypto.subtle
    .digest('SHA-256', new TextEncoder().encode(`${registryVersion}:${sectionIds.join(',')}`))
    .then((bytes) => Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join(''));
  return catalogHash;
}

/** Site-level capability. Only public metadata: credentials stay in the server-side site config. */
async function siteCapability() {
  if (!publishing) return null;
  const { projectId, dataset } = config.sanity;
  return {
    protocol: publishingProtocol,
    projectId,
    dataset,
    rendererVersion,
    registryVersion,
    catalog: { registryVersion, sectionIds, hash: await catalogFingerprint() },
    workspace: publishing.workspace,
    profile: publishing.profile,
    delivery: 'server',
    routing: publishing.routing,
    trailingSlash: publishing.trailingSlash,
  };
}

type PathFacts = {
  claims: PublishingRoute[];
  pages: { _id: string; path: string }[];
  blogs: { _id: string; slug: string }[];
  redirects: string[];
};

async function pathCapabilities(paths: string[]): Promise<MassicPathCapability[]> {
  const client = reader();
  const rules = getMassicEligibility();
  if (!client || !rules) throw new Error('Massic publishing is not configured.');
  const checks = paths.map((path) => rules.check(path));
  const valid = checks.flatMap((check) => (check.path ? [check.path] : []));
  const ids = await Promise.all(valid.map(publishingRouteId));
  const slugs = valid.flatMap((path) => blogSlug(path) ?? []);
  const facts = valid.length
    ? await client.fetch<PathFacts>(
        `{
          "claims": *[_id in $ids]{_id, _type, _rev, path, documentId, documentType, kind},
          "pages": *[_type == "sitePage" && path in $paths && !(_id in path("drafts.**")) && !(_id in path("versions.**"))]{_id, path},
          "blogs": *[_type == "blogPost" && slug.current in $slugs && !(_id in path("drafts.**")) && !(_id in path("versions.**"))]{_id, "slug": slug.current},
          "redirects": *[_type == "redirect" && from in $all].from
        }`,
        { ids, paths: valid, slugs, all: [...valid, ...valid.map(bare)] }
      )
    : { claims: [], pages: [], blogs: [], redirects: [] };
  const prerendered = new Set(
    (await Promise.all(valid.map(async (path) => ((await massicStaticArtifacts.has(path)) ? path : null)))).filter(
      Boolean
    )
  );
  return checks.map((input) => {
    const path = input.path;
    if (!path) return { ...input, claim: null, document: null, mode: null };
    const page = facts.pages.find((doc) => normalized(doc.path) === path);
    const blog = facts.blogs.find((doc) => `/blog/${doc.slug}/` === path);
    // A prerendered page generated by a parameterized route occupies its URL even though eligibility skips the route.
    // The blog template renders only published posts, so a blog URL without one serves no page.
    const check: PathEligibility =
      prerendered.has(path) && input.route.kind !== 'static'
        ? { ...input, route: { ...input.route, kind: 'static', prerendered: true } }
        : input.route.kind === 'dynamic' && !blog && blogSlug(path)
          ? { ...input, route: { ...input.route, kind: 'none' } }
          : input;
    const claim = facts.claims.find((route) => route.path === path && route.kind !== 'released');
    const document = page ? { id: page._id, type: 'sitePage' } : blog ? { id: blog._id, type: 'blogPost' } : null;
    const redirected = facts.redirects.some((from) => from === path || from === bare(path));
    const result: MassicPathCapability = {
      ...check,
      claim: claim ? { kind: claim.kind, documentId: claim.documentId, documentType: claim.documentType } : null,
      document,
      mode: null,
    };
    if (!check.eligible) return result;
    if (redirected) return { ...result, eligible: false, blockedBy: 'redirect' };
    const massicDocument =
      document && (claim?.documentId === document.id || document.id.startsWith(publishingDocumentPrefix));
    result.mode = massicDocument
      ? 'in-place'
      : claim?.kind === 'replacement' || check.route.kind === 'static' || check.route.kind === 'dynamic' || document
        ? 'replacement'
        : 'new';
    return result;
  });
}

/** Protocol 1 flags, derived from the current rules so earlier Massic backends keep working. */
function legacyFlags(capability: MassicPathCapability) {
  const native =
    capability.route.kind === 'static' ||
    capability.route.kind === 'dynamic' ||
    capability.document?.type === 'blogPost';
  const reserved = !capability.eligible;
  return {
    reserved,
    native,
    nativeDocumentType: capability.document?.type === 'blogPost' ? 'blogPost' : null,
    nativeDocumentTypes: capability.document?.type === 'blogPost' ? ['blogPost'] : [],
    available: !reserved && !native && !capability.document,
    replaceable: !reserved,
    redirectCapable: !reserved,
  };
}

/** `GET /api/massic-publishing[?path=]`: site capability, plus one URL's publishing rules. */
export async function getMassicPublishingCapability(pathname: string | null) {
  const info = siteReady() ? await siteCapability() : null;
  if (!info) return null;
  if (pathname === null) return info;
  const [capability] = await pathCapabilities([pathname]);
  if (!capability?.path) return null;
  return { ...info, ...capability, ...legacyFlags(capability) };
}

/** `POST /api/massic-publishing` with `{ paths }`: the rules for up to `limit` URLs in one Sanity query. */
export async function getMassicPublishingCapabilities(paths: string[]) {
  const info = siteReady() ? await siteCapability() : null;
  if (!info) return null;
  const capabilities = await pathCapabilities(paths);
  return { ...info, paths: capabilities.map((capability) => ({ ...capability, ...legacyFlags(capability) })) };
}
getMassicPublishingCapabilities.limit = 100;

type ClaimTarget = PublishingRoute & { target?: PublishedDocument | null };

async function activeClaims(): Promise<ClaimTarget[]> {
  const client = siteReady() && reader();
  if (!client) return [];
  return client.fetch<ClaimTarget[]>(
    `*[_type == $type && kind in ["page", "replacement", "redirect"]]{
      _id, _type, _rev, path, documentId, documentType, kind,
      kind != "redirect" => {"target": *[_id == ^.documentId][0]{
        _id, _type, _rev, title, path, slug, massicHero[]{_type, _key}, sections[]{_type, _key}, body[]{_type, _key}
      }}
    }`,
    { type: publishingRouteType }
  );
}

function liveTarget(route: ClaimTarget) {
  const path = normalized(route.path);
  return Boolean(path && route.target && activeRoute(route, path) && rendersHere(route, route.target, path));
}

/** Paths that have an active, renderable redirect destination. Use to filter a site's existing sitemap. */
export async function getMassicMovedPaths(): Promise<string[]> {
  const routes = await activeClaims();
  const destinations = new Map(
    routes.filter((route) => route.kind !== 'redirect').map((route) => [route.documentId, route])
  );
  return routes.flatMap((route) => {
    const path = normalized(route.path);
    if (!path || route.kind !== 'redirect' || !activeRoute(route, path)) return [];
    const destination = destinations.get(route.documentId);
    return destination && liveTarget(destination) ? [bare(path)] : [];
  });
}

/** New pages Massic serves, for sitemap entries. `path` has no trailing slash. */
export async function getMassicPublishedPaths(): Promise<string[]> {
  const routes = await activeClaims();
  return routes.flatMap((route) => (route.kind === 'page' && liveTarget(route) ? [bare(route.path)] : []));
}

/** Add this filter to the fallback branch of a site's blog query when no route owner is present. */
export const massicLegacyDocumentFilter = `!string::startsWith(_id, "${publishingDocumentPrefix}")`;
