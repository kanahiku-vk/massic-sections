import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { createTwoFilesPatch } from 'diff';
import { ModuleSource } from './source/module.ts';

export type FileChange = {
  path: string;
  before: string | null;
  after: string | null;
  reasons: string[];
};

export type PackageInstall = {
  /** Package directory, relative to the project root. */
  directory: string;
  name: string;
  spec: string;
  reason: string;
};

/**
 * Every edit `massic init` plans, held in memory until all of them parse. `apply()` writes through temporary files
 * and restores every original if any write fails, so a run either lands whole or leaves the site as it was.
 */
export class ChangeSet {
  readonly root: string;
  readonly #files = new Map<string, FileChange>();
  readonly installs: PackageInstall[] = [];

  constructor(root: string) {
    this.root = root;
  }

  #absolute(path: string) {
    return join(this.root, path);
  }

  /** Current planned contents of `path` (planned edits first, then disk). */
  read(path: string): string | null {
    const planned = this.#files.get(path);
    if (planned) return planned.after;
    const file = this.#absolute(path);
    return existsSync(file) ? readFileSync(file, 'utf8') : null;
  }

  exists(path: string) {
    return this.read(path) !== null;
  }

  write(path: string, after: string, reason: string) {
    const existing = this.#files.get(path);
    const before = existing ? existing.before : this.#disk(path);
    if (before === after && !existing) return;
    this.#files.set(path, { path, before, after, reasons: [...(existing?.reasons ?? []), reason] });
    if (before === after) this.#files.delete(path);
  }

  delete(path: string, reason: string) {
    const existing = this.#files.get(path);
    const before = existing ? existing.before : this.#disk(path);
    if (before === null) {
      this.#files.delete(path);
      return;
    }
    this.#files.set(path, { path, before, after: null, reasons: [...(existing?.reasons ?? []), reason] });
  }

  install(install: PackageInstall) {
    if (!this.installs.some((item) => item.directory === install.directory && item.name === install.name))
      this.installs.push(install);
  }

  #disk(path: string) {
    const file = this.#absolute(path);
    return existsSync(file) ? readFileSync(file, 'utf8') : null;
  }

  get files(): FileChange[] {
    return [...this.#files.values()].sort((a, b) => a.path.localeCompare(b.path));
  }

  get empty() {
    return this.#files.size === 0 && this.installs.length === 0;
  }

  /** Throws with the file name when a planned file would not parse. */
  validate() {
    for (const change of this.files) {
      if (change.after === null) continue;
      try {
        if (/\.(?:[cm]?[jt]sx?)$/.test(change.path)) ModuleSource.validate(change.path, change.after);
        else if (change.path.endsWith('.json')) JSON.parse(change.after);
      } catch (error) {
        throw new Error(`Planned edit to ${change.path} does not parse: ${(error as Error).message}`);
      }
    }
  }

  patch(change: FileChange) {
    return createTwoFilesPatch(
      change.before === null ? '/dev/null' : `a/${change.path}`,
      change.after === null ? '/dev/null' : `b/${change.path}`,
      change.before ?? '',
      change.after ?? '',
      '',
      '',
      { context: 2 }
    );
  }

  /** Writes every change or none. Returns the paths written. */
  apply(): string[] {
    this.validate();
    const staged: { file: string; temp: string }[] = [];
    const done: FileChange[] = [];
    try {
      for (const change of this.files) {
        if (change.after === null) continue;
        const file = this.#absolute(change.path);
        mkdirSync(dirname(file), { recursive: true });
        const temp = `${file}.massic-${process.pid}.tmp`;
        writeFileSync(temp, change.after);
        staged.push({ file, temp });
      }
      for (const change of this.files) {
        const file = this.#absolute(change.path);
        if (change.after === null) rmSync(file, { force: true });
        else {
          const item = staged.find((entry) => entry.file === file)!;
          renameSync(item.temp, file);
        }
        done.push(change);
      }
      return done.map((change) => change.path);
    } catch (error) {
      for (const change of done) {
        const file = this.#absolute(change.path);
        if (change.before === null) rmSync(file, { force: true });
        else {
          mkdirSync(dirname(file), { recursive: true });
          writeFileSync(file, change.before);
        }
      }
      throw error;
    } finally {
      for (const item of staged) rmSync(item.temp, { force: true });
    }
  }

  relative(path: string) {
    return relative(this.root, path) || '.';
  }
}
