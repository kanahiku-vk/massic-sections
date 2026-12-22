import { isMassicSection } from './catalog.ts';
import { records, text, type Section } from './links.ts';
import { inlineText } from './inline.ts';

export type Heading = { key: string; text: string };
export type HeadingWithId = Heading & { id: string };

export function sectionHeading(section: Section) {
  return (
    text(section.heading) ||
    (section._type === 'massic_pricing_featured' ? text(section.plan_name ?? section.name) : '')
  );
}

export const richHeadingKey = (sectionKey: string, field: string, blockKey: unknown) =>
  `${sectionKey}:${field}:${String(blockKey)}`;

const topLevelRich = new Set(['massic_text_rich', 'massic_text_editorial_wide']);

const spanText = (block: Record<string, unknown>) =>
  records(block.children)
    .map((span) => String(span.text ?? ''))
    .join('')
    .trim();

export function sectionHeadings(section: Section): Heading[] {
  const heading = inlineText(sectionHeading(section));
  if (heading) return [{ key: section._key, text: heading }];
  // Rich text under a titled section uses H3s. A heading in an untitled top-level body remains an H2.
  if (!topLevelRich.has(section._type)) return [];
  return records(section.body).flatMap((block) => {
    const title = block.style === 'h2' ? spanText(block) : '';
    return title ? [{ key: richHeadingKey(section._key, 'body', block._key), text: title }] : [];
  });
}

export function assignHeadingIds(headings: Heading[]): HeadingWithId[] {
  const used = new Set<string>();
  return headings.map((heading) => {
    const base =
      heading.text
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 72) || 'section';
    let id = base;
    for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
    used.add(id);
    return { ...heading, id };
  });
}

/**
 * H2 anchors for a mixed body in document order. Massic sections supply their own headings; other
 * blocks go through `hostHeadings` (by default a Portable Text block with style `h2`).
 */
export function collectHeadings(
  blocks: readonly unknown[],
  hostHeadings: (block: Record<string, unknown>) => Heading[] = portableH2
): HeadingWithId[] {
  return assignHeadingIds(
    blocks.flatMap((block) =>
      isMassicSection(block) ? sectionHeadings(block) : hostHeadings(block as Record<string, unknown>)
    )
  );
}

function portableH2(block: Record<string, unknown>): Heading[] {
  const title = block._type === 'block' && block.style === 'h2' ? spanText(block) : '';
  return title && typeof block._key === 'string' ? [{ key: block._key, text: title }] : [];
}

export const headingIdMap = (headings: readonly HeadingWithId[]) => new Map(headings.map(({ key, id }) => [key, id]));

/** Words a reader sees in a section, for reading-time estimates. Skips keys, assets, links and layout. */
export function sectionWordCount(value: unknown): number {
  if (typeof value === 'string') return value.trim().split(/\s+/).filter(Boolean).length;
  if (Array.isArray(value)) return value.reduce<number>((count, item) => count + sectionWordCount(item), 0);
  if (!value || typeof value !== 'object') return 0;
  return Object.entries(value).reduce(
    (count, [name, item]) =>
      /^(?:_|asset|config|href|style|marks)/.test(name) ||
      /^(?:url|final_url|page_id|mapLocation|map_ref|form_ref|embed_ref|icon)$/.test(name)
        ? count
        : count + sectionWordCount(item),
    0
  );
}
