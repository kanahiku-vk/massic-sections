// Server-side reads of published Massic content, using the Sanity settings in the site's massic config.
import { createClient, type SanityClient } from '@sanity/client';
import config from 'virtual:massic/config';
import { pagePath } from '../core/links.ts';

export type MassicPageData = {
  title: string;
  path: string;
  seoTitle?: string;
  seoDescription?: string;
  massicHero?: unknown[];
  sections?: unknown[];
};

let client: SanityClient | undefined;
function sanity(): SanityClient | undefined {
  const { projectId, dataset, token } = config.sanity;
  if (!projectId || !dataset) return;
  client ??= createClient({
    projectId,
    dataset,
    apiVersion: '2025-02-19',
    useCdn: false,
    perspective: 'published',
    ...(token ? { token } : {}),
  });
  return client;
}

/** The published Massic page at this URL path, or `null`. */
export async function getMassicPage(pathname: string): Promise<MassicPageData | null> {
  const path = pagePath(pathname);
  const reader = sanity();
  if (!path || !reader) return null;
  const { page, pagePath: pathField, pageSections, hero } = config.documents;
  return reader.fetch<MassicPageData | null>(
    `*[_type == $type && ${pathField} == $path][0]{
      title, "path": ${pathField}, seoTitle, seoDescription,
      "massicHero": ${hero}[]{...}, "sections": ${pageSections}[]{...}
    }`,
    { type: page, path }
  );
}

/** Every published Massic page, for `getStaticPaths` and the sitemap. `path` has no trailing slash. */
export async function getMassicPagePaths(): Promise<{ path: string; lastmod: string }[]> {
  const reader = sanity();
  if (!reader) return [];
  const { page, pagePath: pathField } = config.documents;
  const pages = await reader.fetch<{ path?: string; _updatedAt: string }[]>(
    `*[_type == $type && defined(${pathField})]{ "path": ${pathField}, _updatedAt }`,
    { type: page }
  );
  return pages.flatMap(({ path, _updatedAt }) => {
    const valid = path && pagePath(path);
    return valid ? [{ path: valid.slice(0, -1), lastmod: _updatedAt.slice(0, 10) }] : [];
  });
}
