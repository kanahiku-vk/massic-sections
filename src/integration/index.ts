import { existsSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';
import type { SiteClasses } from '../core/config.ts';
import { recordRoutes, rootCatchAll } from './routes.ts';

export type MassicPreset = 'astrowind' | 'none';
export type MassicGuideOptions = {
  /** `dev` (default) = dev server only; `true` = also in builds (or set MASSIC_GUIDE=true). */
  enabled?: boolean | 'dev';
  /** Route for the guide. Default `/massic-guide`. */
  path?: string;
  /** Same as the top-level `layout` option, which takes precedence. */
  layout?: string;
};
export type MassicIntegrationOptions = {
  /** Site layout component (receives `metadata`) for Massic pages and the guide, e.g. `./src/layouts/PageLayout.astro`. */
  layout?: string;
  /** Serve published Massic pages at their path. Default `true` when `layout` is set. */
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
};

const OPTIONS_ID = 'virtual:massic/options';
const CONFIG_ID = 'virtual:massic/config';
const LAYOUT_ID = 'virtual:massic/layout';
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

function guideSettings(guide: MassicIntegrationOptions['guide'], command: string) {
  const settings: MassicGuideOptions = typeof guide === 'object' ? guide : { enabled: guide ?? 'dev' };
  const enabled =
    process.env.MASSIC_GUIDE === 'true' ||
    settings.enabled === true ||
    (settings.enabled !== false && command === 'dev');
  return { enabled, path: settings.path ?? '/massic-guide', layout: settings.layout };
}

function virtualModules(
  files: { config?: string; form?: string; layout?: string },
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
  const layout = files.layout ? `export { default } from ${id(files.layout)};` : 'export default undefined;';
  return { [CONFIG_ID]: config.join('\n'), [OPTIONS_ID]: options.join('\n'), [LAYOUT_ID]: layout };
}

export default function massic(options: MassicIntegrationOptions = {}): AstroIntegration {
  const preset = options.preset ?? 'astrowind';
  let root = process.cwd();
  return {
    name: '@massic/sections',
    hooks: {
      'astro:config:setup': ({ config, command, updateConfig, injectScript, injectRoute, logger }) => {
        root = fileURLToPath(config.root);
        const local = (path: string) => (isAbsolute(path) ? path : resolve(root, path));
        const configFile = options.config
          ? local(options.config)
          : ['ts', 'mjs', 'js'].map((ext) => local(`src/massic.config.${ext}`)).find(existsSync);
        if (options.config && !existsSync(configFile as string))
          throw new Error(`@massic/sections: ${configFile} not found`);
        const guide = guideSettings(options.guide, command);
        const layoutOption = options.layout ?? guide.layout;
        const layout = layoutOption && local(layoutOption);
        if (layout && !existsSync(layout)) throw new Error(`@massic/sections: layout ${layout} not found`);
        const pagesDir = fileURLToPath(new URL('pages/', config.srcDir));
        const has404 = ['404.astro', '404.md', '404.mdx'].some((name) => existsSync(resolve(pagesDir, name)));
        const modules = virtualModules(
          { config: configFile, form: options.form && local(options.form), layout },
          preset,
          has404
        );
        updateConfig({
          vite: {
            ssr: { noExternal: ['@massic/sections'] },
            plugins: [
              {
                name: 'massic:virtual',
                resolveId: (request: string) => (request in modules ? `\0${request}` : undefined),
                load: (request: string) => (request.startsWith('\0') ? modules[request.slice(1)] : undefined),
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
        const catchAll = rootCatchAll(pagesDir);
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
          !readFileSync(join(pagesDir, catchAll), 'utf8').includes('getMassicPage')
        ) {
          logger.warn(
            `src/pages/${catchAll} serves every path, so Massic pages are off. Render <MassicPage page={await getMassicPage(path)} /> there when it finds nothing.`
          );
        }
        logger.debug(`preset ${preset}, config ${configFile ?? 'defaults'}, pages ${pages ? 'on' : 'off'}`);
      },
      'astro:config:done': ({ injectTypes }) => {
        injectTypes({
          filename: 'massic.d.ts',
          content: `declare module '${OPTIONS_ID}' {\n  const options: import('@massic/sections/astro').RenderOptions;\n  export default options;\n}\n`,
        });
      },
      'astro:routes:resolved': ({ routes }) => recordRoutes(root, routes),
    },
  };
}
