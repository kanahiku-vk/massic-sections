import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { packageName, walk } from '../files.ts';
import { ModuleSource } from '../source/module.ts';

export type StudioProject = {
  /** Studio directory relative to the site root (`.` when the Studio is embedded). */
  dir: string;
  /** `sanity.config.*`, relative to the site root. */
  configFile: string;
  /** Directory of the package that owns the Studio's dependencies, relative to the site root. */
  packageDir: string;
  /** Workspace names in the config (`default` when unnamed). */
  workspaces: string[];
  /** `structure.*` beside the config, when the Studio has a hand-written desk structure. */
  structureFile: string | null;
  projectId: string | null;
  dataset: string | null;
};

export type LayoutCandidate = { path: string; pages: number; homepage: boolean };

export type SiteProject = {
  root: string;
  packageJson: Record<string, unknown>;
  astroConfig: string;
  massicConfig: string | null;
  layouts: LayoutCandidate[];
  studios: StudioProject[];
  /** Env names the site already reads for the Sanity project and dataset. */
  sanityEnv: { projectId: string[]; dataset: string[] };
  preset: 'astrowind' | 'none';
  /** `@massic/sections` spec in the site's package.json. */
  dependency: string | null;
};

/** Reads an Astro + Sanity project without changing it. */
export class ProjectScanner {
  readonly root: string;

  static readonly astroConfigs = ['astro.config.ts', 'astro.config.mts', 'astro.config.mjs', 'astro.config.js'];
  static readonly studioConfigs = [
    'sanity.config.ts',
    'sanity.config.tsx',
    'sanity.config.js',
    'sanity.config.jsx',
    'sanity.config.mjs',
  ];
  static readonly massicConfigs = [
    'src/massic.config.ts',
    'src/massic.config.mjs',
    'src/massic.config.js',
    'massic.config.ts',
    'massic.config.mjs',
  ];
  static readonly studioDirs = [
    '.',
    'studio',
    'sanity',
    'cms',
    'apps/studio',
    'apps/sanity',
    'packages/studio',
    '../studio',
    '../sanity',
  ];

  constructor(root: string) {
    this.root = resolve(root);
  }

