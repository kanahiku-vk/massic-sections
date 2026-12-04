import { existsSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration, IntegrationResolvedRoute } from 'astro';
import type { SiteClasses } from '../core/config.ts';
import type { SiteRoute } from '../core/eligibility.ts';
import { normalizePublishingPath, publishingEndpoint, publishingRenderRoute } from '../core/publishing.ts';
import { publicHtmlPaths, recordRoutes, rendersMassicPages, rootCatchAll } from './routes.ts';
import { VercelPublishingRouting } from './vercel.ts';

export type MassicPreset = 'astrowind' | 'none';
export type MassicGuideOptions = {
  /** `dev` (default) = dev server only; `true` = also in builds (or set MASSIC_GUIDE=true). */
  enabled?: boolean | 'dev';
  /** Route for the guide. Default `/massic-guide`. */
  path?: string;
  /** Same as the top-level `layout` option, which takes precedence. */
  layout?: string;
};
export type MassicPublishingOptions = {
  /** Workspace name used to deploy the Studio schema. */
  workspace?: string;
  /** Field mapping supported by the Massic backend. Default: standard. */
  profile?: string;
  /** Base path of a Studio embedded in this site. Default: `/studio` when the site has a route there. */
  studioPath?: string;
  /** Serve published `sitePage` documents without a route claim where the site has no page. Default `true`. */
  legacyPages?: boolean;
  /** Astro route pattern of a blog template that renders Massic fields itself, e.g. `/blog/[slug]`. */
  blogRoute?: string;
  /** @deprecated Every public page is replaceable since 0.6. Ignored. */
  replacementPaths?: string[];
  /** @deprecated The publishing middleware serves pages for every route since 0.6. Ignored. */
  catchAll?: boolean;
};
export type MassicIntegrationOptions = {
  /** Site layout component (receives `metadata`) for Massic pages and the guide, e.g. `./src/layouts/PageLayout.astro`. */
  layout?: string;
  /** Serve published Massic pages at their path without publishing. Default `true` when `layout` is set. */
  pages?: boolean;
  /** Maps --ms-* to a template's tokens and uses its button classes. Default `astrowind`. */
  preset?: MassicPreset;
  /** Site config file. Default: the first of src/massic.config.{ts,mjs,js}. */
  config?: string;
  /** Form component for contact form sections (receives `section`). */
  form?: string;
  guide?: boolean | 'dev' | MassicGuideOptions;
  /** Inject the library stylesheet on every page. Default `true`. */
  styles?: boolean;
  /** Site-wide Massic publishing: new pages and replacements of any public page, resolved on request. */
  publishing?: boolean | MassicPublishingOptions;
  /** @deprecated Publishing replaces any page without registration since 0.6. Still served for existing sites. */
  nativePages?: Readonly<Record<string, string>>;
};

const OPTIONS_ID = 'virtual:massic/options';
const CONFIG_ID = 'virtual:massic/config';
const LAYOUT_ID = 'virtual:massic/layout';
const BLOG_SIDEBAR_ID = 'virtual:massic/blog-sidebar';
/** The site's article sidebar, used on published Massic blog posts. Takes `toc: { id, title }[]` and `variant`. */
const BLOG_SIDEBAR = 'components/blog/BlogSidebar.astro';
const PUBLISHING_ID = 'virtual:massic/publishing';
const NATIVE_PAGES_ID = 'virtual:massic/native-pages';
const presetClasses: Record<MassicPreset, SiteClasses> = {
  astrowind: { button: 'btn-primary', buttonSecondary: 'btn-secondary' },
  none: {},
};

const here = dirname(fileURLToPath(import.meta.url));
/** Package source root: `src/` in the package (from `dist/integration` or `src/integration`), or an ejected copy. */
const sourceRoot = [resolve(here, '..'), resolve(here, '../../src')].find((dir) => existsSync(resolve(dir, 'astro')));
const source = (path: string) => {
  if (!sourceRoot) throw new Error('@massic/sections: package source is missing; reinstall the package');
  return resolve(sourceRoot, path).replaceAll('\\', '/');
};
const id = (path: string) => JSON.stringify(path.replaceAll('\\', '/'));
const packageVersion = (): string =>
  JSON.parse(readFileSync(resolve(dirname(source('core/publishing.ts')), '../../package.json'), 'utf8')).version;

const normalizePaths = (paths: string[]) => [...new Set(paths.flatMap((path) => normalizePublishingPath(path) ?? []))];

