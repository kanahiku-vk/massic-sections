import {
  catalog,
  legacyEntry,
  isHeader,
  sectionIds,
  sectionType,
  storageName,
  v3Catalog,
  type SectionId,
  type Field,
  type Fields,
} from '../core/catalog.ts';
import { defaultDocuments } from '../core/config.ts';
import { object, safeHref } from '../core/links.ts';
import type { ValidationContext } from 'sanity';
import { createMassicSitePagePathValidator, type MassicSitePagePathOptions } from './sitePagePath.ts';

// Sanity accepts schema objects directly. Keeping these definitions declarative lets
// the site and its separately installed Studio share one folder without importing `sanity`.
export type Rule = {
  required(): Rule;
  min(size: number): Rule;
  max(size: number): Rule;
  warning(message?: string): Rule;
  custom(validate: (value: unknown, context: ValidationContext) => true | string | Promise<true | string>): Rule;
};
export type FieldDefinition = {
  name: string;
  type: string;
  title?: string;
  validation?: (rule: Rule) => Rule;
  [property: string]: unknown;
};
const defineField = <T extends FieldDefinition>(field: T) => field;
const defineArrayMember = <T extends { type: string }>(member: T) => member;
const defineType = <T extends { name: string; type: 'object' | 'document' }>(schema: T) => schema;

const label = (name: string) =>
  name
    .replace(/_ref$/, '')
    .replaceAll('_', ' ')
    .replace(/^./, (c) => c.toUpperCase());

const richBlock = defineArrayMember({
  type: 'block',
  styles: [
    { title: 'Paragraph', value: 'normal' },
    { title: 'Heading 2', value: 'h2' },
    { title: 'Heading 3', value: 'h3' },
    { title: 'Heading 4', value: 'h4' },
    { title: 'Quote', value: 'blockquote' },
  ],
  marks: {
    decorators: [
      { title: 'Bold', value: 'strong' },
      { title: 'Italic', value: 'em' },
      { title: 'Code', value: 'code' },
    ],
    annotations: [
      {
        name: 'link',
        type: 'object',
        fields: [
          defineField({
            name: 'href',
            type: 'string',
            validation: (rule) => rule.required().custom((value) => (safeHref(value) ? true : 'Enter a valid link')),
          }),
        ],
      },
    ],
  },
});

const hasAsset = (value: unknown) =>
  Boolean((value as { asset?: { _ref?: string } } | undefined)?.asset?._ref) || 'Add this media before publishing';

function namedFields(fields: Fields): FieldDefinition[] {
  return Object.entries(fields).map(([name, field]) => studioField(name, field));
}

