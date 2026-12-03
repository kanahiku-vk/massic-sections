import { normalizePublishingPath, publishingEndpoint } from './publishing.ts';

/** A resolved Astro route, reduced to what the publishing rules need. */
export type SiteRoute = {
  pattern: string;
  pathname: string | null;
  /** Source of Astro's `patternRegex`. */
  regexp: string;
  type: string;
  prerendered: boolean;
};

export type RouteKind = 'static' | 'dynamic' | 'catch-all' | 'none';

export type BlockReason =
  'invalid-path' | 'internal' | 'api' | 'studio' | 'endpoint' | 'redirect' | 'reserved' | 'static-file' | 'guide';

export type PathEligibility = {
  path: string | null;
  eligible: boolean;
  blockedBy: BlockReason | null;
  /** What a site owner can change to make the URL publishable. `null` when the URL is eligible or never publishable. */
  fix: string | null;
  route: { kind: RouteKind; pattern: string | null; prerendered: boolean };
};

export type EligibilityRules = {
  routes: readonly SiteRoute[];
  /** Exact paths (normalized) Massic must never serve: redirects, the guide, `isReservedPath` results. */
  reservedPaths?: readonly string[];
  redirectPaths?: readonly string[];
  /** Paths served by HTML files in `public/`. The host serves those before any route, so Massic cannot replace them. */
  staticPaths?: readonly string[];
  guidePath?: string | null;
  /** Base path of a Studio embedded in the site, e.g. `/studio`. */
  studioPath?: string | null;
  isReservedPath?: (path: string) => boolean;
};

/** Publishing rules for one public URL. Shared by the request middleware, the capability endpoint and `massic doctor`. */
export class PublishingEligibility {
  static readonly apiPrefix = /^\/api(?:\/|$)/;
  static readonly internalPrefix = /^\/_/;
  static readonly fileExtension = /\/[^/]*\.[a-z0-9]{1,8}$/i;
  /** Every segment is a rest parameter (`/[...slug]`, `/[...blog]/[...page]`), so the route can match any URL. */
  static readonly restParam = /^(?:\/\[\.\.\.[^\]]+\])+$/;

  readonly #rules: EligibilityRules;
  readonly #reserved: Set<string>;
  readonly #redirects: Set<string>;
  readonly #staticFiles: Set<string>;
  readonly #matchers: { route: SiteRoute; pattern: RegExp }[];

  constructor(rules: EligibilityRules) {
    this.#rules = rules;
    const normalizeAll = (paths: readonly string[] = []) =>
      new Set(paths.flatMap((path) => PublishingEligibility.normalize(path) ?? []));
    this.#reserved = normalizeAll(rules.reservedPaths);
    this.#redirects = normalizeAll(rules.redirectPaths);
    this.#staticFiles = normalizeAll(rules.staticPaths);
    // A prerendered route with parameters answers only the paths it generated; any other URL falls through to the
    // next route, so matching its pattern would misreport which route serves the URL.
    this.#matchers = rules.routes
      .filter((route) => route.type !== 'fallback' && route.pattern !== publishingEndpoint)
      .filter((route) => !(route.prerendered && route.pathname === null))
      .map((route) => ({ route, pattern: new RegExp(route.regexp) }));
  }

  /** Normalized `/a/b/` form, or `/` for the homepage. Rejects anything that is not a lowercase slug path. */
  static normalize(path: string): string | undefined {
    return normalizePublishingPath(path);
  }

  static bare(path: string): string {
    return path.replace(/\/$/, '') || '/';
  }

  /** Request paths that can never be pages: internal routes, files, API and Studio paths. */
  static skipsRequest(pathname: string, studioPath?: string | null): boolean {
    return (
      PublishingEligibility.internalPrefix.test(pathname) ||
      PublishingEligibility.apiPrefix.test(pathname) ||
      PublishingEligibility.fileExtension.test(pathname) ||
      Boolean(studioPath && (pathname === studioPath || pathname.startsWith(`${studioPath}/`)))
    );
  }

  /** Every route that answers this path, most specific first (Astro's resolved order). */
  matchingRoutes(path: string): SiteRoute[] {
    const bare = PublishingEligibility.bare(path);
    return this.#matchers.flatMap(({ route, pattern }) => {
      if (route.pathname !== null) {
        const own = PublishingEligibility.normalize(route.pathname) ?? route.pathname;
        return own === path || route.pathname === bare ? [route] : [];
      }
      return pattern.test(path) || pattern.test(bare) ? [route] : [];
    });
  }

  routeKind(route: SiteRoute | undefined): RouteKind {
    if (!route) return 'none';
    if (route.pathname !== null) return 'static';
    return PublishingEligibility.restParam.test(route.pattern) ? 'catch-all' : 'dynamic';
  }

  check(pathname: string): PathEligibility {
    const path = PublishingEligibility.normalize(pathname) ?? null;
    const route = path ? this.matchingRoutes(path)[0] : undefined;
    const summary = {
      kind: this.routeKind(route),
      pattern: route?.pattern ?? null,
      prerendered: Boolean(route?.prerendered),
    };
    const blocked = (blockedBy: BlockReason, fix: string | null = null): PathEligibility => ({
      path,
      eligible: false,
      blockedBy,
      fix,
      route: summary,
    });
    if (!path) {
      return blocked(
        'invalid-path',
        'Use a lowercase URL made of letters, numbers and single hyphens, such as /services/roof-repair/.'
      );
    }
    const { guidePath, studioPath, isReservedPath } = this.#rules;
    if (PublishingEligibility.internalPrefix.test(path)) return blocked('internal');
    if (PublishingEligibility.apiPrefix.test(path)) return blocked('api');
    if (studioPath && (path === `${studioPath}/` || path.startsWith(`${studioPath}/`))) return blocked('studio');
    if (guidePath && path === PublishingEligibility.normalize(guidePath)) return blocked('guide');
    if (/^\/404\/$|^\/500\/$/.test(path)) return blocked('reserved');
    if (this.#redirects.has(path)) return blocked('redirect');
    if (this.#staticFiles.has(path)) {
      return blocked('static-file', `Remove the HTML file for ${path} from public/ if Massic may publish this URL.`);
    }
    if (this.#reserved.has(path) || isReservedPath?.(path)) {
      return blocked(
        'reserved',
        'Remove this URL from isReservedPath in src/massic.config.ts if Massic may publish it.'
      );
    }
    if (route?.type === 'redirect') return blocked('redirect');
    if (route && route.type !== 'page') return blocked('endpoint');
    return { path, eligible: true, blockedBy: null, fix: null, route: summary };
  }
}
