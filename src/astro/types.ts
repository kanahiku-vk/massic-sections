import type { MassicConfig } from '../core/config.ts';
import { object, type Data, type Section } from '../core/links.ts';

export { object, records, safeHref, text, webUrl, type Data, type Section } from '../core/links.ts';
export { richHeadingKey, sectionHeading } from '../core/headings.ts';
export { inlineText } from '../core/inline.ts';
export type { SectionAlign, SectionBand, SectionWidth, SiteClasses } from '../core/config.ts';

export type AssetResolver = (reference: string, media: Data) => string | undefined;
export type RenderOptions = Omit<MassicConfig['render'], 'surfaces' | 'align' | 'band'> & {
  surfaces?: MassicConfig['render']['surfaces'];
  align?: MassicConfig['render']['align'];
  band?: MassicConfig['render']['band'];
  resolveAsset?: AssetResolver;
};

export type SectionProps = {
  section: Section;
  options?: RenderOptions;
  headingId?: string;
  headingLevel?: 1 | 2;
  headingIds?: ReadonlyMap<string, string>;
};

export function layoutColumns(section: Section, fallback = 3) {
  const columns = object(section.config).columns ?? fallback;
  if (columns === 4) return 'ms-cols-4';
  if (columns === 2) return 'ms-cols-2';
  return 'ms-cols-3';
}
