import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { IntegrationResolvedRoute } from 'astro';

export const routesFile = '.astro/massic-routes.json';

/** The site's own root catch-all (e.g. `src/pages/[...path].astro`), which would shadow the injected page route. */
export function rootCatchAll(pagesDir: string): string | undefined {
  if (!existsSync(pagesDir)) return;
  return readdirSync(pagesDir).find((name) => /^\[\.\.\.[^\]]+\]\.(astro|ts|js|md|mdx)$/.test(name));
}

/**
 * Records every route the site itself serves, so `massic check/publish` can reject artifact paths the site would
 * answer instead of the Massic page route. `patterns` covers dynamic routes such as `/blog/[slug]`.
 */
export function recordRoutes(root: string, routes: IntegrationResolvedRoute[]) {
  const own = routes.filter((route) => route.origin === 'project' && route.type !== 'fallback');
  const slash = (path: string) => (path.endsWith('/') ? path : `${path}/`);
  const paths = own.filter((route) => route.params.length === 0).map((route) => slash(route.pattern));
  const patterns = own.filter((route) => route.params.length > 0).map((route) => route.patternRegex.source);
  const file = resolve(root, routesFile);
  mkdirSync(dirname(file), { recursive: true });
  const data = { paths: [...new Set(paths)].sort(), patterns: [...new Set(patterns)].sort() };
  writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
}

/** True when the recorded site routes already answer `path` (a full path with a trailing slash). */
export function servedBySite(data: { paths?: string[]; patterns?: string[] }, path: string): boolean {
  if (data.paths?.includes(path)) return true;
  const bare = path.length > 1 ? path.slice(0, -1) : path;
  return (data.patterns ?? []).some((source) => {
    const pattern = new RegExp(source);
    return pattern.test(path) || pattern.test(bare);
  });
}
