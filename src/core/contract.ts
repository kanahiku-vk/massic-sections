import { registryVersion } from './catalog.ts';
import { blogSlug, object, text, webUrl } from './links.ts';

/** The published subset of a Massic page artifact. */
export type MassicFieldValue =
  string | number | boolean | null | MassicFieldValue[] | { [key: string]: MassicFieldValue };

export type MassicAssemblySection = {
  instance_id: string;
  registry_id: string;
  entry_version?: string;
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
  pageType?: string;
  siteUrl: string;
  finalUrl?: string;
  h1?: string;
  seoTitle?: string;
  seoDescription?: string;
  sections: unknown[];
};

export type PublishingTarget = 'blog' | 'page';

/**
 * Whether a Massic page publishes as a blog post or a page. An optimized page keeps the kind of its existing URL:
 * `/blog/<slug>/` is a blog post and every other URL is a page, whatever its page type. A new page is a blog post when
 * its page type is `editorial` and a page otherwise, including when it has no page type.
 */
export function publishingTarget(pageType: unknown, existingPath?: string | null): PublishingTarget {
  if (existingPath) {
    const slug = /^\/blog\/([^/]+)\/?$/.exec(existingPath)?.[1];
    return slug && blogSlug(slug) ? 'blog' : 'page';
  }
  return text(pageType).toLowerCase() === 'editorial' ? 'blog' : 'page';
}

/** Validates the envelope of a completed Web V2 artifact. Section contents are checked by the converter. */
export function readArtifact(source: unknown): ArtifactSummary {
  const artifact = object(source);
  const assembly = object(artifact.assembly);
  if (artifact.request_status !== 'success' || artifact.schema_version !== 2) {
    throw new Error('Expected a completed Massic Web V2 artifact (schema_version 2, request_status success)');
  }
  if (assembly.schema_version !== 2 || assembly.registry_version !== registryVersion) {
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
    pageType: text(page.page_type) || undefined,
    siteUrl,
    finalUrl: text(page.final_url) || undefined,
    h1: text(object(assembly.page).h1) || text(page.h1) || undefined,
    seoTitle: text(meta.title_tag) || undefined,
    seoDescription: text(meta.meta_description) || undefined,
    sections: assembly.sections,
  };
}
