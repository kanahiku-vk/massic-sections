import type { SanityClient } from '@sanity/client';
import type { MassicConfig } from '../core/config.ts';
import { documentContentHash, type MassicDraft } from '../core/convert.ts';
import { object, text } from '../core/links.ts';

type Existing = Record<string, unknown> & { _id: string };

/** True while a document still has exactly the content the CLI last wrote. */
function untouched(document: Existing) {
  const stamp = text(object(document.massicSource).contentHash);
  return Boolean(stamp) && stamp === documentContentHash(document);
}

function routeQuery(draft: MassicDraft, config: MassicConfig) {
  const { documents } = config;
  if (draft._type === documents.blog) {
    const slug = text(object(draft[documents.blogSlug]).current);
    return { groq: `*[_type == $type && ${documents.blogSlug}.current == $route]._id`, route: slug };
  }
  return { groq: `*[_type == $type && ${documents.pagePath} == $route]._id`, route: text(draft[documents.pagePath]) };
}

/**
 * Writes the draft unless that would discard an editor's work or take another document's URL.
 * The published document is never written; publishing stays a review step in Studio.
 */
export async function writeDraft(client: SanityClient, draft: MassicDraft, config: MassicConfig, force: boolean) {
  const publishedId = draft._id.replace(/^drafts\./, '');
  const [current, published] = await Promise.all([
    client.getDocument<Existing>(draft._id),
    client.getDocument<Existing>(publishedId),
  ]);
  const edited = current ?? published;
  if (edited && !untouched(edited) && !force) {
    throw new Error(
      `${edited._id} has been edited since its last import (or was not created by Massic). ` +
        'Review it in Studio, then re-run with --force to replace it.'
    );
  }
  const { groq, route } = routeQuery(draft, config);
  const owners = await client.fetch<string[]>(groq, { type: draft._type, route });
  const conflict = owners.find((id) => id.replace(/^drafts\./, '') !== publishedId);
  if (conflict) throw new Error(`${route} is already used by ${conflict}`);
  await client.createOrReplace(draft);
  return { replaced: Boolean(current), published: Boolean(published) };
}
