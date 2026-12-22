import { object, records, safeHref, text, type Data, type Section } from './links.ts';
import { v3Catalog } from './v3.ts';

export { v3Catalog };

export type Fields = Record<string, Field>;
export type Field = { required?: boolean; readOnly?: boolean } & (
  | { kind: 'string' | 'text' | 'rich' | 'number' | 'boolean' | 'link' | 'image' | 'video' | 'button' | 'pageLink' }
  | { kind: 'choice'; values: readonly (string | number)[] }
  | { kind: 'group'; fields: Fields }
  | { kind: 'list'; of: 'string' | 'number' | 'image' | 'button'; min: number; max: number }
  | { kind: 'items'; fields: Fields; min?: number; max?: number }
);

const string = { kind: 'string' } as const;
const prose = { kind: 'text' } as const;
const rich = { kind: 'rich' } as const;
const link = { kind: 'link' } as const;
const image = { kind: 'image' } as const;
const video = { kind: 'video' } as const;
const bool = { kind: 'boolean' } as const;
const number = { kind: 'number' } as const;
const req = <T extends Field>(field: T) => ({ ...field, required: true as const });
const items = (fields: Fields): Field => ({ kind: 'items', fields, required: true });
const choice = (...values: (string | number)[]): Field => ({ kind: 'choice', values });
const heading = { heading: string };
const heroCopy = { heading: req(string), description: prose };
const copy = { ...heading, description: prose, cta_ref: link };
const columns = { columns: choice(2, 3, 4) };
const position = choice('left', 'right');
const itemText = { text: req(string) };
const step = { title: req(string), description: rich };
const card = { ...step, link_ref: link };
const quote = { quote: req(prose), attribution: string, role: string };
const photo = { image_ref: req(image), caption: string };
const profile = { name: req(string), role: string, biography: rich };
const place = { name: req(string), address: prose, detail: prose, map_ref: link };
const pricing = {
  name: req(string),
  price: string,
  description: prose,
  inclusions: { ...items(itemText), required: false },
  cta_ref: link,
};
const tableRows = items({ label: req(string), cells: items(itemText) });

/** Each Astro layout in `astro/layouts/` and the modes it accepts. */
export const layoutModes = {
  hero: ['centered', 'split', 'compact', 'editorial', 'overlay', 'minimal', 'showcase'],
  prose: ['rich', 'highlight', 'wide', 'columns', 'split'],
  split: ['image', 'video', 'list'],
  cards: ['grid', 'scroll', 'rows', 'bento', 'filter', 'links'],
  list: ['check', 'detail', 'number', 'timeline', 'horizontal', 'illustrated', 'coverage'],
  table: ['comparison', 'pricing', 'specifications'],
  paired: ['included', 'pros', 'text', 'media'],
  metrics: ['kpi', 'result', 'chart'],
  testimonials: ['featured', 'cards', 'scroll', 'case'],
  pricing: ['cards', 'list', 'featured', 'options'],
  disclosure: ['accordion', 'expand', 'tabs'],
  gallery: ['grid', 'scroll', 'bento', 'video'],
  contact: ['location', 'map', 'cta', 'booking', 'form', 'categories', 'options'],
} as const;
export type LayoutName = keyof typeof layoutModes;
export type LayoutMode<L extends LayoutName> = (typeof layoutModes)[L][number];
type Render = { [L in LayoutName]: readonly [L, LayoutMode<L>] }[LayoutName];

/** `render` names the layout and the mode this section is rendered in. */
function section(title: string, render: Render, fields: Fields, config: Fields = {}) {
  return { title, render, fields, config };
}