function guideSettings(guide: MassicIntegrationOptions['guide'], command: string) {
  const settings: MassicGuideOptions = typeof guide === 'object' ? guide : { enabled: guide ?? 'dev' };
  const enabled =
    process.env.MASSIC_GUIDE === 'true' ||
    settings.enabled === true ||
    (settings.enabled !== false && command === 'dev');
  return { enabled, path: settings.path ?? '/massic-guide', layout: settings.layout };
}

function virtualModules(
  files: { config?: string; form?: string; layout?: string; blogSidebar?: string },
  preset: MassicPreset,
  has404: boolean
): Record<string, string> {
  const config = [
    `import { defineMassicConfig } from ${id(source('core/config.ts'))};`,
    files.config ? `import siteConfig from ${id(files.config)};` : 'const siteConfig = undefined;',
    'export default siteConfig ?? defineMassicConfig();',
    `export const hasNotFoundPage = ${has404};`,
  ];
  const options = [
    `import { createRenderOptions } from ${id(source('astro/options.ts'))};`,
    `import config from ${id(CONFIG_ID)};`,
    files.form ? `import Form from ${id(files.form)};` : 'const Form = undefined;',
    'const options = createRenderOptions(config);',
    `const classes = { ...${JSON.stringify(presetClasses[preset])}, ...options.classes };`,
    'export default { ...options, classes, ...(Form ? { formComponent: Form } : {}) };',
  ];
  const component = (file?: string) => (file ? `export { default } from ${id(file)};` : 'export default undefined;');
  return {
    [CONFIG_ID]: config.join('\n'),
    [OPTIONS_ID]: options.join('\n'),
    [LAYOUT_ID]: component(files.layout),
    [BLOG_SIDEBAR_ID]: component(files.blogSidebar),
  };
}

/** Routes the publishing rules see. Massic's own internal routes are left out. */
function siteRoutes(routes: IntegrationResolvedRoute[]): SiteRoute[] {
  return routes
    .filter(
      (route) =>
        route.type !== 'fallback' && route.pattern !== publishingEndpoint && route.pattern !== publishingRenderRoute
    )
    .map((route) => ({
      pattern: route.pattern,
      pathname: route.pathname ?? null,
      regexp: route.patternRegex.source,
      type: route.type,
      prerendered: route.isPrerendered,
    }));
}

/** A request-time `/blog/[slug]` template that already renders Massic blog sections keeps serving published posts. */
function massicBlogRoute(root: string, routes: IntegrationResolvedRoute[]): string | undefined {
  const route = routes.find(
    (item) => item.type === 'page' && !item.isPrerendered && /^\/blog\/\[[^\]/.]+\]\/?$/.test(item.pattern)
  );
  if (!route) return;
  try {
    const template = readFileSync(resolve(root, route.entrypoint), 'utf8');
    return /massicHero|<MassicSection|<MassicBody|massicBlogFields/.test(template) ? route.pattern : undefined;
  } catch {
    return undefined;
  }
}

