import { existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { MassicRoutingReport } from '../../integration/vercel.ts';
import { ProjectScanner, type SiteProject, type StudioProject } from '../detect/project.ts';
import { AstroConfigEdit, type AstroMassicState } from '../edits/astroConfig.ts';
import { SiteFilesEdit } from '../edits/siteFiles.ts';
import { LegacySiteHandlers } from '../edits/legacySite.ts';
import { packageName, packageVersion, read, walk } from '../files.ts';
import { loadConfig } from '../index.ts';
import type { CheckLine } from '../ui.ts';

/** Template token the AstroWind preset reads, the --ms-* token a site can set instead, and the fallback. */
type PresetToken = [token: string, override: string, fallback: string];

/** Checks that need only the working tree (and `.vercel/output` after a build). */
export class LocalDoctor {
  readonly root: string;
  readonly #project: SiteProject;
  readonly #astro: AstroMassicState;
  readonly #studio: StudioProject | null;

  static readonly presetTokens: PresetToken[] = [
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

  static readonly noneTokens = [
    '--ms-surface',
    '--ms-text',
    '--ms-accent',
    '--ms-action',
    '--ms-heading-font',
    '--ms-width',
    '--ms-gutter-desktop',
  ];

  constructor(root: string, studioDir?: string | null) {
    this.root = root;
    this.#project = new ProjectScanner(root).scan();
    this.#astro = AstroConfigEdit.inspect(read(join(root, this.#project.astroConfig)), this.#project.astroConfig);
    this.#studio =
      this.#project.studios.find((studio) => studio.dir === studioDir) ??
      (this.#project.studios.length === 1 ? this.#project.studios[0] : null);
  }

  #sources() {
    return walk(join(this.root, 'src'), ['.ts', '.mts', '.js', '.mjs', '.astro', '.css']);
  }

  async run(): Promise<CheckLine[]> {
    return [...this.setup(), ...this.publishing(), ...this.studio(), ...(await this.config()), ...this.theme()];
  }

  setup(): CheckLine[] {
    const checks: CheckLine[] = [];
    if (!this.#astro.installed)
      checks.push({
        status: 'fail',
        label: `${this.#project.astroConfig} does not use ${packageName}/integration`,
        fix: 'npx massic init',
      });
    else
      checks.push({ status: 'pass', label: 'Astro integration installed', detail: this.#astro.layout ?? 'no layout' });
    if (this.#astro.guide)
      checks.push({
        status: 'warn',
        label: 'The guide is on in production builds',
        fix: 'Remove guide: true (it is dev-only by default).',
      });
    const copy = join(this.root, 'src/massic-sections');
    if (existsSync(join(copy, '.ejected')))
      checks.push({ status: 'pass', label: 'Library ejected into src/massic-sections' });
    else if (existsSync(copy))
      checks.push({
        status: 'warn',
        label: 'A hand-copied src/massic-sections folder exists',
        fix: 'Switch its imports to the package and delete it.',
      });
    for (const file of this.#sources().filter((path) => path.endsWith('.css')))
      if (/massic-sections\/styles\/massic\.css|@massic\/sections\/styles\.css/.test(read(file)))
        checks.push({
          status: 'warn',
          label: `${relative(this.root, file)} imports the Massic stylesheet`,
          fix: 'Remove it; the integration injects it.',
        });
    const gitignore = read(join(this.root, '.gitignore'));
    if (!/^\.env(\*|\.\*)?$/m.test(gitignore))
      checks.push({
        status: 'fail',
        label: '.env is not in .gitignore',
        fix: 'Add .env to .gitignore; tokens must never be committed.',
      });
    return checks;
  }

  publishing(): CheckLine[] {
    const checks: CheckLine[] = [];
    const astro = this.#astro;
    if (!astro.installed) return checks;
    if (astro.publishing === 'on')
      checks.push({
        status: 'pass',
        label: 'Site-wide publishing on',
        detail: `workspace ${astro.workspace ?? 'default'}`,
      });
    else if (astro.publishing === 'conditional')
      checks.push({
        status: 'warn',
        label: 'Publishing is behind an expression',
        fix: 'Make sure it is on in production, or rerun npx massic init.',
      });
    else checks.push({ status: 'fail', label: 'Publishing is off', fix: 'npx massic init' });
    if (astro.deprecated.length)
      checks.push({
        status: 'warn',
        label: `Deprecated options: ${astro.deprecated.join(', ')}`,
        fix: 'npx massic init migrates them.',
      });
    if (!astro.adapter)
      checks.push({
        status: 'fail',
        label: 'No server adapter',
        fix: 'Massic pages render on request: add an adapter such as @astrojs/vercel.',
      });
    else if (astro.adapter === '@astrojs/vercel') {
      if (astro.edgeMiddleware)
        checks.push({
          status: 'fail',
          label: 'Vercel edgeMiddleware is on',
          fix: 'Remove edgeMiddleware so Massic middleware runs in the page function (npx massic init).',
        });
      else checks.push(this.#routing());
    } else
      checks.push({
        status: 'warn',
        label: `Adapter ${astro.adapter}`,
        detail:
          'publishing works on request-time routes; prerendered and ISR pages are only routed automatically on Vercel',
      });
    for (const file of LegacySiteHandlers.endpoints)
      if (existsSync(join(this.root, file)))
        checks.push({
          status: 'fail',
          label: `${file} shadows the package capability endpoint`,
          fix: 'npx massic init removes it.',
        });
    return checks;
  }

  #routing(): CheckLine {
    const file = join(this.root, '.vercel/output/massic-routing.json');
    if (!existsSync(file))
      return {
        status: 'warn',
        label: 'Vercel routing not verified',
        detail: 'run astro build once to check the build output',
      };
    try {
      const report = JSON.parse(readFileSync(file, 'utf8')) as MassicRoutingReport;
      return {
        status: 'pass',
        label: 'Vercel routing patched',
        detail: `${report.isrBypassed.length} ISR routes bypassed, ${report.prerendered.length} prerendered pages routed (adapter ${report.adapterVersion})`,
      };
    } catch {
      return {
        status: 'warn',
        label: '.vercel/output/massic-routing.json is unreadable',
        fix: 'Run astro build again.',
      };
    }
  }

  studio(): CheckLine[] {
    const studio = this.#studio;
    if (!studio)
      return [
        {
          status: 'fail',
          label: this.#project.studios.length ? 'Several Sanity Studios found' : 'No Sanity Studio found',
          fix: this.#project.studios.length
            ? 'Pass --studio <dir>.'
            : 'Massic publishes into the Studio schema; add sanity.config.* or pass --studio.',
        },
      ];
    const checks: CheckLine[] = [];
    const text = read(join(this.root, studio.configFile));
    const schema = /withMassicSchema\([^)]*publishing:\s*true/s.test(text);
    checks.push(
      schema
        ? { status: 'pass', label: 'Studio schema has Massic pages and publishing fields', detail: studio.configFile }
        : {
            status: 'fail',
            label: 'Studio schema is missing publishing',
            fix: 'types: withMassicSchema(schemaTypes, { publishing: true }) (npx massic init)',
          }
    );
    checks.push(
      text.includes('massicPublishingPlugin')
        ? { status: 'pass', label: 'Studio publish guard installed' }
        : {
            status: 'fail',
            label: 'Studio publish guard missing',
            fix: 'Add massicPublishingPlugin() to plugins (npx massic init).',
          }
    );
    checks.push(this.#catalog(studio));
    return checks;
  }

  /** Site and Studio must install the same section catalog, or Studio rejects published pages. */
  #catalog(studio: StudioProject): CheckLine {
    const site = this.#installed('.') ?? packageVersion();
    if (studio.packageDir === '.') return { status: 'pass', label: 'Studio shares the site install', detail: site };
    const manifest = read(join(this.root, studio.packageDir, 'package.json'));
    if (!manifest.includes(packageName) && !existsSync(join(this.root, 'src/massic-sections/.ejected')))
      return {
        status: 'fail',
        label: `${studio.packageDir}/package.json does not depend on ${packageName}`,
        fix: 'npx massic init installs it.',
      };
    const installed = this.#installed(studio.packageDir);
    if (!installed)
      return {
        status: 'warn',
        label: 'Studio dependencies not installed',
        fix: `npm install --prefix ${studio.packageDir}`,
      };
    return SiteFilesEdit.sameMajorMinor(installed, site)
      ? { status: 'pass', label: 'Studio and site use the same section catalog', detail: `${packageName} ${site}` }
      : {
          status: 'fail',
          label: `Studio has ${packageName} ${installed}, site has ${site}`,
          fix: `npm i ${packageName}@${site} --prefix ${studio.packageDir}`,
        };
  }

  #installed(dir: string) {
    try {
      return String(JSON.parse(read(join(this.root, dir, 'node_modules', packageName, 'package.json'))).version);
    } catch {
      return null;
    }
  }

  async config(): Promise<CheckLine[]> {
    try {
      const { config, file } = await loadConfig(this.root, undefined, { quiet: true });
      const checks: CheckLine[] = [
        file
          ? { status: 'pass', label: 'Site config loads', detail: relative(this.root, file) }
          : { status: 'warn', label: 'No src/massic.config.ts', fix: 'npx massic init' },
      ];
      if (!config.sanity.projectId)
        checks.push({
          status: 'warn',
          label: 'Sanity project id is empty here',
          fix: 'Set SANITY_PROJECT_ID locally and in the deploy environment.',
        });
      return checks;
    } catch (error) {
      return [{ status: 'fail', label: 'Site config failed to load', detail: (error as Error).message }];
    }
  }

  theme(): CheckLine[] {
    const files = this.#sources();
    const text = files.map(read).join('\n');
    const checks: CheckLine[] = [];
    for (const file of files) {
      const content = read(file);
      const name = relative(this.root, file);
      const space = content.match(
        /--ms-space-(?:mobile|desktop)\s*:\s*var\(--[\w-]*(?:hero|compact|tight|large|xl)[\w-]*/
      );
      if (space)
        checks.push({
          status: 'warn',
          label: `${name} maps ${space[0].split(':')[0]} to a hero or compact token`,
          fix: "Use the spacing between the site's content sections.",
        });
      if (file.endsWith('.astro') && /\[&_a\]:/.test(content) && /<slot|Massic/.test(content))
        checks.push({
          status: 'warn',
          label: `${name} styles every link with [&_a]:`,
          fix: 'Use [&_a:not(.ms-action)]: so Massic buttons keep their style.',
        });
    }
    if ((this.#astro.preset ?? 'astrowind') === 'none') {
      const mapped = new Set(text.match(/--ms-[a-z0-9-]+(?=\s*:)/g) ?? []);
      const missing = LocalDoctor.noneTokens.filter((token) => !mapped.has(token));
      checks.push(
        missing.length
          ? { status: 'warn', label: `preset: 'none' and tokens not set`, detail: missing.join(', ') }
          : { status: 'pass', label: 'Core --ms-* tokens set' }
      );
      return checks;
    }
    const missing = LocalDoctor.presetTokens.filter(
      ([token, override]) => !text.includes(token) && !new RegExp(`${override}\\s*:`).test(text)
    );
    for (const [token, override, fallback] of missing)
      checks.push({
        status: 'warn',
        label: `${token} not found and ${override} not set`,
        detail: `the preset uses ${fallback}`,
      });
    if (!missing.length) checks.push({ status: 'pass', label: 'AstroWind preset tokens found' });
    for (const name of ['btn-primary', 'btn-secondary'])
      if (!new RegExp(`(@utility\\s+${name}\\b|\\.${name}\\b)`).test(text))
        checks.push({
          status: 'warn',
          label: `Button class "${name}" is not defined`,
          fix: 'Set render.classes or define the class.',
        });
    return checks;
  }
}