export const registryVersion = '1.0';
const legacyCatalog = {
  'hero.centered': section('Centered hero', ['hero', 'centered'], {
    ...heroCopy,
    primary_cta: link,
    secondary_cta: link,
  }),
  'hero.split': section(
    'Split hero',
    ['hero', 'split'],
    { ...heroCopy, image_ref: image, cta_ref: link, primary_cta: link, secondary_cta: link },
    { image_position: position }
  ),
  'header.compact': section('Compact header', ['hero', 'compact'], heroCopy),
  'header.editorial': section('Editorial header', ['hero', 'editorial'], {
    heading: req(string),
    summary: req(prose),
    author: string,
    date: string,
    media_ref: image,
  }),
  'text.rich': section('Rich text', ['prose', 'rich'], { ...heading, body: req(rich) }),
  'text.highlight': section('Highlighted statement', ['prose', 'highlight'], { ...heading, statement: req(rich) }),
  'split.image_text': section(
    'Image and text',
    ['split', 'image'],
    { ...copy, image_ref: image },
    { image_position: position }
  ),
  'grid.cards': section('Card grid', ['cards', 'grid'], { ...copy, items: items(card) }, columns),
  'grid.image_cards': section(
    'Image cards',
    ['cards', 'grid'],
    { ...copy, items: items({ ...card, image_ref: req(image) }) },
    columns
  ),
  'grid.icon_cards': section(
    'Icon cards',
    ['cards', 'grid'],
    { ...heading, items: items({ ...step, icon: req(string) }) },
    columns
  ),
  'list.checklist': section('Checklist', ['list', 'check'], { ...copy, items: items(itemText) }),
  'list.detailed': section('Detailed list', ['list', 'detail'], { ...heading, items: items(step) }),
  'process.steps': section('Process steps', ['list', 'number'], { ...heading, items: items(step) }),
  'data.comparison_table': section('Comparison table', ['table', 'comparison'], {
    ...heading,
    columns: items({ label: req(string) }),
    rows: tableRows,
  }),
  'data.pros_cons': section('Pros and cons', ['paired', 'pros'], {
    ...heading,
    pros: items(itemText),
    cons: items(itemText),
  }),
  'proof.kpi_strip': section('Key figures', ['metrics', 'kpi'], {
    ...heading,
    items: items({ value: req(number), label: req(string) }),
  }),
  'testimonial.featured': section('Featured testimonial', ['testimonials', 'featured'], quote),
  'testimonial.cards': section('Testimonial cards', ['testimonials', 'cards'], { ...heading, items: items(quote) }),
  'pricing.cards': section('Pricing cards', ['pricing', 'cards'], {
    ...heading,
    items: items({ ...pricing, featured: bool }),
  }),
  'interaction.accordion': section('Accordion', ['disclosure', 'accordion'], {
    ...heading,
    items: items({ question: req(string), answer: req(rich) }),
  }),
  'media.gallery': section('Gallery', ['gallery', 'grid'], { ...heading, items: items(photo) }, columns),
  'navigation.related_cards': section('Related cards', ['cards', 'grid'], { ...copy, items: items(card) }, columns),
  'location.map_details': section('Map and details', ['contact', 'map'], {
    ...heading,
    address: req(prose),
    hours: prose,
    map_ref: link,
  }),
  'conversion.cta_band': section('Call to action band', ['contact', 'cta'], {
    ...copy,
    cta_ref: req(link),
    secondary_cta: link,
  }),
  'conversion.lead_form': section('Lead form', ['contact', 'form'], { ...copy, submit_label: string }),
  'hero.full_media': section('Full media hero', ['hero', 'overlay'], {
    ...heroCopy,
    media_ref: req(image),
    cta_ref: link,
  }),
  'hero.minimal': section('Minimal hero', ['hero', 'minimal'], { ...heroCopy, cta_ref: link }),
  'hero.media_showcase': section('Media showcase hero', ['hero', 'showcase'], {
    ...heroCopy,
    media_ref: req(image),
    cta_ref: link,
  }),
  'text.two_column': section('Two columns of text', ['prose', 'columns'], {
    ...heading,
    left: req(rich),
    right: req(rich),
  }),
  'text.editorial_wide': section('Wide editorial text', ['prose', 'wide'], { ...heading, body: req(rich) }),
  'split.video_text': section(
    'Video and text',
    ['split', 'video'],
    { ...copy, video_ref: req(video) },
    { video_position: position }
  ),
  'split.text_text': section('Split text', ['prose', 'split'], {
    ...heading,
    left_heading: string,
    left: req(rich),
    right_heading: string,
    right: req(rich),
  }),
  'split.feature_list': section(
    'Split feature list',
    ['split', 'list'],
    { ...copy, items: items(itemText) },
    { list_position: position }
  ),
  'grid.scrolling': section('Scrolling cards', ['cards', 'scroll'], {
    ...heading,
    items: items({ ...card, image_ref: image }),
  }),
  'grid.feature_rows': section('Feature rows', ['cards', 'rows'], {
    ...heading,
    items: items({ ...step, image_ref: image }),
  }),
  'grid.link_tiles': section(
    'Link tiles',
    ['cards', 'links'],
    { ...heading, items: items({ title: req(string), link_ref: req(link) }) },
    columns
  ),
  'bento.features': section('Bento features', ['cards', 'bento'], {
    ...heading,
    items: items({ ...step, emphasis: bool }),
  }),
  'bento.media': section('Bento media', ['gallery', 'bento'], { ...heading, items: items(photo) }),
  'list.numbered': section('Numbered list', ['list', 'number'], { ...heading, items: items(step) }),
  'list.included_excluded': section('Included and excluded', ['paired', 'included'], {
    ...heading,
    included: items(itemText),
    excluded: items(itemText),
  }),
  'people.profile_grid': section(
    'Profile grid',
    ['cards', 'grid'],
    { ...heading, items: items({ ...profile, photo_ref: image }) },
    columns
  ),
  'people.featured': section('Featured profile', ['cards', 'rows'], { ...heading, ...profile, photo_ref: image }),
  'people.profile_list': section('Profile list', ['cards', 'rows'], { ...heading, items: items(profile) }),
  'process.vertical_timeline': section('Vertical timeline', ['list', 'timeline'], {
    ...heading,
    items: items({ ...step, when: string }),
  }),
  'process.horizontal': section('Horizontal process', ['list', 'horizontal'], { ...heading, items: items(step) }),
  'process.illustrated': section('Illustrated process', ['list', 'illustrated'], {
    ...heading,
    items: items({ ...step, image_ref: image }),
  }),
  'data.specifications': section('Specifications', ['table', 'specifications'], {
    ...heading,
    rows: items({ label: req(string), value: req(string) }),
  }),
  'data.option_cards': section('Option cards', ['pricing', 'options'], {
    ...heading,
    items: items({ name: req(string), points: items(itemText) }),
  }),
  'data.chart': section('Bar chart', ['metrics', 'chart'], {
    ...heading,
    points: items({ label: req(string), value: req(number) }),
    caption: string,
  }),
  'proof.credential_grid': section('Credential grid', ['cards', 'grid'], {
    ...heading,
    items: items({ name: req(string), detail: prose }),
  }),
  'proof.before_after': section('Before and after copy', ['paired', 'text'], {
    ...heading,
    before: req(rich),
    after: req(rich),
    caption: string,
  }),
  'proof.results_highlight': section('Results highlight', ['metrics', 'result'], {
    ...heading,
    result: req(string),
    detail: prose,
  }),
  'testimonial.carousel': section('Testimonial carousel', ['testimonials', 'scroll'], {
    ...heading,
    items: items(quote),
  }),
  'testimonial.case_study': section('Case study', ['testimonials', 'case'], {
    ...heading,
    problem: req(rich),
    solution: req(rich),
    result: req(rich),
    attribution: string,
  }),
  'media.video': section('Video', ['gallery', 'video'], { ...heading, video_ref: req(video), caption: string }),
  'media.carousel': section('Media carousel', ['gallery', 'scroll'], { ...heading, items: items(photo) }),
  'media.before_after': section('Before and after media', ['paired', 'media'], {
    ...heading,
    before_ref: req(image),
    after_ref: req(image),
    caption: string,
  }),
  'pricing.comparison': section('Pricing comparison', ['table', 'pricing'], {
    ...heading,
    packages: items({ name: req(string), price: string }),
    rows: tableRows,
  }),
  'pricing.simple_list': section('Simple price list', ['pricing', 'list'], {
    ...heading,
    items: items({ name: req(string), detail: prose, price: req(string) }),
  }),
  'pricing.featured': section('Featured price', ['pricing', 'featured'], { ...heading, ...pricing }),
  'interaction.tabs': section('Tabs', ['disclosure', 'tabs'], {
    ...heading,
    items: items({ label: req(string), body: req(rich) }),
  }),
  'interaction.expandable': section('Expandable text', ['disclosure', 'expand'], {
    ...heading,
    summary: req(string),
    detail: req(rich),
  }),
  'navigation.category_list': section('Categorized links', ['contact', 'categories'], {
    ...heading,
    categories: items({ name: req(string), links: items({ title: req(string), link_ref: req(link) }) }),
  }),
  'navigation.filterable_grid': section('Filterable grid', ['cards', 'filter'], {
    ...heading,
    items: items({ ...card, category: string }),
  }),
  'navigation.featured_links': section('Featured links', ['cards', 'grid'], { ...copy, items: items(card) }, columns),
  'location.cards': section('Location cards', ['cards', 'grid'], { ...heading, items: items(place) }, columns),
  'location.coverage': section('Coverage areas', ['list', 'coverage'], {
    ...heading,
    items: items({ name: req(string), detail: prose }),
  }),
  'location.contact_details': section('Contact details', ['contact', 'location'], {
    ...heading,
    address: prose,
    phone: string,
    hours: prose,
    directions: rich,
    map_ref: link,
  }),
  'conversion.split_cta': section(
    'Split call to action',
    ['split', 'image'],
    { ...copy, cta_ref: req(link), image_ref: image },
    { image_position: position }
  ),
  'conversion.booking_embed': section('Booking', ['contact', 'booking'], { ...copy, embed_ref: req(link) }),
  'conversion.contact_options': section('Contact options', ['contact', 'options'], {
    ...heading,
    items: items({ label: req(string), detail: prose, cta_ref: link }),
  }),
} satisfies Record<string, ReturnType<typeof section>>;