function studioField(name: string, field: Field): FieldDefinition {
  const base = { name, title: label(name), ...(field.readOnly && { readOnly: true }) };
  const required = (r: Rule) => (field.required ? r.required() : r);
  switch (field.kind) {
    case 'string':
      return defineField({ ...base, type: 'string', validation: (r) => (field.required ? r.required() : r) });
    case 'text':
      return defineField({ ...base, type: 'text', rows: 3, validation: (r) => (field.required ? r.required() : r) });
    case 'boolean':
      return defineField({ ...base, type: 'boolean', validation: required });
    case 'number':
      return defineField({ ...base, type: 'number', validation: (r) => (field.required ? r.required() : r) });
    case 'choice':
      return typeof field.values[0] === 'number'
        ? defineField({ ...base, type: 'number', options: { list: field.values.map(Number) }, validation: required })
        : defineField({ ...base, type: 'string', options: { list: field.values.map(String) }, validation: required });
    case 'group':
      return defineField({
        ...base,
        type: 'object',
        fields: namedFields(field.fields),
        validation: (r) => (field.required ? r.required() : r),
      });
    case 'button':
    case 'pageLink': {
      const button = field.kind === 'button';
      return defineField({
        ...base,
        type: 'object',
        validation: (r) => (field.required ? r.required() : r),
        fields: [
          defineField({
            name: button ? 'text' : 'page_id',
            type: 'string',
            validation: (r) => (button ? r.required() : r),
          }),
          defineField({
            name: button ? 'url' : 'final_url',
            type: 'string',
            title: 'URL',
            validation: (r) => r.required().custom((value) => (safeHref(value) ? true : 'Enter a valid link')),
          }),
        ],
      });
    }
    case 'list': {
      const { name: memberName, type, fields, options } = studioField(field.of, { kind: field.of });
      const member =
        type === 'object'
          ? { name: memberName, type, fields }
          : type === 'image'
            ? { type, fields, options }
            : { type };
      return defineField({
        ...base,
        type: 'array',
        of: [defineArrayMember(member)],
        validation: (r) => {
          const rule = (field.required ? r.required() : r).min(field.min).max(field.max);
          return field.of === 'image' ? rule.warning() : rule;
        },
      });
    }
    case 'link':
      return defineField({
        ...base,
        type: 'object',
        validation: (r) => (field.required ? r.required() : r),
        fields: [
          defineField({ name: 'label', type: 'string' }),
          defineField({
            name: 'href',
            title: 'URL',
            type: 'string',
            validation: (r) => r.required().custom((value) => (safeHref(value) ? true : 'Enter a valid link')),
          }),
        ],
      });
    // Generated drafts can arrive before the photography, so missing media warns instead of blocking publish.
    case 'image':
      return defineField({
        ...base,
        type: 'image',
        options: { hotspot: true },
        validation: (r) => (field.required ? r.custom(hasAsset).warning() : r),
        fields: [defineField({ name: 'alt', title: 'Alternative text', type: 'string' })],
      });
    case 'video':
      return defineField({
        ...base,
        type: 'file',
        options: { accept: 'video/mp4,video/webm,video/ogg,video/quicktime', storeOriginalFilename: true },
        validation: (r) => (field.required ? r.custom(hasAsset).warning() : r),
        fields: [defineField({ name: 'alt', title: 'Accessible label', type: 'string' })],
      });
    case 'rich':
      return defineField({
        ...base,
        type: 'array',
        of: [richBlock],
        validation: (r) => (field.required ? r.required().min(1) : r),
      });
    case 'items':
      return defineField({
        ...base,
        type: 'array',
        of: [
          defineArrayMember({
            name: 'item',
            type: 'object',
            fields: namedFields(field.fields),
          }),
        ],
        validation: (r) => {
          const rule = field.required ? r.required().min(field.min ?? 1) : r;
          return field.max === undefined ? rule : rule.max(field.max);
        },
      });
  }
}

/** Editor override for the section's width and alignment. Empty = the site's default. */
const displayField = defineField({
  name: 'display',
  title: 'Display',
  type: 'object',
  description: 'Leave empty to use the site default.',
  options: { collapsible: true, collapsed: true },
  fields: [
    defineField({
      name: 'width',
      title: 'Width',
      type: 'string',
      options: {
        layout: 'radio',
        list: [
          { title: 'Page container (lines up with the header)', value: 'content' },
          { title: 'Reading column', value: 'reading' },
          { title: 'Full width', value: 'full' },
        ],
      },
    }),
    defineField({
      name: 'align',
      title: 'Alignment of a narrow section',
      type: 'string',
      options: {
        layout: 'radio',
        list: [
          { title: 'Left edge', value: 'start' },
          { title: 'Centered', value: 'center' },
        ],
      },
    }),
  ],
});

const isCurrent = ({ parent }: { parent?: unknown }) => object(parent).massicV3 === true;

function versionedField(name: string, field: Field, oldRequired: boolean, currentRequired: boolean): FieldDefinition {
  if (oldRequired === currentRequired) return studioField(name, { ...field, required: currentRequired });
  const definition = studioField(name, { ...field, required: false });
  return {
    ...definition,
    validation: (r) => {
      const base = definition.validation?.(r) ?? r;
      const rule = base.custom((value, context) => {
        if (!(isCurrent(context) ? currentRequired : oldRequired)) return true;
        if (field.kind === 'image' || field.kind === 'video') return hasAsset(value);
        if (Array.isArray(value))
          return value.length >= (field.kind === 'items' ? (field.min ?? 1) : 1) || 'Add the required items';
        return (value != null && (typeof value !== 'string' || !!value.trim())) || 'Required';
      });
      return field.kind === 'image' || field.kind === 'video' ? rule.warning() : rule;
    },
  };
}