export default function massic(options: MassicIntegrationOptions = {}): AstroIntegration {
  const preset = options.preset ?? 'astrowind';
  const enabled = Boolean(options.publishing);
  const publishing = typeof options.publishing === 'object' ? options.publishing : {};
  let root = process.cwd();
  let trailingSlash: 'always' | 'never' | 'ignore' = 'ignore';
  let reservedPaths: string[] = [];
  let redirectPaths: string[] = [];
  let staticPaths: string[] = [];
  let guidePath: string | null = null;
  let adapterName: string | undefined;
  let invalidatePublishing = () => {};
  let routes: IntegrationResolvedRoute[] = [];
  const nativePages = new Map<string, string>();
  for (const [path, template] of Object.entries(options.nativePages ?? {})) {
    const normalized = normalizePublishingPath(path);
    if (!normalized || normalized === '/' || /^\/(?:api|studio|404)(?:\/|$)/.test(normalized)) {
      throw new Error(`@massic/sections: ${path} cannot be registered as a native page.`);
    }
    if (nativePages.has(normalized)) throw new Error(`@massic/sections: duplicate native page ${normalized}.`);
    nativePages.set(normalized, template);
  }
  const studioPath = () =>
    publishing.studioPath ?? (routes.some((route) => /^\/studio(?:\/|$)/.test(route.pattern)) ? '/studio' : null);
  const settings = () => ({
    workspace: publishing.workspace ?? 'default',
    profile: publishing.profile ?? 'standard',
    trailingSlash: trailingSlash === 'never' ? 'never' : 'always',
    renderPath: trailingSlash === 'always' ? `${publishingRenderRoute}/` : publishingRenderRoute,
    reservedPaths,
    redirectPaths,
    staticPaths,
    guidePath,
    studioPath: studioPath(),
    legacyPages: publishing.legacyPages ?? true,
    blogRoute: publishing.blogRoute ?? massicBlogRoute(root, routes),
    routing: adapterName === '@astrojs/vercel' ? 'vercel-build-output' : 'server',
    routes: siteRoutes(routes),
  });
  return {
    name: '@massic/sections',
    hooks: {
      'astro:config:setup': ({ config, command, updateConfig, injectScript, injectRoute, addMiddleware, logger }) => {
        root = fileURLToPath(config.root);
        const local = (path: string) => (isAbsolute(path) ? path : resolve(root, path));
        const configFile = options.config
          ? local(options.config)
          : ['ts', 'mjs', 'js'].map((ext) => local(`src/massic.config.${ext}`)).find(existsSync);
        if (options.config && !existsSync(configFile as string))
          throw new Error(`@massic/sections: ${configFile} not found`);
        const guide = guideSettings(options.guide, command);
        if (guide.enabled) {
          guidePath = guide.path;
          reservedPaths = normalizePaths([guide.path]);
        }
        const layoutOption = options.layout ?? guide.layout;
        const layout = layoutOption && local(layoutOption);
        if (layout && !existsSync(layout)) throw new Error(`@massic/sections: layout ${layout} not found`);
        const pagesDir = fileURLToPath(new URL('pages/', config.srcDir));
        const has404 = ['404.astro', '404.md', '404.mdx'].some((name) => existsSync(resolve(pagesDir, name)));
        const blogSidebar = resolve(fileURLToPath(config.srcDir), BLOG_SIDEBAR);
        const modules = virtualModules(
          {
            config: configFile,
            form: options.form && local(options.form),
            layout,
            blogSidebar: existsSync(blogSidebar) ? blogSidebar : undefined,
          },
          preset,
          has404
        );
        const nativeTemplates = [...nativePages].map(([path, template]) => {
          const file = local(template);
          if (!file.endsWith('.astro') || !existsSync(file)) {
            throw new Error(`@massic/sections: native page ${path} needs an existing Astro template.`);
          }
          return `[${id(path)}, () => import(${id(file)}).then(module => module.default)]`;
        });
        modules[NATIVE_PAGES_ID] = `export default new Map([${nativeTemplates.join(', ')}]);`;
        if (enabled && !layout) throw new Error('@massic/sections: publishing requires a site layout.');
        if (publishing.replacementPaths?.length || publishing.catchAll) {
          logger.warn(
            'publishing.replacementPaths and publishing.catchAll are no longer needed; run `npx massic init` to remove them.'
          );
        }
        if (nativePages.size) {
          logger.warn(
            'nativePages is deprecated: every page is replaceable. Run `npx massic init` to restore these routes.'
          );
        }
        updateConfig({
          vite: {
            ssr: { noExternal: ['@massic/sections'] },
            plugins: [
              {
                name: 'massic:virtual',
                resolveId: (request: string) =>
                  request in modules || request === PUBLISHING_ID ? `\0${request}` : undefined,
                load: (request: string) => {
                  if (request === `\0${PUBLISHING_ID}`) {
                    const version = enabled ? packageVersion() : '';
                    return `export const rendererVersion = ${JSON.stringify(version)}; export const nativePagePaths = ${JSON.stringify([...nativePages.keys()])}; export default ${JSON.stringify(enabled ? settings() : null)};`;
                  }
                  return request.startsWith('\0') ? modules[request.slice(1)] : undefined;
                },
                configureServer(server) {
                  invalidatePublishing = () => {
                    const node = server.moduleGraph.getModuleById(`\0${PUBLISHING_ID}`);
                    if (node) server.moduleGraph.invalidateModule(node);
                  };
                },
              },
            ],
          },
        });
        if (options.styles !== false) {
          const sheets = [source('styles/massic.css'), preset !== 'none' && source(`presets/${preset}.css`)];
          injectScript(
            'page-ssr',
            sheets
              .filter(Boolean)
              .map((sheet) => `import ${id(sheet as string)};`)
              .join('\n')
          );
        }
        if (guide.enabled) {
          injectRoute({ pattern: guide.path, entrypoint: source('astro/guide/GuideRoute.astro'), prerender: true });
        }
        for (const path of nativePages.keys()) {
          injectRoute({
            pattern: path,
            entrypoint: source('astro/pages/MassicNativePageRoute.astro'),
            prerender: false,
          });
        }
        const catchAll = rootCatchAll(pagesDir);
        if (enabled) {
          addMiddleware({ entrypoint: source('astro/runtime/middleware.ts'), order: 'pre' });
          injectRoute({
            pattern: publishingRenderRoute,
            entrypoint: source('astro/pages/MassicRenderRoute.astro'),
            prerender: false,
          });
          injectRoute({
            pattern: publishingEndpoint,
            entrypoint: source('astro/pages/publishingCapability.ts'),
            prerender: false,
          });
          logger.debug(`publishing on, preset ${preset}, config ${configFile ?? 'defaults'}`);
          return;
        }
        const pages = (options.pages ?? Boolean(layout)) && Boolean(layout) && !catchAll;
        if (pages) {
          const entry = config.adapter ? 'MassicPageRoute.astro' : 'MassicStaticPageRoute.astro';
          injectRoute({ pattern: '/[...massicPath]', entrypoint: source(`astro/pages/${entry}`) });
        } else if (options.pages && !layout) {
          logger.warn('Massic pages need the `layout` option (the site layout component); pages are off.');
        } else if (
          catchAll &&
          layout &&
          options.pages !== false &&
          !rendersMassicPages(readFileSync(join(pagesDir, catchAll), 'utf8'))
        ) {
          logger.warn(
            `src/pages/${catchAll} serves every path, so Massic pages are off. Render <MassicPage page={await getMassicPage(path)} /> there when it finds nothing.`
          );
        }
        logger.debug(`preset ${preset}, config ${configFile ?? 'defaults'}, pages ${pages ? 'on' : 'off'}`);
      },
      'astro:config:done': ({ config, injectTypes }) => {
        if ((enabled || nativePages.size > 0) && (!config.adapter || config.base !== '/')) {
          throw new Error('@massic/sections: publishing requires an Astro server adapter and base "/".');
        }
        adapterName = config.adapter?.name;
        trailingSlash = config.trailingSlash;
        redirectPaths = normalizePaths(Object.keys(config.redirects));
        reservedPaths = normalizePaths([...reservedPaths, ...redirectPaths]);
        staticPaths = normalizePaths(publicHtmlPaths(fileURLToPath(config.publicDir)));
        injectTypes({
          filename: 'massic.d.ts',
          content: `declare module '${OPTIONS_ID}' {
  const options: import('@massic/sections/astro').RenderOptions;
  export default options;
}
declare module '${PUBLISHING_ID}' {
  const settings: import('@massic/sections/astro/publishing.ts').MassicPublishingSettings | null;
  export default settings;
  export const rendererVersion: string;
  export const nativePagePaths: readonly string[];
}
declare module '${NATIVE_PAGES_ID}' {
  const pages: ReadonlyMap<string, () => Promise<import('astro/runtime/server/index.js').AstroComponentFactory>>;
  export default pages;
}
`,
        });
      },
      'astro:routes:resolved': ({ routes: resolved }) => {
        for (const path of nativePages.keys()) {
          const matches = resolved.filter((route) => normalizePublishingPath(route.pathname ?? '') === path);
          if (
            reservedPaths.includes(path) ||
            matches.length !== 1 ||
            matches[0]?.type !== 'page' ||
            matches[0].isPrerendered
          ) {
            throw new Error(
              `@massic/sections: native page ${path} must be the only server-rendered route at its URL. Move its original template outside src/pages.`
            );
          }
        }
        routes = resolved;
        invalidatePublishing();
        recordRoutes(root, resolved, [...nativePages.keys()]);
      },
      // The adapter is the first integration, so its build output exists when this hook runs.
      'astro:build:done': ({ logger }) => {
        if (!enabled || adapterName !== '@astrojs/vercel') return;
        const current = settings();
        const report = new VercelPublishingRouting({
          root,
          routes: current.routes,
          rules: {
            routes: current.routes,
            reservedPaths: current.reservedPaths,
            redirectPaths: current.redirectPaths,
            staticPaths: current.staticPaths,
            guidePath: current.guidePath,
            studioPath: current.studioPath,
          },
        }).apply();
        logger.info(
          `publishing routing: ${report.isrBypassed.length} server routes outside ISR, ${report.prerendered.length} prerendered pages with original fallback`
        );
      },
    },
  };
}
