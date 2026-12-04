import { registryVersion } from './catalog.ts';
import { object, text, webUrl } from './links.ts';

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
 * Whether a Massic page publishes as a blog post or a page. An `editorial` page type is a blog post and every other
 * type is a page. Optimize results may have no page type; they keep the kind of the document already at the URL.
 */
export function publishingTarget(pageType: unknown, existing?: PublishingTarget | null): PublishingTarget {
  const type = text(pageType).toLowerCase();
  if (type) return type === 'editorial' ? 'blog' : 'page';
  return existing === 'blog' ? 'blog' : 'page';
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
