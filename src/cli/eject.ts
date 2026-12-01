import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import {
  librarySource,
  packageName,
  packageRoot,
  packageVersion,
  read,
  runChanges,
  specifier,
  walk,
  writeChange,
  type Change,
} from './files.ts';

const log = (line: string) => console.log(line);

/** Package entry → file inside the ejected folder. */
const entries: [pattern: RegExp, target: (match: RegExpMatchArray) => string][] = [
  [/^@massic\/sections\/integration$/, () => 'integration/index.ts'],
  [/^@massic\/sections\/sanity$/, () => 'sanity/index.ts'],
  [/^@massic\/sections(\/core)?$/, () => 'core/index.ts'],
  [/^@massic\/sections\/convert$/, () => 'core/convert.ts'],
  [/^@massic\/sections\/astro$/, () => 'astro/index.ts'],
  [/^@massic\/sections\/astro\/(.+)$/, (match) => `astro/${match[1]}`],
  [/^@massic\/sections\/styles\.css$/, () => 'styles/massic.css'],
  [/^@massic\/sections\/guide\.css$/, () => 'styles/guide.css'],
  [/^@massic\/sections\/presets\/(.+)$/, (match) => `presets/${match[1]}`],
];

function rewrite(file: string, folder: string) {
  const source = read(file);
  const next = source.replace(/(['"])(@massic\/sections[^'"]*)\1/g, (whole, quote: string, request: string) => {
    for (const [pattern, target] of entries) {
      const match = request.match(pattern);
      if (match) return `${quote}${specifier(file, join(folder, target(match)))}${quote}`;
    }
    return whole;
  });
  return next === source ? undefined : writeChange(file, next, 'point imports at the ejected copy');
}

function manifestChange(file: string, dependencies: Record<string, string>): Change | undefined {
  if (!existsSync(file)) return;
  const manifest = JSON.parse(readFileSync(file, 'utf8'));
  if (!manifest.dependencies?.[packageName] && !manifest.devDependencies?.[packageName]) return;
  delete manifest.dependencies?.[packageName];
  delete manifest.devDependencies?.[packageName];
  manifest.dependencies = { ...dependencies, ...manifest.dependencies };
  return writeChange(
    file,
    `${JSON.stringify(manifest, null, 2)}\n`,
    `replace ${packageName} with its own dependencies`
  );
}

export function runEject(args: string[]) {
  const { values } = parseArgs({ args, options: { write: { type: 'boolean' }, root: { type: 'string' } } });
  const root = resolve(values.root ?? '.');
  const folder = join(root, 'src/massic-sections');
  if (existsSync(folder)) throw new Error('src/massic-sections already exists. Remove or rename it first.');
  const own = JSON.parse(readFileSync(join(packageRoot, 'package.json'), 'utf8'));
  const siteFiles = [
    ...walk(join(root, 'src'), ['.ts', '.mts', '.js', '.mjs', '.astro', '.css']),
    ...walk(join(root, 'studio'), ['.ts', '.tsx', '.js']),
    ...['astro.config.ts', 'astro.config.mts', 'astro.config.mjs', 'astro.config.js'].map((name) => join(root, name)),
  ].filter(existsSync);
  const changes: Change[] = [
    {
      file: folder,
      summary: `copy ${packageName} ${packageVersion()} source`,
      apply: () => {
        cpSync(librarySource, folder, { recursive: true });
        writeFileSync(
          join(folder, '.ejected'),
          `${JSON.stringify({ from: packageName, version: packageVersion(), at: new Date().toISOString() }, null, 2)}\n`
        );
      },
    },
    ...siteFiles.map((file) => rewrite(file, folder)).filter((change): change is Change => Boolean(change)),
    ...[join(root, 'package.json'), join(root, 'studio/package.json')]
      .map((file) => manifestChange(file, own.dependencies ?? {}))
      .filter((change): change is Change => Boolean(change)),
  ];
  runChanges(root, changes, Boolean(values.write), log);
  if (values.write)
    log('\nEjected. Run `npm install`, then `astro check` and `astro build`. Package updates no longer apply.');
}