export type SectionId = keyof typeof v3Catalog;
type Family = SectionId extends `${infer Name}.${string}` ? Name : never;

// Keep the old layout/mode API (including width and alignment overrides). V3 markup dispatches by ID.
const familyDefaults: Record<Family, Render> = {
  hero: ['hero', 'centered'],
  header: ['hero', 'compact'],
  text: ['prose', 'rich'],
  split: ['split', 'image'],
  grid: ['cards', 'grid'],
  bento: ['cards', 'bento'],
  list: ['list', 'detail'],
  people: ['cards', 'grid'],
  process: ['list', 'number'],
  data: ['table', 'comparison'],
  proof: ['metrics', 'result'],
  testimonial: ['testimonials', 'cards'],
  media: ['gallery', 'grid'],
  pricing: ['pricing', 'cards'],
  interaction: ['disclosure', 'accordion'],
  navigation: ['cards', 'links'],
  location: ['contact', 'location'],
  conversion: ['contact', 'cta'],
  careers: ['cards', 'rows'],
  event: ['cards', 'grid'],
};

export const legacyEntry = (id: SectionId) =>
  Object.hasOwn(legacyCatalog, id) ? legacyCatalog[id as keyof typeof legacyCatalog] : undefined;

export const catalog = { ...legacyCatalog } as Record<SectionId, ReturnType<typeof section>>;
for (const id of Object.keys(v3Catalog) as SectionId[]) {
  catalog[id] ??= { ...v3Catalog[id], render: familyDefaults[id.split('.')[0] as Family] };
}
export const sectionIds = Object.keys(catalog) as SectionId[];
export const isSectionId = (value: string): value is SectionId => Object.hasOwn(catalog, value);
export const isHeader = (id: SectionId) => id.startsWith('hero.') || id.startsWith('header.');

