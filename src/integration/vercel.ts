import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { PublishingEligibility, type EligibilityRules } from '../core/eligibility.ts';
import { publishingEndpoint, publishingRenderRoute } from '../core/publishing.ts';

type VercelRoute = { src?: string; dest?: string; status?: number; handle?: string; [key: string]: unknown };
type VercelConfig = { version: number; routes?: VercelRoute[]; [key: string]: unknown };

export type MassicRoutingReport = {
  version: 1;
  adapterVersion: string;
  renderFunction: string;
  /** Server-rendered route patterns moved from the ISR function to the request-time function. */
  isrBypassed: string[];
  /** Prerendered URLs now routed through the publishing runtime, with the original file as fallback. */
  prerendered: string[];
  staticFiles: string[];
  notFound: string | null;
};

export type VercelRoutingInput = {
  root: string;
  /** Resolved Astro routes: `pattern`, `patternRegex.source`, `type`. */
  routes: { pattern: string; regexp: string; type: string; prerendered: boolean }[];
  rules: EligibilityRules;
};

/**
 * Rewrites `.vercel/output` after `@astrojs/vercel` writes it, so every publishable HTML URL reaches the request-time
 * function: server-rendered pages skip ISR, and prerendered pages go to the function with their original file bundled
 * as the fallback. Non-page routes (API, assets, images) keep the adapter's routing.
 */
export class VercelPublishingRouting {
  static readonly supportedMajors = [8, 9, 10, 11];
  static readonly renderFunction = '_render';
  static readonly staticDirectory = 'massic-static';
  static readonly reportFile = 'massic-routing.json';
  static readonly chunkSize = 40;
  static readonly sitemapFile = /^sitemap[\w-]*\.xml$/;

  readonly #input: VercelRoutingInput;
  readonly #output: string;
  readonly #rules: PublishingEligibility;

  constructor(input: VercelRoutingInput) {
    this.#input = input;
    this.#output = resolve(input.root, '.vercel/output');
    this.#rules = new PublishingEligibility(input.rules);
  }

  static adapterVersion(root: string): string {
    try {
      const require = createRequire(join(root, 'package.json'));
      return JSON.parse(readFileSync(require.resolve('@astrojs/vercel/package.json'), 'utf8')).version;
    } catch {
      return 'unknown';
    }
  }

  static escape(path: string) {
    return path.replace(/[.*+?^${}()|[\]\\/]/g, (character) => (character === '/' ? '/' : `\\${character}`));
  }

