import type { AstroComponentFactory } from 'astro/runtime/server/index.js';
import { catalog, sectionIdForType, type LayoutName } from '../core/catalog.ts';
import { sectionHeadings } from '../core/headings.ts';
import { object } from '../core/links.ts';
import type { RenderOptions, Section, SectionAlign, SectionBand, SectionWidth } from './types.ts';
import Cards from './layouts/Cards.astro';
import Contact from './layouts/Contact.astro';
import Disclosure from './layouts/Disclosure.astro';
import Gallery from './layouts/Gallery.astro';
import Hero from './layouts/Hero.astro';
import List from './layouts/List.astro';
import Metrics from './layouts/Metrics.astro';
import Paired from './layouts/Paired.astro';
import Pricing from './layouts/Pricing.astro';
import Prose from './layouts/Prose.astro';
import Split from './layouts/Split.astro';
import Table from './layouts/Table.astro';
import Testimonials from './layouts/Testimonials.astro';

export const layouts = {
  hero: Hero,
  prose: Prose,
  split: Split,
  cards: Cards,
  list: List,
  table: Table,
  paired: Paired,
  metrics: Metrics,
  testimonials: Testimonials,
  pricing: Pricing,
  disclosure: Disclosure,
  gallery: Gallery,
  contact: Contact,
} satisfies Record<LayoutName, AstroComponentFactory>;

/** `layout:mode` (or `layout`) → width. Anything not listed fills the site container. */
export const defaultWidths: Readonly<Record<string, SectionWidth>> = {
  'prose:rich': 'reading',
  'testimonials:featured': 'reading',
  'gallery:video': 'reading',
  'disclosure:accordion': 'reading',
  'disclosure:expand': 'reading',
};

const widths = new Set<string>(['content', 'reading', 'full']);
const aligns = new Set<string>(['start', 'center']);

/** The layout component and mode for a Sanity section type, from the catalog's `render` entry. */
export function resolveSectionRenderer(type: string) {
  const id = sectionIdForType(type);
  if (!id) return;
  const [layout, mode] = catalog[id].render;
  // Each layout's own Props check its modes; the catalog's `Render` type keeps layout and mode paired.
  return { Layout: layouts[layout] as AstroComponentFactory, layout, mode };
}

/**
 * Width, alignment and band: the editor's per-section choice, then the site's per-layout overrides, then the
 * site-wide value, then the library default. Layouts never centre themselves; alignment only comes from here.
 */
export function sectionDisplay(section: Section, layout: LayoutName, mode: string, options: RenderOptions) {
  const display = object(section.display);
  const key = `${layout}:${mode}`;
  const configured = options.widths?.[key] ?? options.widths?.[layout] ?? defaultWidths[key] ?? defaultWidths[layout];
  const width = (widths.has(String(display.width)) ? display.width : (configured ?? 'content')) as SectionWidth;
  const align = (
    aligns.has(String(display.align))
      ? display.align
      : (options.aligns?.[key] ?? options.aligns?.[layout] ?? options.align ?? 'start')
  ) as SectionAlign;
  const band: SectionBand | undefined = key === 'contact:cta' ? (options.band ?? 'contained') : undefined;
  return { width, align, band };
}

export type SectionSurface = 'base' | 'subtle' | 'dark';
export type SurfacePlan = { surface: SectionSurface; joined: boolean };

/**
 * Surfaces for a run of sections. A section without a heading reads as the end of the section above it, so it
 * keeps that surface and sits close to it (`joined`) instead of opening a band of its own. `start` is the number
 * of bands before the run, so surfaces keep alternating across host blocks; `bands` is the count after it.
 */
export function planSurfaces(sections: readonly Section[], options: RenderOptions, start = 0) {
  const alternate = (options.surfaces ?? 'alternate') === 'alternate';
  let bands = start;
  const plan = sections.map((section, index): SurfacePlan => {
    const joined = index > 0 && sectionHeadings(section).length === 0;
    if (!joined) bands++;
    return { surface: alternate && (bands - 1) % 2 === 1 ? 'subtle' : 'base', joined };
  });
  return { plan, bands };
}