export function sectionType(id: SectionId) {
  return 'massic_' + id.replace('.', '_');
}

const idsByType = new Map(sectionIds.map((id) => [sectionType(id), id]));
export function sectionIdForType(type: unknown) {
  return typeof type === 'string' ? idsByType.get(type) : undefined;
}

export function isMassicSection(value: unknown): value is Section {
  const { _type, _key } = object(value);
  return Boolean(sectionIdForType(_type) && typeof _key === 'string');
}

/** A changed object-array schema must not reinterpret existing Sanity items. */
export function storageName(id: SectionId, name: string) {
  const old = legacyEntry(id)?.fields[name];
  const current = v3Catalog[id].fields[name];
  if (!old || !current) return name;
  if (old.kind === current.kind && old.kind !== 'items') return name;
  return `v3_${name}`;
}

/** Detect unmarked Studio sections by their shape. Revision numbers aren't schema discriminators. */
export function hasV3Fields(id: SectionId, fields: Record<string, unknown>): boolean {
  const old = legacyEntry(id);
  if (!old) return true;
  return Object.entries(v3Catalog[id].fields).some(([name, field]) => {
    const value = fields[name];
    const stored = storageName(id, name);
    if (stored !== name && fields[stored] != null) return true;
    if (value == null) return false;
    const previous = old.fields[name];
    if (!previous) return true;
    if (field.kind === 'items' && previous.kind === 'items' && Array.isArray(value)) {
      return value.some((item) =>
        Object.keys(object(item)).some(
          (key) => Object.hasOwn(field.fields, key) && !Object.hasOwn(previous.fields, key)
        )
      );
    }
    if (field.kind === 'list' && previous.kind === 'items' && Array.isArray(value))
      return value.some((item) => typeof item === 'string');
    if (field.kind === 'items' && previous.kind === 'text') return Array.isArray(value);
    return (
      field.kind === 'choice' && previous.kind === 'link' && typeof value === 'string' && field.values.includes(value)
    );
  });
}

