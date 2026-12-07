// Server-side reads of published Massic content, using the Sanity settings in the site's massic config.
import { createClient, type SanityClient } from '@sanity/client';
import config from 'virtual:massic/config';
import publishing from 'virtual:massic/publishing';
import { pagePath } from '../core/links.ts';
import { publishingDocumentPrefix } from '../core/publishing.ts';

export type MassicPageData = {
  title: string;
  path: string;
  seoTitle?: string;
  seoDescription?: string;
  massicHero?: unknown[];
  sections?: unknown[];
  _rev?: string;
  /** A blog post: rendered as an article beside the site's blog sidebar when the site has one. */
  blog?: boolean;
  /** Blog post fields, when the document has them (see `blogMeta`). */
  publishDate?: string;
  author?: string;
  excerpt?: string;
};

let client: SanityClient | undefined;
export function getSanityReader(): SanityClient | undefined {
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
  const reader = getSanityReader();
  if (!path || !reader) return null;
  const { page, pagePath: pathField, pageSections, hero } = config.documents;
  return reader.fetch<MassicPageData | null>(
    `*[_type == $type && ${pathField} == $path${publishing ? ' && !string::startsWith(_id, $managedPrefix)' : ''}][0]{
      _rev, title, "path": ${pathField}, seoTitle, seoDescription,
      "massicHero": ${hero}[]{...}, "sections": ${pageSections}[]{...}
    }`,
    { type: page, path, ...(publishing && { managedPrefix: publishingDocumentPrefix }) }
  );
}

/** Every published Massic page, for `getStaticPaths` and the sitemap. `path` has no trailing slash. */
export async function getMassicPagePaths(): Promise<{ path: string; lastmod: string }[]> {
  const reader = getSanityReader();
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
