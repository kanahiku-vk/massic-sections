import { existsSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { findFirst, packageName, packageVersion, read, walk } from './files.ts';
import { rendersMassicPages, rootCatchAll } from '../integration/routes.ts';
import { loadConfig } from './index.ts';
import { manualSteps } from './init.ts';

type Level = 'ok' | 'warn' | 'error';
type Check = [level: Level, message: string];

/** Template tokens the AstroWind preset reads, and the fallback used when a site lacks them. */
// Template token the AstroWind preset reads, the --ms-* token a site can set instead, and the fallback.
const presetTokens: [token: string, override: string, fallback: string][] = [
  ['--aw-color-bg-page', '--ms-surface', 'system background'],
  ['--aw-color-text-default', '--ms-text', 'system text colour'],
  ['--aw-color-text-heading', '--ms-heading', 'body text colour'],
  ['--aw-color-accent', '--ms-accent', 'system link colour'],
  ['--aw-color-btn-primary-bg', '--ms-action', 'accent colour'],
  ['--aw-text-h1', '--ms-h1-desktop', 'library heading sizes'],
  ['--aw-text-h4', '--ms-h4-desktop', 'library card title size'],
  ['--aw-text-body', '--ms-body-size', 'library body size'],
  ['--aw-layout-max-width', '--ms-width', '1440px container'],
  ['--aw-layout-padding-x', '--ms-gutter-desktop', '4rem desktop gutter (AstroWind md:px-16)'],
  ['--aw-layout-padding-x-mobile', '--ms-gutter-mobile', '1.25rem mobile gutter (AstroWind px-5)'],
  ['--aw-section-padding-desktop', '--ms-space-desktop', '5rem section spacing'],
  ['--aw-reading-width', '--ms-reading-width', '48rem reading column'],
];

const sources = (root: string) => walk(join(root, 'src'), ['.ts', '.mts', '.js', '.mjs', '.astro', '.css']);

function setupChecks(root: string): Check[] {
  const checks: Check[] = [];
  const astroFile = findFirst(root, ['astro.config.ts', 'astro.config.mts', 'astro.config.mjs', 'astro.config.js']);
  const astro = astroFile ? read(astroFile) : '';
  if (!astroFile) checks.push(['error', 'No astro.config.* found. Run doctor from the site root or pass --root.']);
  else if (!astro.includes(`${packageName}/integration`))
    checks.push(['error', `astro config does not use ${packageName}/integration. Run \`npx massic init\`.`]);
  else checks.push(['ok', 'Astro integration is installed.']);
  if (/guide:\s*true/.test(astro))
    checks.push([
      'warn',
      'The guide is enabled in production builds (guide: true). Use the default (dev only) before launch.',
    ]);

  const studioFiles = [
    ...walk(join(root, 'studio'), ['.ts', '.js', '.tsx']),
    ...['sanity.config.ts', 'sanity.config.js'].map((f) => join(root, f)),
  ];
  const studio = studioFiles.map(read).join('\n');
  if (studio.includes('withMassicSchema'))
    checks.push(['ok', 'Studio schema includes the Massic sections, page document and blog fields.']);
  else if (/massicPlugin|massicSchemaTypes/.test(studio))
    checks.push([
      'warn',
      'Studio registers Massic types by hand. Use types: withMassicSchema(schemaTypes) to get the page document too.',
    ]);
  else
    checks.push([
      'error',
      `Studio does not include Massic. Wrap the schema: types: withMassicSchema(schemaTypes) from ${packageName}/sanity.`,
    ]);
  const studioManifest = join(root, 'studio/package.json');
  if (
    existsSync(studioManifest) &&
    !read(studioManifest).includes(packageName) &&
    !existsSync(join(root, 'src/massic-sections/.ejected'))
  ) {
    checks.push([
      'error',
      `studio/package.json does not depend on ${packageName}. Run \`npm i ${packageName} --prefix studio\`.`,
    ]);
  }

  const files = sources(root);
  const catchAll = rootCatchAll(join(root, 'src/pages'));
  if (catchAll)
    checks.push(
      rendersMassicPages(read(join(root, 'src/pages', catchAll)))
        ? ['ok', `Massic pages are served by src/pages/${catchAll}.`]
        : [
            'warn',
            `src/pages/${catchAll} answers every path, so Massic pages are off. Render <MassicPage page={await getMassicPage(path)} /> there.`,
          ]
    );
  else
    checks.push(
      /massic\(\{[^)]*layout:/s.test(astro)
        ? ['ok', 'Massic pages are served at their path in the site layout.']
        : ['warn', "Massic pages are off: pass the site layout, massic({ layout: './src/layouts/PageLayout.astro' })."]
    );
  for (const step of manualSteps(root)) if (!step.startsWith('src/pages/')) checks.push(['warn', step]);

  const copy = join(root, 'src/massic-sections');
  if (existsSync(join(copy, '.ejected')))
    checks.push(['ok', 'Library is ejected into src/massic-sections (package updates no longer apply).']);
  else if (existsSync(copy))
    checks.push([
      'warn',
      'A hand-copied src/massic-sections folder exists. Switch its imports to the package and delete it.',
    ]);
  const doubleCss = files.filter(
    (file) =>
      file.endsWith('.css') && /massic-sections\/styles\/massic\.css|@massic\/sections\/styles\.css/.test(read(file))
  );
  for (const file of doubleCss)
    checks.push(['warn', `${relative(root, file)} imports the Massic stylesheet; the integration already injects it.`]);

  const gitignore = read(join(root, '.gitignore'));
  if (!/^\.env$/m.test(gitignore) && !/^\.env\*?$/m.test(gitignore))
    checks.push(['error', '.env is not in .gitignore. The Sanity write token must never be committed.']);
  if (!existsSync(join(root, '.astro/massic-routes.json')))
    checks.push(['warn', 'Site routes are not recorded yet. Run `astro dev` or `astro build` once.']);
  return checks;
}

function layoutChecks(root: string): Check[] {
  const checks: Check[] = [];
  for (const file of sources(root)) {
    const text = read(file);
    const name = relative(root, file);
    const space = text.match(/--ms-space-(?:mobile|desktop)\s*:\s*var\(--[\w-]*(?:hero|compact|tight|large|xl)[\w-]*/);
    if (space)
      checks.push([
        'warn',
        `${name} maps ${space[0].split(':')[0]} to a hero or compact token. Use the spacing between the site's content sections.`,
      ]);
    if (file.endsWith('.astro') && /\[&_a\]:/.test(text) && /<slot|Massic/.test(text))
      checks.push([
        'warn',
        `${name} styles every link with [&_a]: utilities, which restyles Massic buttons inside it. Use [&_a:not(.ms-action)]: instead.`,
      ]);
  }
  return checks;
}

function themeChecks(root: string, astro: string): Check[] {
  const preset = /preset:\s*['"]none['"]/.test(astro) ? 'none' : 'astrowind';
  const text = sources(root).map(read).join('\n');
  const checks: Check[] = layoutChecks(root);
  if (preset === 'none') {
    const mapped = new Set(text.match(/--ms-[a-z0-9-]+(?=\s*:)/g) ?? []);
    const needed = [
      '--ms-surface',
      '--ms-text',
      '--ms-accent',
      '--ms-action',
      '--ms-heading-font',
      '--ms-width',
      '--ms-gutter-desktop',
    ];
    const missing = needed.filter((token) => !mapped.has(token));
    checks.push(
      missing.length
        ? ['warn', `preset: 'none' and these tokens are not set: ${missing.join(', ')}`]
        : ['ok', 'Core --ms-* tokens are set.']
    );
    return checks;
  }
  const missing = presetTokens.filter(
    ([token, override]) => !text.includes(token) && !new RegExp(`${override}\\s*:`).test(text)
  );
  for (const [token, override, fallback] of missing)
    checks.push(['warn', `${token} not found and ${override} is not set; the preset uses ${fallback}.`]);
  if (!missing.length) checks.push(['ok', 'Every template token the AstroWind preset reads exists.']);
  for (const name of ['btn-primary', 'btn-secondary']) {
    if (!new RegExp(`(@utility\\s+${name}\\b|\\.${name}\\b)`).test(text)) {
      checks.push([
        'warn',
        `The preset uses the site class "${name}" for buttons but the site does not define it. Set render.classes or define it.`,
      ]);
    }
  }
  return checks;
}

export async function runDoctor(args: string[]) {
  const { values } = parseArgs({ args, options: { root: { type: 'string' }, config: { type: 'string' } } });
  const root = resolve(values.root ?? '.');
  console.log(`${packageName} ${packageVersion()} — ${root}\n`);
  const astro = read(
    findFirst(root, ['astro.config.ts', 'astro.config.mts', 'astro.config.mjs', 'astro.config.js']) ?? ''
  );
  const checks = [...setupChecks(root), ...themeChecks(root, astro)];
  try {
    const { config, file } = await loadConfig(root, values.config);
    checks.push(
      file ? ['ok', `Config loads: ${relative(root, file)}`] : ['warn', 'No src/massic.config.ts; using defaults.']
    );
    if (!config.sanity.projectId)
      checks.push([
        'warn',
        'Sanity project id is empty here (set SANITY_PROJECT_ID); images resolve only when it is set.',
      ]);
  } catch (error) {
    checks.push(['error', `Config failed to load: ${(error as Error).message}`]);
  }
  const icon = { ok: '✓', warn: '⚠', error: '✗' };
  for (const [level, message] of checks) console.log(`${icon[level]} ${message}`);
  const errors = checks.filter(([level]) => level === 'error').length;
  const warnings = checks.filter(([level]) => level === 'warn').length;
  console.log(`\n${errors} errors, ${warnings} warnings. Open /massic-guide/ in dev for the visual setup check.`);
  if (errors) process.exitCode = 1;
}
