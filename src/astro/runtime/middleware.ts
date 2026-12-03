// Added by the integration with `addMiddleware({ order: 'pre' })` when publishing is on. It decides, per request,
// whether a published Massic page replaces the site's page at that exact URL. Every failure path calls `next()`.
import type { APIContext, MiddlewareHandler, MiddlewareNext } from 'astro';
import publishing from 'virtual:massic/publishing';
import { PublishingEligibility } from '../../core/eligibility.ts';
import { publishingRenderRoute, publishingStateHeader } from '../../core/publishing.ts';
import type { MassicPageData } from '../content.ts';
import {
  getMassicEligibility,
  getMassicLegacyPage,
  getMassicMovedPaths,
  getMassicPublication,
  getMassicPublishedPaths,
  massicRedirectResponse,
} from '../publishing.ts';
import { MassicSitemap } from './sitemap.ts';
import { massicStaticArtifacts } from './static.ts';

export type MassicRenderState = { page: MassicPageData; pathname: string; search: string };

export const massicRenderKey = '__massicRender';

class MassicRequestRuntime {
  static readonly previewParams = ['preview', 'draft', 'sanity-preview-perspective', 'sanity-preview-secret'];
  static readonly previewCookies = ['__prerender_bypass', '__vercel_draft', 'sanity-preview-perspective'];
  /** Published URLs join the primary URL sitemap only, so split sitemaps never list them twice. */
  static readonly sitemapPath = /^\/sitemap(?:-0)?\.xml$/;

  readonly #artifacts = massicStaticArtifacts;

  async handle(context: APIContext, next: MiddlewareNext): Promise<Response> {
    const { pathname } = context.url;
    if (!publishing || !['GET', 'HEAD'].includes(context.request.method)) return next();
    // Prerendering runs this middleware at build time; published content is resolved on request instead.
    if (context.isPrerendered && !import.meta.env.DEV) return next();
    if (pathname.startsWith(`${publishingRenderRoute.slice(0, publishingRenderRoute.lastIndexOf('/'))}/`))
      return next();
    if (MassicRequestRuntime.sitemapPath.test(pathname)) return this.#sitemap(context, next);
    if (PublishingEligibility.skipsRequest(pathname, publishing.studioPath)) return this.#siteResponse(context, next);
    if (this.#isPreview(context)) return this.#mark(await this.#siteResponse(context, next), 'original');
    const rules = getMassicEligibility();
    if (!rules?.check(pathname).eligible) return this.#mark(await this.#siteResponse(context, next), 'original');

    const publication = await getMassicPublication(pathname);
    if (publication && 'redirect' in publication)
      return this.#mark(massicRedirectResponse(publication.redirect), 'redirect');
    if (publication && 'page' in publication) return this.#render(context, publication.page, 'published');

    const original = await this.#artifacts.page(pathname);
    if (original) return this.#mark(original, 'original');
    const response = await next();
    if (response.status === 404 && this.#unmatched(context)) {
      const legacy = await getMassicLegacyPage(pathname);
      if (legacy) return this.#render(context, legacy, 'legacy');
      return this.#mark((await this.#artifacts.notFound()) ?? response, 'original');
    }
    return this.#mark(response, 'original');
  }

  /** No site route matched: Astro is rendering its 404 fallback. */
  #unmatched(context: APIContext) {
    return !context.routePattern || context.routePattern === '/404';
  }

  /** The site's own response. On a site whose 404 page is prerendered, unmatched URLs get that page, not Astro's. */
  async #siteResponse(context: APIContext, next: MiddlewareNext) {
    const original = await this.#artifacts.page(context.url.pathname);
    if (original) return original;
    const response = await next();
    if (response.status !== 404 || !this.#unmatched(context)) return response;
    return (await this.#artifacts.notFound()) ?? response;
  }

  #isPreview(context: APIContext) {
    return (
      MassicRequestRuntime.previewParams.some((name) => context.url.searchParams.has(name)) ||
      MassicRequestRuntime.previewCookies.some((name) => context.cookies.has(name))
    );
  }

  async #render(context: APIContext, page: MassicPageData, state: string) {
    const render: MassicRenderState = { page, pathname: context.url.pathname, search: context.url.search };
    (context.locals as Record<string, unknown>)[massicRenderKey] = render;
    return this.#mark(await context.rewrite(publishing?.renderPath ?? publishingRenderRoute), state);
  }

  /** Tags a response so Massic can confirm the URL went through the publishing runtime. */
  #mark(response: Response, state: string) {
    try {
      response.headers.set(publishingStateHeader, state);
      return response;
    } catch {
      // Some responses (e.g. `Response.redirect`) have immutable headers.
      const copy = new Response(response.body, response);
      copy.headers.set(publishingStateHeader, state);
      return copy;
    }
  }

  async #sitemap(context: APIContext, next: MiddlewareNext) {
    const response = (await this.#artifacts.file(context.url.pathname)) ?? (await next());
    if (response.status !== 200 || !/xml/i.test(response.headers.get('content-type') ?? '')) return response;
    const [published, moved] = await Promise.all([
      getMassicPublishedPaths().catch(() => []),
      getMassicMovedPaths().catch(() => []),
    ]);
    if (!published.length && !moved.length) return response;
    const xml = await response.text();
    const headers = new Headers(response.headers);
    headers.delete('content-length');
    let body = xml;
    try {
      body = new MassicSitemap(xml, context.url.origin, publishing?.trailingSlash ?? 'always').update(published, moved);
    } catch {
      // An unreadable sitemap is served as the site produced it.
    }
    return new Response(body, { status: response.status, headers });
  }
}

const runtime = new MassicRequestRuntime();

export const onRequest: MiddlewareHandler = (context, next) => runtime.handle(context, next);
