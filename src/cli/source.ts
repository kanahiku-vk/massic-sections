import { readFile } from 'node:fs/promises';

/**
 * Where a Massic artifact comes from. Files are supported today; other loaders plug in here without
 * converter changes.
 */
export type ArtifactSource = { describe: string; load(): Promise<unknown> };

export function fileSource(path: string): ArtifactSource {
  return {
    describe: path,
    async load() {
      try {
        return JSON.parse(await readFile(path, 'utf8'));
      } catch (error) {
        throw new Error(`Cannot read ${path}: ${(error as Error).message}`, { cause: error });
      }
    },
  };
}

export function resolveSource(input: string): ArtifactSource {
  if (/^massic:/i.test(input))
    throw new Error('Loading artifacts from the Massic API is not available yet. Pass a file.');
  return fileSource(input);
}