// Astro's link primitives use href/label. Retain the original fields for consumers that read PageLink or CTA data.
function renderLink(value: unknown, button: boolean) {
  const link = object(value);
  const href = safeHref((button ? link.url : link.final_url) ?? link.href);
  return { ...link, href, label: text(button ? (link.text ?? link.label) : link.label) };
}

function normalizeLinks<T extends Data>(data: T, fields: Fields): T {
  const result: Data = { ...data };
  for (const [name, field] of Object.entries(fields)) {
    const value = data[name];
    if (value == null) continue;
    if (field.kind === 'items') result[name] = records(value).map((item) => normalizeLinks(item, field.fields));
    else if (field.kind === 'group') result[name] = normalizeLinks(object(value), field.fields);
    else if (field.kind === 'list' && field.of === 'button')
      result[name] = records(value).map((item) => renderLink(item, true));
    else if (field.kind === 'button' || field.kind === 'pageLink')
      result[name] = renderLink(value, field.kind === 'button');
  }
  return result as T;
}

export function v3Section(section: Section): Section | undefined {
  const id = sectionIdForType(section._type);
  if (!id || (section.massicV3 !== true && !hasV3Fields(id, section))) return;
  const normalized = { ...section };
  for (const name of Object.keys(v3Catalog[id].fields)) {
    const stored = storageName(id, name);
    if (stored !== name && Object.hasOwn(section, stored)) {
      normalized[name] = section[stored];
      delete normalized[stored];
    }
  }
  const location = object(section.mapLocation);
  if (normalized.map_ref === 'location_map' && typeof location.address === 'string' && location.address.trim()) {
    normalized.address = location.address;
  } else delete normalized.mapLocation;
  return normalizeLinks(normalized, v3Catalog[id].fields);
}
