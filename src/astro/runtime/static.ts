// Reads the original prerendered files that the Vercel build step copies into the server function. Those URLs are
// routed to the function so a published replacement can win; without one, the original build output is served as is.
import { PublishingEligibility } from '../../core/eligibility.ts';

export type MassicStaticManifest = {
  version: 1;
  /** Normalized page path → file relative to the manifest directory. */
  pages: Record<string, string>;
  /** Exact request path → non-HTML file, such as a prerendered sitemap. */
  files: Record<string, { file: string; type: string }>;
  notFound: string | null;
};

export class MassicStaticArtifacts {
  static readonly directory = 'massic-static';
  static readonly manifestFile = 'manifest.json';

  #manifest: Promise<{ dir: string; manifest: MassicStaticManifest } | null> | undefined;

  /** Whether the build prerendered an original page at this normalized path. */
  async has(path: string): Promise<boolean> {
    return Boolean((await this.#load())?.manifest.pages[path]);
  }

  /** The original prerendered page for this URL, or `null` when the URL is not prerendered. */
  async page(pathname: string): Promise<Response | null> {
    const path = PublishingEligibility.normalize(pathname);
    const loaded = path ? await this.#load() : null;
    const file = path && loaded?.manifest.pages[path];
    if (!loaded || !file) return null;
    return this.#respond(loaded.dir, file, 'text/html; charset=utf-8', 200);
  }

  async file(pathname: string): Promise<Response | null> {
    const loaded = await this.#load();
    const entry = loaded?.manifest.files[pathname];
    return loaded && entry ? this.#respond(loaded.dir, entry.file, entry.type, 200) : null;
  }

  async notFound(): Promise<Response | null> {
    const loaded = await this.#load();
    const file = loaded?.manifest.notFound;
    return loaded && file ? this.#respond(loaded.dir, file, 'text/html; charset=utf-8', 404) : null;
  }

  async #respond(dir: string, file: string, type: string, status: number) {
    try {
      const { readFile } = await import('node:fs/promises');
      const { resolve, sep } = await import('node:path');
      const target = resolve(dir, file);
      if (!target.startsWith(dir + sep)) return null;
      return new Response(await readFile(target), {
        status,
        headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=0, must-revalidate' },
      });
    } catch {
      return null;
    }
  }

  #load() {
    this.#manifest ??= (async () => {
      const env = (globalThis as { process?: { cwd(): string; env: Record<string, string | undefined> } }).process;
      if (!env) return null;
      try {
        const { readFile } = await import('node:fs/promises');
        const { resolve } = await import('node:path');
        const roots = [env.env.LAMBDA_TASK_ROOT, env.cwd()].filter((root): root is string => Boolean(root));
        for (const root of roots) {
          const dir = resolve(root, MassicStaticArtifacts.directory);
          const raw = await readFile(resolve(dir, MassicStaticArtifacts.manifestFile), 'utf8').catch(() => null);
          if (!raw) continue;
          const manifest = JSON.parse(raw) as MassicStaticManifest;
          if (manifest.version === 1) return { dir, manifest };
        }
      } catch {
        // Not a Vercel function, or no prerendered pages: every request goes to the site routes.
      }
      return null;
    })();
    return this.#manifest;
  }
}

/** One loader per server process: the manifest is read once and shared by the middleware and the capability endpoint. */
export const massicStaticArtifacts = new MassicStaticArtifacts();
