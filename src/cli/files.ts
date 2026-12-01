import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const packageName = '@massic/sections';
const here = dirname(fileURLToPath(import.meta.url));

/** The package (or ejected copy) root that holds `package.json` or `src/`. */
export const packageRoot = [resolve(here, '../..'), resolve(here, '..')].find((dir) =>
  existsSync(join(dir, 'package.json'))
) as string;

/** Library source directory: `src/` in the package, or the ejected folder itself. */
export const librarySource = [resolve(here, '../../src'), resolve(here, '..')].find((dir) =>
  existsSync(join(dir, 'astro'))
) as string;

export function packageVersion() {
  try {
    return String(JSON.parse(readFileSync(join(packageRoot, 'package.json'), 'utf8')).version ?? 'unknown');
  } catch {
    return 'unknown';
  }
}

export const read = (file: string) => (existsSync(file) ? readFileSync(file, 'utf8') : '');

export function findFirst(root: string, names: string[]) {
  return names.map((name) => join(root, name)).find((file) => existsSync(file));
}

const skipped = new Set(['node_modules', 'dist', '.astro', '.vercel', '.git', '.sanity', 'massic-sections']);

/** Files under `dir` with one of the extensions, skipping build output and dependencies. */
export function walk(dir: string, extensions: string[], skip = skipped): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return skip.has(entry.name) ? [] : walk(path, extensions, skip);
    return extensions.some((extension) => entry.name.endsWith(extension)) ? [path] : [];
  });
}

/** Relative module specifier from one file to another, always starting with `./` or `../`. */
export function specifier(fromFile: string, toFile: string) {
  const path = relative(dirname(fromFile), toFile).replaceAll('\\', '/');
  return path.startsWith('.') ? path : `./${path}`;
}

export type Change = { file: string; summary: string; apply: () => void };

export function writeChange(file: string, contents: string, summary: string): Change {
  return { file, summary, apply: () => writeFileSync(file, contents) };
}

/** Prints planned changes; applies them only with `--write`. */
export function runChanges(root: string, changes: Change[], write: boolean, log: (line: string) => void) {
  if (!changes.length) return log('Nothing to change.');
  for (const change of changes) {
    log(`${write ? '✓' : '•'} ${relative(root, change.file) || change.file}: ${change.summary}`);
    if (write) change.apply();
  }
  if (!write) log('\nDry run. Re-run with --write to apply these changes.');
}
