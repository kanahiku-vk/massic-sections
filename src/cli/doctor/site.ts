import { publishingEndpoint, publishingRenderRoute, publishingStateHeader } from '../../core/publishing.ts';
import type { CheckLine } from '../ui.ts';

type PathResult = {
  path: string;
  eligible: boolean;
  blockedBy: string | null;
  fix: string | null;
  mode: string | null;
  route?: { kind: string };
};

type Capability = {
  protocol: number;
  workspace?: string;
  routing?: string;
  catalog?: { registryVersion: string; sectionIds: string[] };
  paths?: PathResult[];
};

export type PageProbe = {
  url: string;
  status: number;
  state: string | null;
  canonical: string | null;
  noindex: boolean;
  metaNoindex: boolean;
  error?: string;
};

export type SiteReport = {
  origin: string;
  urls: string[];
  capability: Capability | null;
  paths: PathResult[];
  pages: PageProbe[];
  checks: CheckLine[];
};

/** `massic doctor --site <url>`: what the deployed site tells Massic, for every URL in its sitemap. */
export class SiteDoctor {
  readonly origin: string;
  readonly #limit: number;
  readonly #bypass: string | null;
  readonly #timeout = 15_000;

  static readonly batch = 100;
  static readonly concurrency = 6;

  /** `bypass` is a Vercel "Protection Bypass for Automation" secret, for protected preview deployments. */
  constructor(site: string, { limit = 500, bypass = null }: { limit?: number; bypass?: string | null } = {}) {
    const url = new URL(/^https?:\/\//.test(site) ? site : `https://${site}`);
    this.origin = url.origin;
    this.#limit = limit;
    this.#bypass = bypass;
  }

  /** Pages are probed without following redirects; sitemaps and the endpoint follow them (308 keeps POST). */
  async #fetch(path: string, init: RequestInit = {}, redirect: RequestRedirect = 'follow') {
    const url = new URL(path, this.origin);
    const headers: Record<string, string> = {
      'User-Agent': 'massic-doctor',
      ...(init.headers as Record<string, string> | undefined),
    };
    if (this.#bypass && url.origin === this.origin) headers['x-vercel-protection-bypass'] = this.#bypass;
    return fetch(url, { ...init, redirect, signal: AbortSignal.timeout(this.#timeout), headers });
  }

  /**
   * URLs from robots.txt sitemaps or /sitemap.xml, following one level of sitemap index. Sitemaps list the production
   * domain, so every URL is read on the deployment being checked (a preview checks its own pages).
   */
  async sitemapUrls(): Promise<string[]> {
    const robots = await this.#fetch('/robots.txt')
      .then((response) => (response.ok ? response.text() : ''))
      .catch(() => '');
    const declared = [...robots.matchAll(/^sitemap:\s*(\S+)/gim)].map((match) => this.#local(match[1]));
    const roots = [...new Set([...declared, '/sitemap.xml', '/sitemap-index.xml'])];
    const urls = new Set<string>();
    for (const root of roots) {
      const xml = await this.#xml(root);
      if (!xml) continue;
      const locs = SiteDoctor.locs(xml).map((loc) => this.#local(loc));
      if (/<sitemapindex[\s>]/.test(xml)) {
        for (const child of locs.slice(0, 20))
          for (const url of SiteDoctor.locs((await this.#xml(child)) ?? '')) urls.add(this.#local(url));
      } else for (const url of locs) urls.add(url);
      if (urls.size) break;
    }
    return [...urls].slice(0, this.#limit).map((path) => new URL(path, this.origin).href);
  }

  /** Same-site page links on the homepage, for deployments that serve an empty sitemap (such as previews). */
  async homepageLinks(): Promise<string[]> {
    const html = await this.#fetch('/')
      .then((response) => (response.ok ? response.text() : ''))
      .catch(() => '');
    const paths = new Set<string>(['/']);
    for (const match of html.matchAll(/<a\s[^>]*href=["']([^"'#]+)["']/gi)) {
      try {
        const url = new URL(match[1].replaceAll('&amp;', '&'), this.origin);
        if (url.origin !== this.origin || /\.[a-z0-9]{2,5}$/i.test(url.pathname) || url.pathname.startsWith('/api/'))
          continue;
        paths.add(url.pathname);
      } catch {
        // Not a URL.
      }
    }
    return [...paths].slice(0, this.#limit).map((path) => new URL(path, this.origin).href);
  }

  /** Path and query of a sitemap URL, on this origin. */
  #local(url: string) {
    try {
      const parsed = new URL(url, this.origin);
      return `${parsed.pathname}${parsed.search}`;
    } catch {
      return url;
    }
  }

  async #xml(path: string) {
    try {
      const response = await this.#fetch(path);
      return response.ok ? await response.text() : null;
    } catch {
      return null;
    }
  }

  static locs(xml: string) {
    return [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((match) =>
      match[1].replaceAll('&amp;', '&').replaceAll('&lt;', '<').replaceAll('&gt;', '>')
    );
  }

  async capability(paths: string[]): Promise<{ capability: Capability | null; paths: PathResult[]; error?: string }> {
    const results: PathResult[] = [];
    let capability: Capability | null = null;
    for (let index = 0; index < Math.max(paths.length, 1); index += SiteDoctor.batch) {
      const chunk = paths.slice(index, index + SiteDoctor.batch);
      try {
        const response = chunk.length
          ? await this.#fetch(publishingEndpoint, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ paths: chunk }),
            })
          : await this.#fetch(publishingEndpoint);
        if (response.status === 404 || response.status === 405)
          return { capability: null, paths: [], error: await this.#missing() };
        if (!response.ok) return { capability: null, paths: [], error: `HTTP ${response.status}` };
        const body = (await response.json()) as Capability;
        capability ??= body;
        results.push(...(body.paths ?? []));
      } catch (error) {
        return { capability: null, paths: [], error: (error as Error).message };
      }
    }
    return { capability, paths: results };
  }

  /** Tells an older deploy (GET-only, protocol 1) apart from one with publishing off. */
  async #missing() {
    try {
      const response = await this.#fetch(publishingEndpoint);
      if (!response.ok) return 'not found (publishing is off in this deploy)';
      const body = (await response.json()) as Capability;
      return `answers protocol ${body.protocol} only (an older @massic/sections)`;
    } catch {
      return 'not found (publishing is off in this deploy)';
    }
  }

  async probe(url: string, redirect: RequestRedirect = 'manual'): Promise<PageProbe> {
    try {
      const response = await this.#fetch(url, {}, redirect);
      const html = (response.headers.get('content-type') ?? '').includes('html') ? await response.text() : '';
      const canonical =
        /<link[^>]+rel=["']canonical["'][^>]*href=["']([^"']+)["']/i.exec(html)?.[1] ??
        /<link[^>]+href=["']([^"']+)["'][^>]*rel=["']canonical["']/i.exec(html)?.[1] ??
        null;
      const metaNoindex = /noindex/i.test(
        /<meta[^>]+name=["']robots["'][^>]*content=["']([^"']+)["']/i.exec(html)?.[1] ?? ''
      );
      const noindex = metaNoindex || /noindex/i.test(response.headers.get('x-robots-tag') ?? '');
      return {
        url,
        status: response.status,
        state: response.headers.get(publishingStateHeader),
        canonical,
        noindex,
        metaNoindex,
      };
    } catch (error) {
      return {
        url,
        status: 0,
        state: null,
        canonical: null,
        noindex: false,
        metaNoindex: false,
        error: (error as Error).message,
      };
    }
  }

  async #probeAll(urls: string[]) {
    const results: PageProbe[] = new Array(urls.length);
    let next = 0;
    const worker = async () => {
      while (next < urls.length) {
        const index = next++;
        results[index] = await this.probe(urls[index]);
      }
    };
    await Promise.all(Array.from({ length: Math.min(SiteDoctor.concurrency, urls.length) }, worker));
    return results;
  }

  async run(): Promise<SiteReport> {
    const checks: CheckLine[] = [];
    let urls = await this.sitemapUrls();
    if (urls.length) checks.push({ status: 'pass', label: 'Sitemap read', detail: `${urls.length} URLs` });
    else {
      urls = await this.homepageLinks();
      checks.push({
        status: 'warn',
        label: 'No sitemap URLs found',
        detail: `checked robots.txt, /sitemap.xml and /sitemap-index.xml; using ${urls.length} links from the homepage`,
      });
    }
    const paths = urls.map((url) => new URL(url).pathname);
    const capability = await this.capability(paths);
    if (!capability.capability) {
      checks.push({
        status: 'fail',
        label: `${publishingEndpoint} ${capability.error}`,
        fix: 'Run npx massic init, deploy, and set the Sanity env vars in the deploy.',
      });
      return { origin: this.origin, urls, capability: null, paths: [], pages: [], checks };
    }
    const info = capability.capability;
    checks.push(
      info.protocol >= 2
        ? {
            status: 'pass',
            label: `Capability protocol ${info.protocol}`,
            detail: `workspace ${info.workspace}, routing ${info.routing}, ${info.catalog?.sectionIds.length ?? 0} section types`,
          }
        : {
            status: 'fail',
            label: `Capability protocol ${info.protocol}`,
            fix: 'Upgrade @massic/sections and redeploy.',
          }
    );
    const blocked = capability.paths.filter((path) => !path.eligible);
    const eligible = capability.paths.length - blocked.length;
    checks.push({
      status: blocked.length ? 'warn' : 'pass',
      label: `${eligible} of ${capability.paths.length} sitemap URLs are publishable`,
    });
    checks.push(...SiteDoctor.blockedGroups(blocked));

    const pages = await this.#probeAll(urls);
    const broken = pages.filter((page) => page.status !== 200);
    const indexed = pages.filter((page) => page.status === 200 && page.noindex);
    const unmarked = pages.filter((page) => page.status === 200 && !page.state);
    const canonical = pages.filter(
      (page) => page.status === 200 && page.canonical && SiteDoctor.canonicalMismatch(page)
    );
    checks.push({
      status: broken.length ? 'fail' : 'pass',
      label: `${pages.length - broken.length} of ${pages.length} sitemap URLs return 200`,
    });
    for (const page of broken.slice(0, 20))
      checks.push({ status: 'fail', label: `${new URL(page.url).pathname} returned ${page.status || page.error}` });
    const previewOnly =
      new URL(this.origin).hostname.endsWith('.vercel.app') && indexed.every((page) => !page.metaNoindex);
    if (indexed.length && previewOnly)
      checks.push({
        status: 'pass',
        label: `Preview host sends noindex on ${indexed.length} URLs`,
        detail: 'X-Robots-Tag on *.vercel.app only, no robots meta tag; check production after release',
      });
    else if (indexed.length)
      checks.push({
        status: 'warn',
        label: `${indexed.length} sitemap URLs are noindex`,
        detail: indexed
          .slice(0, 5)
          .map((page) => new URL(page.url).pathname)
          .join(', '),
      });
    if (canonical.length)
      checks.push({
        status: 'warn',
        label: `${canonical.length} URLs have a canonical for another path`,
        detail: canonical
          .slice(0, 5)
          .map((page) => new URL(page.url).pathname)
          .join(', '),
      });
    checks.push(
      unmarked.length
        ? {
            status: 'warn',
            label: `${unmarked.length} URLs skip the publishing middleware`,
            detail: unmarked
              .slice(0, 5)
              .map((page) => new URL(page.url).pathname)
              .join(', '),
            fix: 'They are served from cache or the CDN without Massic. Rebuild with this package version and redeploy.',
          }
        : { status: 'pass', label: 'Every URL passes through the publishing middleware' }
    );
    checks.push(...(await this.#safety()));
    return { origin: this.origin, urls, capability: info, paths: capability.paths, pages, checks };
  }

  /** One line per block reason, so a site that reserves many URLs gets one readable fix instead of a line per URL. */
  static blockedGroups(blocked: PathResult[]): CheckLine[] {
    const groups = new Map<string, PathResult[]>();
    for (const path of blocked)
      groups.set(path.blockedBy ?? 'unknown', [...(groups.get(path.blockedBy ?? 'unknown') ?? []), path]);
    return [...groups].map(([reason, paths]) => {
      const served = paths.filter((path) => path.route?.kind === 'static' || path.route?.kind === 'dynamic');
      const legacyReserve = reason === 'reserved' && served.length > 0;
      return {
        status: 'warn',
        label: `${paths.length} URL${paths.length === 1 ? '' : 's'} blocked by ${reason}`,
        detail:
          paths
            .slice(0, 5)
            .map((path) => path.path)
            .join(', ') + (paths.length > 5 ? `, and ${paths.length - 5} more` : ''),
        fix: legacyReserve
          ? `isReservedPath blocks ${served.length} pages the site serves. Massic replaces site pages safely since 0.6, so isReservedPath only needs URLs Massic must never publish.`
          : (paths[0].fix ?? undefined),
      };
    });
  }

  static canonicalMismatch(page: PageProbe) {
    try {
      const canonical = new URL(page.canonical!, page.url);
      const strip = (path: string) => path.replace(/\/+$/, '') || '/';
      return strip(canonical.pathname) !== strip(new URL(page.url).pathname);
    } catch {
      return true;
    }
  }

  /**
   * The internal render route must not answer directly, and unknown paths must stay 404. Redirects are followed for
   * the render route because trailing-slash sites redirect it to its slashed form first.
   */
  async #safety(): Promise<CheckLine[]> {
    const checks: CheckLine[] = [];
    const render = await this.probe(new URL(publishingRenderRoute, this.origin).href, 'follow');
    checks.push(
      render.status === 404
        ? { status: 'pass', label: 'Internal render route is closed' }
        : {
            status: 'fail',
            label: `${publishingRenderRoute} answered ${render.status}`,
            fix: 'Upgrade @massic/sections and redeploy.',
          }
    );
    const missing = await this.probe(new URL(`/massic-doctor-${Date.now().toString(36)}`, this.origin).href, 'follow');
    checks.push(
      missing.status === 404
        ? { status: 'pass', label: 'Unknown URLs return 404' }
        : {
            status: 'fail',
            label: `Unknown URL returned ${missing.status}`,
            fix: 'A catch-all route answers every path; return a 404 for paths it does not know.',
          }
    );
    return checks;
  }
}
