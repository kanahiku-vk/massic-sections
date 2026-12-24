import type { AstroComponentFactory } from 'astro/runtime/server/index.js';
import type { MapLocation } from './convert.ts';
import type { Data } from './links.ts';

export type DocumentNames = {
  /** Page document type, its full-path field and its section array. */
  page: string;
  pagePath: string;
  pageSections: string;
  /** Blog document type, its slug field and its body array. */
  blog: string;
  blogSlug: string;
  blogBody: string;
  /** Array field (max 1) on both documents that holds the generated hero or header. */
  hero: string;
};

export type EmbedProviders = Readonly<Record<string, (url: URL) => string | undefined>>;

/** Only a same-site endpoint may receive answers from a published form. */
export function isManagedFormAction(value: unknown): value is string {
  return typeof value === 'string' && /^\/(?!\/)[A-Za-z0-9_/-]+$/.test(value) && !value.includes('//');
}

export const formWidgets = [
  'contact_form',
  'quote_form',
  'booking_form',
  'newsletter_form',
  'event_registration_form',
] as const;
type WidgetLink = { href: string; label: string };
type WidgetResolver = (fields: Readonly<Data>) => WidgetLink | undefined;
export type WidgetResolvers = Partial<
  Record<(typeof formWidgets)[number] | 'booking_tool' | 'service_area_map', WidgetResolver>
> & {
  /** Maps embed by default. A consent gate can return true to embed or false/undefined for directions only.
   * Legacy resolver objects still enable embedding; their contents are ignored. */
  location_map?: (location: Readonly<MapLocation>) => boolean | { googleMapsEmbedKey: string } | undefined;
};

export type SectionWidth = 'content' | 'reading' | 'full';
export type SectionAlign = 'start' | 'center';
export type SectionBand = 'contained' | 'full';

/** Site classes used instead of the library's default look. Structural classes (`ms-action`, `ms-frame`) stay. */
export type SiteClasses = {
  /** Added to every section's frame, e.g. the site's container utility. */
  container?: string;
  /** Replaces `ms-button` (primary call to action). */
  button?: string;
  /** Replaces `ms-button-secondary` (second hero action). */
  buttonSecondary?: string;
  /** Primary button inside the call-to-action band, e.g. the site's light-on-dark button. Default: `button`. */
  bandButton?: string;
  /** Secondary button inside the call-to-action band. Default: `buttonSecondary`. */
  bandButtonSecondary?: string;
  /** Replaces `ms-link` (inline links outside rich text). */
  link?: string;
};

export type MassicConfig = {
  /** `token` is an optional read (Viewer) token for private datasets. It is only used on the server. */
  sanity: { projectId: string; dataset: string; token?: string };
  documents: DocumentNames;
  /** Site-specific fields written on every generated draft, e.g. `{ blog: { showSiteCta: false } }`. */
  defaults: { page?: Record<string, unknown>; blog?: Record<string, unknown> };
  /** Paths the site already serves. Drafts for these are rejected before they reach Sanity. */
  isReservedPath: (path: string) => boolean;
  render: {
    /** `alternate` gives every other section the `--ms-subtle` background. */
    surfaces: 'alternate' | 'none';
    /** Alignment of every section. `start` keeps headings, text and actions on the header's left edge. */
    align: SectionAlign;
    /** Per-layout alignment overrides, e.g. `{ 'contact:cta': 'center' }` for a site whose own CTA band is centred. */
    aligns?: Readonly<Record<string, SectionAlign>>;
    /** Call-to-action band: `contained` is a card inside the section, `full` paints the whole section edge to edge. */
    band: SectionBand;
    classes?: SiteClasses;
    /** Per-layout width overrides, e.g. `{ 'prose:rich': 'content' }` or `{ cards: 'full' }`. */
    widths?: Readonly<Record<string, SectionWidth>>;
    /** Prefer the integration's `form` option: it keeps `.astro` imports out of the CLI's config load. */
    formComponent?: AstroComponentFactory;
    formFallback?: WidgetLink;
    /** Same-origin POST route owned by the site; never stored in published content. */
    managedFormAction?: string;
    /** Site-owned v3 destinations. Embeds other than Google Maps also require an approved provider. */
    widgetResolvers?: WidgetResolvers;
    /** Hostname → resolver returning an approved embed URL. Only list providers allowed by the site's CSP. */
    embedProviders?: EmbedProviders;
  };
};

export type MassicConfigInput = Partial<Omit<MassicConfig, 'documents' | 'render'>> & {
  documents?: Partial<DocumentNames>;
  render?: Partial<MassicConfig['render']>;
};

export const defaultDocuments: DocumentNames = {
  page: 'sitePage',
  pagePath: 'path',
  pageSections: 'sections',
  blog: 'blogPost',
  blogSlug: 'slug',
  blogBody: 'body',
  hero: 'massicHero',
};

export function defineMassicConfig(input: MassicConfigInput = {}): MassicConfig {
  return {
    sanity: input.sanity ?? { projectId: '', dataset: '' },
    documents: { ...defaultDocuments, ...input.documents },
    defaults: input.defaults ?? {},
    isReservedPath: input.isReservedPath ?? (() => false),
    render: { surfaces: 'alternate', align: 'start', band: 'contained', ...input.render },
  };
}