  #rel(path: string) {
    return relative(this.root, path).replaceAll('\\', '/') || '.';
  }

  #read(path: string) {
    const file = join(this.root, path);
    return existsSync(file) ? readFileSync(file, 'utf8') : '';
  }

  scan(): SiteProject {
    const packageFile = join(this.root, 'package.json');
    if (!existsSync(packageFile))
      throw new Error(`No package.json in ${this.root}. Run massic init from the Astro site root.`);
    const astroConfig = ProjectScanner.astroConfigs.find((name) => existsSync(join(this.root, name)));
    if (!astroConfig) throw new Error(`No astro.config.* in ${this.root}. Run massic init from the Astro site root.`);
    const packageJson = JSON.parse(readFileSync(packageFile, 'utf8')) as Record<string, unknown>;
    const deps = {
      ...(packageJson.dependencies as Record<string, string> | undefined),
      ...(packageJson.devDependencies as Record<string, string> | undefined),
    };
    return {
      root: this.root,
      packageJson,
      astroConfig,
      massicConfig: ProjectScanner.massicConfigs.find((name) => existsSync(join(this.root, name))) ?? null,
      layouts: this.layouts(),
      studios: this.studios(),
      sanityEnv: this.sanityEnv(),
      preset: this.preset(),
      dependency: deps[packageName] ?? null,
    };
  }

  /** Layout components ranked by how many pages use them; the homepage's layout first. */
  layouts(): LayoutCandidate[] {
    const src = join(this.root, 'src');
    const layouts = walk(src, ['.astro']).filter(
      (file) => /[\\/]layouts[\\/]/.test(file) || /Layout\.astro$/.test(basename(file))
    );
    if (!layouts.length) return [];
    const pages = walk(join(src, 'pages'), ['.astro', '.mdx', '.md']);
    const counts = new Map(layouts.map((file) => [file, { pages: 0, homepage: false }]));
    for (const page of pages) {
      const text = readFileSync(page, 'utf8');
      const homepage = /[\\/]pages[\\/]index\.(astro|mdx?)$/.test(page);
      for (const match of text.matchAll(/(?:from\s+|layout:\s*)['"]([^'"]+\.astro)['"]/g)) {
        const target = this.#resolveImport(page, match[1]);
        const entry = target ? counts.get(target) : undefined;
        if (!entry) continue;
        entry.pages += 1;
        if (homepage) entry.homepage = true;
      }
    }
    return layouts
      .map((file) => ({ path: `./${this.#rel(file)}`, ...counts.get(file)! }))
      .sort((a, b) => Number(b.homepage) - Number(a.homepage) || b.pages - a.pages || a.path.localeCompare(b.path));
  }

  #resolveImport(from: string, specifier: string) {
    if (specifier.startsWith('~/')) return join(this.root, 'src', specifier.slice(2));
    if (specifier.startsWith('@/')) return join(this.root, 'src', specifier.slice(2));
    if (specifier.startsWith('.')) return resolve(dirname(from), specifier);
  }

  studios(): StudioProject[] {
    const found: StudioProject[] = [];
    const dirs = new Set(ProjectScanner.studioDirs);
    for (const parent of ['apps', 'packages']) {
      const dir = join(this.root, parent);
      if (existsSync(dir) && statSync(dir).isDirectory())
        for (const entry of readdirSync(dir)) dirs.add(`${parent}/${entry}`);
    }
    for (const dir of dirs) {
      if (dir.startsWith('../') && !this.#inWorkspace()) continue;
      const base = resolve(this.root, dir);
      const configName = ProjectScanner.studioConfigs.find((name) => existsSync(join(base, name)));
      if (!configName) continue;
      const configFile = this.#rel(join(base, configName));
      if (found.some((studio) => studio.configFile === configFile)) continue;
      found.push(this.#studio(base, configFile));
    }
    return found;
  }

  #inWorkspace() {
    const parent = resolve(this.root, '..');
    if (existsSync(join(parent, 'pnpm-workspace.yaml'))) return true;
    try {
      return Boolean(JSON.parse(readFileSync(join(parent, 'package.json'), 'utf8')).workspaces);
    } catch {
      return false;
    }
  }

  #studio(base: string, configFile: string): StudioProject {
    const source = new ModuleSource(configFile, this.#read(configFile));
    const workspaces = source
      .configObjects()
      .map((object) => ModuleSource.stringValue(ModuleSource.value(object, 'name')) ?? 'default');
    const first = source.configObjects()[0];
    const structureFile =
      [
        'structure.ts',
        'structure.tsx',
        'structure.js',
        'deskStructure.ts',
        'deskStructure.js',
        'src/structure.ts',
        'src/structure/index.ts',
      ]
        .map((name) => join(base, name))
        .find((file) => existsSync(file)) ?? null;
    let packageDir = base;
    while (!existsSync(join(packageDir, 'package.json')) && packageDir !== dirname(packageDir))
      packageDir = dirname(packageDir);
    return {
      dir: this.#rel(base),
      configFile,
      packageDir: this.#rel(packageDir),
      workspaces: workspaces.length ? workspaces : ['default'],
      structureFile: structureFile ? this.#rel(structureFile) : null,
      projectId: first ? (ModuleSource.stringValue(ModuleSource.value(first, 'projectId')) ?? null) || null : null,
      dataset: first ? (ModuleSource.stringValue(ModuleSource.value(first, 'dataset')) ?? null) || null : null,
    };
  }

  sanityEnv() {
    const text = [
      this.#read('.env.example'),
      this.#read('.env'),
      ...walk(join(this.root, 'src'), ['.ts', '.js', '.mjs', '.astro']).map((file) => readFileSync(file, 'utf8')),
    ].join('\n');
    const pick = (names: string[]) => names.filter((name) => new RegExp(`\\b${name}\\b`).test(text));
    return {
      projectId: pick(['SANITY_PROJECT_ID', 'PUBLIC_SANITY_PROJECT_ID', 'SANITY_STUDIO_PROJECT_ID']),
      dataset: pick(['SANITY_DATASET', 'PUBLIC_SANITY_DATASET', 'SANITY_STUDIO_DATASET']),
    };
  }

  /** AstroWind-derived themes expose `--aw-*` tokens the preset maps onto. */
  preset(): 'astrowind' | 'none' {
    const css = walk(join(this.root, 'src'), ['.css', '.astro']).some((file) =>
      readFileSync(file, 'utf8').includes('--aw-color-primary')
    );
    return css ? 'astrowind' : 'none';
  }
}
