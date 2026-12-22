import { registryVersion } from './catalog.ts';
import { blogSlug, object, text, webUrl } from './links.ts';

/** The published subset of a Massic page artifact. */
export type MassicFieldValue =
  string | number | boolean | null | MassicFieldValue[] | { [key: string]: MassicFieldValue };

export type MassicAssemblySection = {
  instance_id: string;
  registry_id: string;
  entry_version?: string | number;
  config?: Record<string, string | number | boolean> | null;
  fields: Record<string, MassicFieldValue>;
};

export type MassicArtifact = {
  schema_version: number;
  page_id: string;
  request_status: 'processing' | 'success' | 'error';
  inputs?: {
    business?: { site_url?: string };
    page?: { page_type?: string | null; final_url?: string; h1?: string };
  };
  assembly?: {
    schema_version?: number;
    registry_version?: string;
    page?: { h1?: string | null };
    meta?: { title_tag?: string; meta_description?: string };
    sections: MassicAssemblySection[];
  } | null;
};

export type ArtifactSummary = {
  pageId: string;
  registryVersion?: string;
  pageType?: string;
  siteUrl: string;
  finalUrl?: string;
  h1?: string;
  seoTitle?: string;
  seoDescription?: string;
  sections: unknown[];
};

export type PublishingTarget = 'blog' | 'page';

/** Whether a URL publishes a blog post or a page: `/blog/<slug>/` is a blog post and every other URL is a page. */
export function publishingTarget(path: string): PublishingTarget {
  const slug = /^\/blog\/([^/]+)\/?$/.exec(path)?.[1];
  return slug && blogSlug(slug) ? 'blog' : 'page';
}

/**
 * The URL Massic proposes for a new page. An `editorial` page is a blog post, so a URL outside the blog becomes
 * `/blog/<last segment>/`. Every other page keeps its URL.
 */
export function proposedPublishingPath(pageType: unknown, path: string): string {
  if (text(pageType).toLowerCase() !== 'editorial' || publishingTarget(path) === 'blog') return path;
  const slug = (path.split('/').filter(Boolean).pop() ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return slug ? `/blog/${slug}/` : path;
}

/** Validates the envelope of a completed Web V2 artifact. Section contents are checked by the converter. */
export function readArtifact(source: unknown): ArtifactSummary {
  const artifact = object(source);
  const assembly = object(artifact.assembly);
  if (artifact.request_status !== 'success' || artifact.schema_version !== 2) {
    throw new Error('Expected a completed Massic Web V2 artifact (schema_version 2, request_status success)');
  }
  if (
    assembly.schema_version !== 2 ||
    (assembly.registry_version !== undefined && assembly.registry_version !== registryVersion)
  ) {
    throw new Error(`Expected an assembly for registry version ${registryVersion}`);
  }
  const inputs = object(artifact.inputs);
  const page = object(inputs.page);
  const siteUrl = webUrl(object(inputs.business).site_url);
  const pageId = text(artifact.page_id);
  if (!siteUrl) throw new Error('Missing or invalid inputs.business.site_url');
  if (!pageId) throw new Error('Missing page_id');
  if (!Array.isArray(assembly.sections) || !assembly.sections.length) throw new Error('Missing assembly sections');
  const meta = object(assembly.meta);
  return {
    pageId,
    ...(assembly.registry_version === registryVersion && { registryVersion }),
    pageType: text(page.page_type) || undefined,
    siteUrl,
    finalUrl: text(page.final_url) || undefined,
    h1: text(object(assembly.page).h1) || text(page.h1) || undefined,
    seoTitle: text(meta.title_tag) || undefined,
    seoDescription: text(meta.meta_description) || undefined,
    sections: assembly.sections,
  };
}
