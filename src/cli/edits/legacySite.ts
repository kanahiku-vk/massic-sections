import { posix } from 'node:path';
import type { ChangeSet } from '../changeset.ts';
import { walk } from '../files.ts';
import type { Finding } from '../models.ts';

/**
 * Hand-written publishing handlers from the publishing pilot. The package now ships the capability endpoint and
 * serves every claimed path from middleware, so these files would shadow it with an old protocol.
 */
export class LegacySiteHandlers {
  readonly #changes: ChangeSet;
  readonly findings: Finding[] = [];
  /** Site profile the old capability endpoint reported, kept so the backend maps fields the same way. */
  profile: string | null = null;

  static readonly endpoints = ['src/pages/api/massic-publishing.ts', 'src/pages/api/massic-publishing.js'];
  static readonly routes = ['src/pages/[...massicPath].astro'];

  constructor(changes: ChangeSet) {
    this.#changes = changes;
  }

  #sources() {
    return walk(`${this.#changes.root}/src`, ['.ts', '.js', '.mjs', '.astro', '.tsx', '.jsx', '.mdx']).map((file) =>
      file.slice(this.#changes.root.length + 1).replaceAll('\\', '/')
    );
  }

  /** Files the given file imports with a relative or `~/` specifier. */
  #imports(file: string): string[] {
    const text = this.#changes.read(file) ?? '';
    const sources = this.#sources();
    const found: string[] = [];
    for (const match of text.matchAll(/(?:from\s+|import\s*\(\s*)['"]([^'"]+)['"]/g)) {
      const specifier = match[1];
      const base = specifier.startsWith('~/')
        ? posix.join('src', specifier.slice(2))
        : specifier.startsWith('.')
          ? posix.join(posix.dirname(file), specifier)
          : null;
      if (!base) continue;
      const stem = base.replace(/\.(?:[jt]sx?|mjs|astro)$/, '');
      const target = sources.find((path) => path === base || path.replace(/\.(?:[jt]sx?|mjs|astro)$/, '') === stem);
      if (target) found.push(target);
    }
    return found;
  }

  #importedBy(target: string, except: Set<string>) {
    return this.#sources().filter((file) => !except.has(file) && this.#imports(file).includes(target));
  }

  apply() {
    const removed = new Set<string>();
    for (const file of [...LegacySiteHandlers.endpoints, ...LegacySiteHandlers.routes]) {
      const text = this.#changes.read(file);
      if (text === null) continue;
      this.#readProfile(text, file);
      removed.add(file);
    }
    if (!removed.size) return;
    // Helpers only the removed handlers used go with them; anything else still importing them keeps them.
    const queue = [...removed];
    while (queue.length) {
      const file = queue.shift()!;
      for (const dependency of this.#imports(file)) {
        if (removed.has(dependency) || !/massic/i.test(dependency)) continue;
        this.#readProfile(this.#changes.read(dependency) ?? '', dependency);
        if (this.#importedBy(dependency, removed).length) continue;
        removed.add(dependency);
        queue.push(dependency);
      }
    }
    for (const file of removed)
      this.#changes.delete(file, 'replaced by the package capability endpoint and publishing middleware');
    this.findings.push({
      level: 'info',
      message: `Removed the hand-written publishing handlers (${[...removed].join(', ')}); the package serves them now.`,
    });
  }

  #readProfile(text: string, file: string) {
    const profile = /\bprofile:\s*['"]([a-z0-9-]+)['"]/.exec(text)?.[1];
    if (!profile || profile === 'standard') return;
    if (this.profile && this.profile !== profile)
      this.findings.push({
        level: 'warn',
        file,
        message: `Found two site profiles (${this.profile}, ${profile}); kept ${this.profile}.`,
      });
    else this.profile = profile;
  }
}
