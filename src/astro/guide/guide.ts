// Data for the Massic guide page: every registry section grouped by the layout that draws it,
// converted from the bundled fixtures exactly as `publish` would convert them. Server-only (uses the converter).
import allSections from '../../fixtures/all-sections.json' with { type: 'json' };
import serviceArea from '../../fixtures/service-area-riverside.json' with { type: 'json' };
import { catalog, layoutModes, type LayoutName, type SectionId } from '../../core/catalog.ts';
import { prepareMassicDraft } from '../../core/convert.ts';
import type { Data, Section } from '../types.ts';

type Source = { registry_id: string; config?: unknown; fields?: Data };

export const layoutSummary: Record<LayoutName, string> = {
  hero: 'The top of the page: main heading, intro and buttons.',
  prose: 'Text-only sections: paragraphs, a highlighted statement, two text columns.',
  split: 'Text on one side; an image, video or list on the other.',
  cards: 'A grid or row of cards: services, people, locations, links.',
  list: 'Lists: checkmarks, numbered steps, timelines, areas served.',
  table: 'Tables: comparisons, pricing tables, specifications.',
  paired: 'Two things side by side: included vs not, pros vs cons, before vs after.',
  metrics: 'Numbers: key stats, a highlighted result, a simple chart.',
  testimonials: 'Customer quotes: one featured quote, quote cards, a case study.',
  pricing: 'Prices: price cards, a price list, a featured plan, options.',
  disclosure: 'Click-to-open content: FAQs, expandable text, tabs.',
  gallery: 'Images and video: grids, carousels, a single video.',
  contact: 'Getting in touch: address and map, call-to-action band, booking, form.',
};

export type GuideEntry = {
  id: SectionId;
  title: string;
  layout: LayoutName;
  mode: string;
  anchor: string;
  fields: string[];
  config: string[];
  input: string;
  lookup: string;
  section: Section;
};

export const anchorFor = (id: string) => 'section-' + id.replace(/[._]/g, '-');
export const fileFor = (layout: LayoutName) => layout[0].toUpperCase() + layout.slice(1) + '.astro';
const pretty = (value: unknown) => JSON.stringify(value, null, 2);

function convert(source: unknown, page: string) {
  const { draft } = prepareMassicDraft(source, { target: { page } });
  return [...((draft.massicHero as Section[]) ?? []), ...((draft.sections as Section[]) ?? [])];
}

function entry(source: Source, section: Section): GuideEntry {
  const id = source.registry_id as SectionId;
  const { title, render, fields, config } = catalog[id];
  const [layout, mode] = render;
  return {
    id,
    title,
    layout,
    mode,
    anchor: anchorFor(id),
    fields: Object.keys(fields),
    config: Object.keys(config),
    input: pretty({ registry_id: id, config: source.config ?? null, fields: source.fields }),
    lookup: `'${id}': section('${title}', ['${layout}', '${mode}'], { ${Object.keys(fields).join(', ')} })`,
    section,
  };
}

/** All 71 sections, in catalog order within each of the 13 layouts. */
export function buildGuide() {
  const sources = allSections.assembly.sections as Source[];
  const rendered = convert(allSections, '/massic-guide/');
  const entries = sources.map((source, index) => entry(source, rendered[index]));
  const groups = (Object.keys(layoutModes) as LayoutName[]).map((layout) => ({
    layout,
    file: fileFor(layout),
    summary: layoutSummary[layout],
    modes: [...layoutModes[layout]],
    entries: entries.filter((item) => item.layout === layout),
  }));
  return { entries, groups };
}

/** One sample section (service-area cards) for the step-by-step walkthrough, with items trimmed for display. */
export function buildExample() {
  const sources = serviceArea.assembly.sections as Source[];
  const index = sources.findIndex((source) => source.registry_id === 'grid.cards');
  const source = sources[index];
  const item = entry(source, convert(serviceArea, '/massic-guide-example/')[index]);
  const items = (source.fields?.items as unknown[]) ?? [];
  const shown = { ...source.fields, items: [...items.slice(0, 2), `… ${items.length - 2} more cards`] };
  return { ...item, input: pretty({ registry_id: source.registry_id, config: source.config ?? null, fields: shown }) };
}
