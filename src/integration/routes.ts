import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { IntegrationResolvedRoute } from 'astro';

export const routesFile = '.astro/massic-routes.json';

const pageFile = /\.(astro|ts|js|md|mdx)$/;
const restParam = /^\[\.\.\.[^\]]+\]/;

/**
 * The site's own root catch-all (`src/pages/[...path].astro` or `src/pages/[...path]/index.astro`), which would
 * shadow the injected page route. Returned relative to the pages directory.
 */
export function rootCatchAll(pagesDir: string): string | undefined {
  if (!existsSync(pagesDir)) return;
  for (const entry of readdirSync(pagesDir, { withFileTypes: true })) {
    if (!restParam.test(entry.name)) continue;
    if (entry.isFile() && pageFile.test(entry.name.slice(entry.name.indexOf(']') + 1))) return entry.name;
    if (entry.isDirectory()) {
      const index = readdirSync(join(pagesDir, entry.name)).find((name) => /^index\.(astro|ts|js|md|mdx)$/.test(name));
      if (index) return `${entry.name}/${index}`;
    }
  }
}

/**
 * URL paths served by HTML files in `public/` (`a/index.html` serves `/a/`, `a.html` serves `/a`). Hosts serve
 * these before any route. The walk stops after `limit` entries so a large asset folder does not slow the build.
 */
export function publicHtmlPaths(publicDir: string, limit = 5000): string[] {
  const paths: string[] = [];
  const pending = [''];
  let seen = 0;
  while (pending.length && seen < limit) {
    const relative = pending.pop()!;
    const dir = join(publicDir, relative);
    if (!existsSync(dir)) continue;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (++seen > limit) break;
      const path = `${relative}/${entry.name}`;
      if (entry.isDirectory() && !entry.name.startsWith('.') && entry.name !== 'node_modules') pending.push(path);
      else if (entry.isFile() && entry.name === 'index.html') paths.push(`${relative}/`);
      else if (entry.isFile() && entry.name.endsWith('.html')) paths.push(path.slice(0, -'.html'.length));
    }
  }
  return paths;
}

/** Whether a root catch-all's source renders Massic pages (through `getMassicPage` or its own `<MassicPage>` loader). */
export function rendersMassicPages(source: string): boolean {
  return /getMassicPage|<MassicPage\b/.test(source);
}

/**
 * Records every route the site itself serves, so `massic check/publish` can reject artifact paths the site would
 * answer instead of the Massic page route. `patterns` covers dynamic routes such as `/blog/[slug]`. A root
 * catch-all is skipped: it matches every path, and it renders Massic pages itself.
 */
export function recordRoutes(root: string, routes: IntegrationResolvedRoute[], nativePages: string[] = []) {
  const own = routes.filter(
    (route) => route.origin === 'project' && route.type !== 'fallback' && !route.pattern.startsWith('/[...')
  );
  const slash = (path: string) => (path.endsWith('/') ? path : `${path}/`);
  const paths = [
    ...nativePages,
    ...own.filter((route) => route.params.length === 0).map((route) => slash(route.pattern)),
  ];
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
