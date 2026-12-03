import { join, relative, resolve } from 'node:path';
import type { ChangeSet } from '../changeset.ts';
import type { SiteProject, StudioProject } from '../detect/project.ts';
import { packageName, packageVersion } from '../files.ts';
import type { Finding } from '../models.ts';

/** `massic.config.ts`, `.env.example`, the `check:massic` script and the package installs. */
export class SiteFilesEdit {
  readonly #changes: ChangeSet;
  readonly #project: SiteProject;
  readonly #studio: StudioProject | null;
  readonly findings: Finding[] = [];

  constructor(changes: ChangeSet, project: SiteProject, studio: StudioProject | null) {
    this.#changes = changes;
    this.#project = project;
    this.#studio = studio;
  }

  apply() {
    this.#siteConfig();
    this.#envExample();
    this.#script();
    this.#installs();
  }

  #envRead(names: string[], fallback: string) {
    const ordered = [...new Set([...names.filter((name) => !name.startsWith('SANITY_STUDIO_')), fallback])];
    return ordered.map((name) => `env.${name}`).join(' ?? ');
  }

  #datasetRead(names: string[]) {
    const read = this.#envRead(names, 'SANITY_DATASET');
    return read.includes('??') ? `(${read})` : read;
  }

  #siteConfig() {
    if (this.#project.massicConfig) return;
    const { projectId, dataset } = this.#project.sanityEnv;
    const literal = (value: string | null | undefined, empty: string) =>
      JSON.stringify(value ?? empty).replaceAll('"', "'");
    const text = `// Connects this site to ${packageName}. Loaded by Astro and by the \`massic\` CLI (plain Node),
// so keep imports to plain .ts/.js files (no .astro, no ~ aliases).
import { defineMassicConfig } from '${packageName}/core';

const env: Record<string, string | undefined> =
  (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env ?? process.env;

export default defineMassicConfig({
  sanity: {
    projectId: ${this.#envRead(projectId, 'SANITY_PROJECT_ID')} ?? ${literal(this.#studio?.projectId, '')},
    dataset: ${this.#datasetRead(dataset)} || ${literal(this.#studio?.dataset, 'production')},
    token: env.SANITY_API_TOKEN || undefined,
  },
  render: { formFallback: { label: 'Contact us', href: '/contact/' } },
});
`;
    this.#changes.write('src/massic.config.ts', text, 'connect the site to Sanity for Massic pages');
    if (!this.#studio?.projectId && !projectId.length)
      this.findings.push({
        level: 'warn',
        file: 'src/massic.config.ts',
        message: 'No Sanity project id found in the Studio config or env files.',
        fix: 'Set SANITY_PROJECT_ID locally and in the Vercel project.',
      });
  }

  #envExample() {
    const env = this.#changes.read('.env.example') ?? '';
    const lines: string[] = [];
    const has = (pattern: RegExp) => pattern.test(env);
    if (!has(/^\s*#?\s*(PUBLIC_)?SANITY_PROJECT_ID=/m))
      lines.push('# Sanity project the site reads Massic pages from', 'SANITY_PROJECT_ID=');
    if (!has(/^\s*#?\s*(PUBLIC_)?SANITY_DATASET=/m)) lines.push('SANITY_DATASET=production');
    if (!has(/^\s*#?\s*SANITY_API_TOKEN=/m))
      lines.push('# Viewer token, only needed when the dataset is private', 'SANITY_API_TOKEN=');
    if (!has(/^\s*#?\s*SANITY_API_WRITE_TOKEN=/m))
      lines.push('# Editor token for `massic publish`. Never commit a real value.', 'SANITY_API_WRITE_TOKEN=');
    if (!lines.length) return;
    const separator = env && !env.endsWith('\n') ? '\n' : '';
    this.#changes.write(
      '.env.example',
      `${env}${separator}${env ? '\n' : ''}${lines.join('\n')}\n`,
      'document the Massic env vars'
    );
  }

  #script() {
    const text = this.#changes.read('package.json');
    if (!text || text.includes('massic doctor')) return;
    const parsed = JSON.parse(text) as { scripts?: Record<string, string> };
    if (parsed.scripts?.['check:massic']) return;
    parsed.scripts = { ...parsed.scripts, 'check:massic': 'massic doctor' };
    const indent = /^(\s+)"/m.exec(text)?.[1] ?? '  ';
    this.#changes.write('package.json', `${JSON.stringify(parsed, null, indent)}\n`, 'add the check:massic script');
  }

  /** Same spec the site uses, so the Studio renders the same section catalog. `file:` specs are re-based. */
  #spec(forDir: string) {
    const site = this.#project.dependency;
    if (!site) return `^${packageVersion()}`;
    const local = /^(file|link):(.+)$/.exec(site);
    if (!local) return site;
    const target = resolve(this.#project.root, local[2]);
    return `${local[1]}:${relative(join(this.#project.root, forDir), target).replaceAll('\\', '/')}`;
  }

  #installs() {
    if (!this.#project.dependency)
      this.#changes.install({
        directory: '.',
        name: packageName,
        spec: `^${packageVersion()}`,
        reason: 'the site renders Massic pages',
      });
    const studio = this.#studio;
    if (!studio || studio.packageDir === '.') return;
    const manifest = this.#changes.read(join(studio.packageDir, 'package.json'));
    if (!manifest) return;
    const parsed = JSON.parse(manifest) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const current = parsed.dependencies?.[packageName] ?? parsed.devDependencies?.[packageName];
    const wanted = this.#spec(studio.packageDir);
    if (current && SiteFilesEdit.sameMajorMinor(current, wanted)) return;
    this.#changes.install({
      directory: studio.packageDir,
      name: packageName,
      spec: wanted,
      reason: current
        ? `the Studio has ${current}; it must match the site`
        : 'the Studio registers Massic schema types',
    });
  }

  /** `^0.6.0` and `^0.6.2` render the same catalog; `^0.2.0` does not. */
  static sameMajorMinor(a: string, b: string) {
    if (a === b) return true;
    const version = (spec: string) => /(\d+)\.(\d+)/.exec(spec)?.slice(1, 3).join('.');
    return (
      !/^(file|link):/.test(a) && !/^(file|link):/.test(b) && version(a) !== undefined && version(a) === version(b)
    );
  }
}