function sectionFields(id: SectionId): FieldDefinition[] {
  const legacy = legacyEntry(id);
  const current = v3Catalog[id].fields;
  const fields: FieldDefinition[] = [
    defineField({ name: 'massicV3', type: 'boolean', hidden: true, readOnly: true, initialValue: true }),
  ];
  // Old documents have no marker. Keep both versions editable without requiring hidden fields.
  for (const [name, field] of Object.entries(legacy?.fields ?? {})) {
    if (current[name] && storageName(id, name) === name) continue;
    fields.push({ ...versionedField(name, field, !!field.required, false), hidden: isCurrent });
  }
  for (const [name, field] of Object.entries(current)) {
    const stored = storageName(id, name);
    const shared = stored === name && legacy?.fields[name];
    const definition = legacy
      ? versionedField(name, field, !!(shared && shared.required), !!field.required)
      : studioField(name, field);
    fields.push({
      ...definition,
      name: stored,
      ...(legacy && !shared && { hidden: (context: { parent?: unknown }) => !isCurrent(context) }),
    });
  }
  const map = current.map_ref;
  for (const [ref, name, title] of [
    ['form_ref', 'managedForm', 'Published form configuration'],
    ['embed_ref', 'managedEmbed', 'Published embed configuration'],
  ] as const) {
    if (current[ref]?.kind === 'choice')
      fields.push(defineField({ name, title, type: 'text', hidden: true, readOnly: true }));
  }
  if (map?.kind === 'choice') {
    fields.push(
      defineField({
        name: 'managedMapLocation',
        title: 'Published map location',
        type: 'object',
        readOnly: true,
        fields: [
          ...namedFields({ name: { kind: 'string' }, address: { kind: 'text' }, googlePlaceId: { kind: 'string' } }),
          defineField({ name: 'mapUrl', type: 'url' }),
        ],
      })
    );
  }
  if (map?.kind === 'choice' && map.values.includes('location_map')) {
    fields.push(
      defineField({
        name: 'mapLocation',
        title: 'Public map location',
        type: 'object',
        readOnly: true,
        fields: namedFields({
          name: { kind: 'string' },
          address: { kind: 'text', required: true },
          googlePlaceId: { kind: 'string' },
        }),
      })
    );
  }
  return fields;
}

export const massicSectionTypes = sectionIds.map((id) => {
  const { title, config } = catalog[id];
  return defineType({
    name: sectionType(id),
    title,
    type: 'object',
    fields: [
      ...sectionFields(id),
      ...(Object.keys(config).length
        ? [
            defineField({
              name: 'config',
              title: 'Layout',
              type: 'object',
              fields: namedFields(config),
              hidden: isCurrent,
            }),
          ]
        : []),
      displayField,
    ],
    preview: {
      select: { heading: 'heading', name: 'name', quote: 'quote' },
      prepare: ({ heading, name, quote }: Record<string, string | undefined>) => ({
        title: heading || name || quote || title,
        subtitle: title,
      }),
    },
  });
});

const massicSourceType = defineType({
  name: 'massicSource',
  title: 'Massic source',
  type: 'object',
  readOnly: true,
  fields: [
    defineField({ name: 'pageId', title: 'Massic page ID', type: 'string' }),
    defineField({ name: 'registryVersion', title: 'Registry version', type: 'string' }),
    defineField({ name: 'contentHash', title: 'Imported content hash', type: 'string' }),
    defineField({ name: 'importedAt', title: 'Imported at', type: 'datetime' }),
  ],
});

/** Every object type the library needs. Append to Studio's `schema.types`. */
export const massicSchemaTypes = [...massicSectionTypes, massicSourceType];

export const massicSectionMembers = sectionIds.map((id) => defineArrayMember({ type: sectionType(id) }));
export const massicHeroField = defineField({
  name: defaultDocuments.hero,
  title: 'Generated hero',
  type: 'array',
  of: sectionIds.filter(isHeader).map((id) => defineArrayMember({ type: sectionType(id) })),
  validation: (r) => r.max(1),
});

/** Written by the publish CLI. It lets a re-import detect editor changes; editors never edit it. */
export const massicSourceField = defineField({
  name: 'massicSource',
  title: 'Generated by Massic',
  type: 'massicSource',
  readOnly: true,
  hidden: ({ value }: { value?: unknown }) => !value,
});

export function createMassicSitePageSchema(options: MassicSitePagePathOptions | ((path: string) => boolean) = {}) {
  const validatePath = createMassicSitePagePathValidator(
    typeof options === 'function' ? { isReservedPath: options } : options
  );
  return defineType({
    name: defaultDocuments.page,
    title: 'Page',
    type: 'document',
    fields: [
      defineField({ name: 'title', type: 'string', validation: (r) => r.required() }),
      defineField({
        name: defaultDocuments.pagePath,
        type: 'string',
        validation: (r) => r.required().custom(validatePath),
      }),
      defineField({ name: 'seoTitle', title: 'Title tag', type: 'string' }),
      defineField({ name: 'seoDescription', title: 'Meta description', type: 'text' }),
      massicHeroField,
      defineField({ name: defaultDocuments.pageSections, type: 'array', of: massicSectionMembers }),
      massicSourceField,
    ],
  });
}
