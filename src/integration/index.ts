import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';
import type { SiteClasses } from '../core/config.ts';

export type MassicPreset = 'astrowind' | 'none';
export type MassicGuideOptions = {
  /** `dev` (default) = dev server only; `true` = also in builds (or set MASSIC_GUIDE=true). */
  enabled?: boolean | 'dev';
  /** Route for the guide. Default `/massic-guide`. */
  path?: string;
  /** Site layout component (receives `metadata`), e.g. `./src/layouts/PageLayout.astro`. */
  layout?: string;
};
export type MassicIntegrationOptions = {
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
const LAYOUT_ID = 'virtual:massic/guide-layout';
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

function optionsModule(configFile: string | undefined, form: string | undefined, preset: MassicPreset) {
  return [
    `import { createRenderOptions } from ${id(source('astro/options.ts'))};`,
    `import { defineMassicConfig } from ${id(source('core/config.ts'))};`,
    configFile ? `import siteConfig from ${id(configFile)};` : 'const siteConfig = undefined;',
    form ? `import Form from ${id(form)};` : 'const Form = undefined;',
    'const config = siteConfig ?? defineMassicConfig();',
    'const options = createRenderOptions(config);',
    `const classes = { ...${JSON.stringify(presetClasses[preset])}, ...options.classes };`,
    'export default { ...options, classes, ...(Form ? { formComponent: Form } : {}) };',
  ].join('\n');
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
        const modules: Record<string, string> = {
          [OPTIONS_ID]: optionsModule(configFile, options.form && local(options.form), preset),
          [LAYOUT_ID]: guide.layout
            ? `export { default } from ${id(local(guide.layout))};`
            : 'export default undefined;',
        };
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
        logger.debug(
          `preset ${preset}, config ${configFile ?? 'defaults'}, guide ${guide.enabled ? guide.path : 'off'}`
        );
      },
      'astro:config:done': ({ injectTypes }) => {
        injectTypes({
          filename: 'massic.d.ts',
          content: `declare module '${OPTIONS_ID}' {\n  const options: import('@massic/sections/astro').RenderOptions;\n  export default options;\n}\n`,
        });
      },
      'astro:routes:resolved': ({ routes }) => {
        // Static routes the site serves, so `massic check/publish` can reject colliding artifact paths.
        const paths = routes
          .filter((route) => route.origin === 'project' && route.params.length === 0 && route.type !== 'endpoint')
          .map((route) => (route.pattern.endsWith('/') ? route.pattern : `${route.pattern}/`));
        const file = resolve(root, '.astro/massic-routes.json');
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, `${JSON.stringify({ paths: [...new Set(paths)].sort() }, null, 2)}\n`);
      },
    },
  };
}