  apply(): MassicRoutingReport {
    const configFile = join(this.#output, 'config.json');
    const adapterVersion = VercelPublishingRouting.adapterVersion(this.#input.root);
    const major = Number(adapterVersion.split('.')[0]);
    if (!VercelPublishingRouting.supportedMajors.includes(major)) {
      throw new Error(
        `@massic/sections: @astrojs/vercel ${adapterVersion} is not supported for publishing (supported majors: ${VercelPublishingRouting.supportedMajors.join(', ')}).`
      );
    }
    if (!existsSync(configFile))
      throw new Error('@massic/sections: .vercel/output/config.json is missing after the build.');
    const config = JSON.parse(readFileSync(configFile, 'utf8')) as VercelConfig;
    const routes = config.routes;
    const filesystem = routes?.findIndex((route) => route.handle === 'filesystem') ?? -1;
    const renderDir = join(this.#output, 'functions', `${VercelPublishingRouting.renderFunction}.func`);
    if (config.version !== 3 || !routes || filesystem < 0) {
      throw new Error(
        '@massic/sections: unexpected .vercel/output/config.json shape; publishing routing was not applied.'
      );
    }
    if (existsSync(join(this.#output, 'functions', '_middleware.func'))) {
      throw new Error(
        '@massic/sections: Vercel edge middleware (edgeMiddleware / middlewareMode "edge") is not supported with publishing.'
      );
    }
    if (!existsSync(renderDir))
      throw new Error('@massic/sections: the Vercel server function (_render.func) is missing.');

    const isrBypassed = this.#bypassIsr(routes);
    const artifacts = this.#bundleStatic(renderDir);
    const prerenderedRoutes = this.#routesFor(artifacts.pages, artifacts.files);
    routes.splice(filesystem, 0, ...prerenderedRoutes);
    this.#unforceNotFound(routes);
    writeFileSync(configFile, `${JSON.stringify(config, null, 2)}\n`);

    const report: MassicRoutingReport = {
      version: 1,
      adapterVersion,
      renderFunction: VercelPublishingRouting.renderFunction,
      isrBypassed,
      prerendered: artifacts.pages,
      staticFiles: artifacts.files,
      notFound: artifacts.notFound,
    };
    writeFileSync(join(this.#output, VercelPublishingRouting.reportFile), `${JSON.stringify(report, null, 2)}\n`);
    return report;
  }

  /** `(…)` wraps the whole pattern in one capturing group (later adapters capture the path for ISR as `$1`). */
  static #wrapped(pattern: string): boolean {
    if (!pattern.startsWith('(') || pattern.startsWith('(?') || !pattern.endsWith(')') || pattern.endsWith('\\)'))
      return false;
    let depth = 0;
    for (let index = 0; index < pattern.length; index += 1) {
      if (pattern[index] === '\\') index += 1;
      else if (pattern[index] === '(') depth += 1;
      else if (pattern[index] === ')' && --depth === 0 && index < pattern.length - 1) return false;
    }
    return depth === 0;
  }

  /**
   * A URL the adapter's route `src` matches. The adapter writes its own regex shapes (`^/a$`, `^/blog/([^/]+?)$`,
   * `^(?:/(.*?))?$`, and in later releases `^(/a)$`), so routes are identified by the URL they serve, not by comparing
   * regex text.
   */
  static sample(src: string): string | undefined {
    let pattern = src.replace(/^\^/, '').replace(/\$$/, '');
    if (VercelPublishingRouting.#wrapped(pattern)) pattern = pattern.slice(1, -1);
    const path = pattern
      .replace(/\(\?:\/(?:\(\.\*\??\)|\.\*\??)\)\?/g, '/massic-sample')
      .replace(/\((?:\[\^\/\]\+\?|\.\*\?|\.\+\?|\[\^\/\]\+)\)/g, 'massic-sample')
      .replace(/\/\?/g, '')
      .replace(/\\(.)/g, '$1');
    if (/[()[\]|*+?{}]/.test(path)) return;
    return path.startsWith('/') ? path : `/${path}`;
  }

  /** The Astro route that serves `path`: the first, in Astro's priority order, whose regex matches. */
  #astroRoute(path: string) {
    const candidates = [path, path.endsWith('/') ? path.slice(0, -1) || '/' : `${path}/`];
    return this.#input.routes.find((route) => {
      const pattern = new RegExp(route.regexp);
      return candidates.some((candidate) => pattern.test(candidate));
    });
  }

  /** Points every page route (and the publishing endpoints and sitemaps) at the request-time function instead of ISR. */
  #bypassIsr(routes: VercelRoute[]): string[] {
    const bypassed: string[] = [];
    const internal = publishingRenderRoute.slice(0, publishingRenderRoute.lastIndexOf('/') + 1);
    for (const route of routes) {
      if (!route.src || typeof route.dest !== 'string' || !route.dest.startsWith('/_isr?')) continue;
      const sample = VercelPublishingRouting.sample(route.src);
      if (!sample) continue;
      const publishingRoute = sample === publishingEndpoint || sample.startsWith(internal);
      const astro = publishingRoute ? undefined : this.#astroRoute(sample);
      const sitemap = /^\/sitemap[\w-]*\.xml$/.test(sample);
      if (!publishingRoute && !sitemap && astro?.type !== 'page') continue;
      route.dest = VercelPublishingRouting.renderFunction;
      bypassed.push(astro?.pattern ?? sample);
    }
    return [...new Set(bypassed)];
  }

  #bundleStatic(renderDir: string) {
    const staticDir = join(this.#output, 'static');
    const target = join(renderDir, VercelPublishingRouting.staticDirectory);
    rmSync(target, { recursive: true, force: true });
    const manifest: {
      version: 1;
      pages: Record<string, string>;
      files: Record<string, { file: string; type: string }>;
      notFound: string | null;
    } = { version: 1, pages: {}, files: {}, notFound: null };
    const copy = (file: string) => {
      const rel = relative(staticDir, file);
      const destination = join(target, 'files', rel);
      mkdirSync(dirname(destination), { recursive: true });
      cpSync(file, destination);
      return ['files', ...rel.split(sep)].join('/');
    };
    for (const file of existsSync(staticDir) ? this.#walk(staticDir) : []) {
      const rel = relative(staticDir, file).split(sep).join('/');
      if (rel === '404.html') {
        manifest.notFound = copy(file);
        continue;
      }
      if (!rel.includes('/') && VercelPublishingRouting.sitemapFile.test(rel)) {
        manifest.files[`/${rel}`] = { file: copy(file), type: 'application/xml; charset=utf-8' };
        continue;
      }
      const path = this.#pagePath(rel);
      // Files copied from `public/` have no Astro route and stay on the CDN.
      if (!path || !this.#astroRoute(path)?.prerendered || !this.#rules.check(path).eligible) continue;
      manifest.pages[path] = copy(file);
    }
    mkdirSync(target, { recursive: true });
    writeFileSync(join(target, 'manifest.json'), JSON.stringify(manifest));
    return {
      pages: Object.keys(manifest.pages).sort(),
      files: Object.keys(manifest.files).sort(),
      notFound: manifest.notFound,
    };
  }

  #walk(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const file = join(dir, entry.name);
      if (entry.isDirectory()) return entry.name.startsWith('_') ? [] : this.#walk(file);
      return entry.name.endsWith('.html') || entry.name.endsWith('.xml') ? [file] : [];
    });
  }

  /** `index.html` → `/`, `a/b/index.html` → `/a/b/`, `a/b.html` (build.format "file") → `/a/b/`. */
  #pagePath(rel: string): string | undefined {
    if (!rel.endsWith('.html')) return;
    const path = rel === 'index.html' ? '/' : `/${rel.replace(/(?:\/index)?\.html$/, '')}/`;
    return PublishingEligibility.normalize(path);
  }

  #routesFor(pages: string[], files: string[]): VercelRoute[] {
    const dest = VercelPublishingRouting.renderFunction;
    const routes: VercelRoute[] = [];
    if (pages.includes('/')) routes.push({ src: '^/$', dest });
    const others = pages
      .filter((path) => path !== '/')
      .map((path) => VercelPublishingRouting.escape(path.slice(0, -1)));
    for (let index = 0; index < others.length; index += VercelPublishingRouting.chunkSize) {
      routes.push({ src: `^(?:${others.slice(index, index + VercelPublishingRouting.chunkSize).join('|')})/?$`, dest });
    }
    for (const file of files) routes.push({ src: `^${VercelPublishingRouting.escape(file)}$`, dest });
    return routes;
  }

  /** The adapter's last route forces a 404 status on every unmatched URL; a new Massic page must return 200. */
  #unforceNotFound(routes: VercelRoute[]) {
    const last = routes.at(-1);
    if (!last || !['/.*', '^/.*$', '^/.*', '/(.*)'].includes(last.src ?? '') || last.status !== 404) return;
    last.dest = VercelPublishingRouting.renderFunction;
    delete last.status;
  }
}
