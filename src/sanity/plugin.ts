import { defaultDocuments, type DocumentNames } from '../core/config.ts';
import { hasPublishingDocumentNames, publishingRouteType } from '../core/publishing.ts';
import { object } from '../core/links.ts';
import {
  createMassicSitePageSchema,
  massicHeroField,
  massicSchemaTypes,
  massicSectionMembers,
  massicSourceField,
} from './schemas.ts';

type SchemaField = { name: string; type: string; of?: { type: string }[]; group?: string; [property: string]: unknown };
type DocumentSchema = { name: string; fields: SchemaField[]; [property: string]: unknown };
type SchemaType = { name: string; [property: string]: unknown };

export type WithMassicOptions = {
  /** Array field that receives the 71 Massic section members. Default `sections`. */
  sections?: string;
  /** Add the generated hero field before the sections field. Default `true`. */
  hero?: boolean;
  /** Add the generated title tag and meta description fields when missing. Default `false`. */
  seo?: boolean;
  /** Field groups, when the document uses groups. Default: the group of the sections field. */
  heroGroup?: string;
  sourceGroup?: string;
};

export type WithMassicSchemaOptions = {
  documents?: Partial<DocumentNames>;
  /** Add the Massic page document (`sitePage`) when the schema has none. Default `true`. */
  page?: boolean;
  /** Add Massic fields to the blog document when it exists. Default `true`. */
  blog?: boolean;
  /** Adds the Massic API routing schema and protects URL fields on managed documents. */
  publishing?: boolean;
  /** Exact native URLs registered in Astro. Applied to the default sitePage schema. */
  nativePagePaths?: readonly string[];
};

const publicationFields = ['publicationId', 'publicationPath'].map((name) => ({ name, type: 'string' }));
const publicationRoute = {
  name: publishingRouteType,
  title: 'Massic publishing route',
  type: 'document',
  readOnly: true,
  fields: ['path', 'documentId', 'documentType', 'kind', 'destinationPath', 'operationId', 'baseRevision'].map(
    (name) => ({ name, type: 'string' })
  ),
};

function withPublishing(type: SchemaType) {
  if (!Array.isArray(type.fields)) return type;
  const fields = type.fields as SchemaField[];
  if (type.name === 'massicSource') {
    return {
      ...type,
      fields: [...fields, ...publicationFields.filter(({ name }) => !fields.some((field) => field.name === name))],
    };
  }
  const pathField =
    type.name === defaultDocuments.page
      ? defaultDocuments.pagePath
      : type.name === defaultDocuments.blog
        ? defaultDocuments.blogSlug
        : null;
  return pathField
    ? {
        ...type,
        fields: fields.map((field) =>
          field.name === pathField
            ? {
                ...field,
                readOnly: (context: { document?: unknown }) =>
                  Boolean(object(object(context.document).massicSource).publicationId) ||
                  (typeof field.readOnly === 'function' ? Boolean(field.readOnly(context)) : Boolean(field.readOnly)),
              }
            : field
        ),
      }
    : type;
}

/** Studio plugin: registers every Massic section object type. Prefer `withMassicSchema`, which also adds documents. */
export function massicPlugin() {
  return { name: '@massic/sections', schema: { types: massicSchemaTypes } };
}

const generatedOnly = ({ document, value }: { document?: { massicSource?: unknown }; value?: unknown }) =>
  !document?.massicSource && !value;

/** Adds the Massic hero, source and section members to an existing document type. Safe to apply twice. */
export function withMassic<T extends DocumentSchema>(document: T, options: WithMassicOptions = {}): T {
  const name = options.sections ?? 'sections';
  const index = document.fields.findIndex((field) => field.name === name && field.type === 'array');
  if (index < 0) throw new Error(`withMassic: document "${document.name}" has no array field "${name}"`);
  const has = (fieldName: string) => document.fields.some((field) => field.name === fieldName);
  const target = document.fields[index];
  const known = new Set((target.of ?? []).map((member) => member.type));
  const members = massicSectionMembers.filter((member) => !known.has(member.type));
  const fields = document.fields.map((field, position) =>
    position === index ? { ...field, of: [...(field.of ?? []), ...members] } : field
  );
  const group = (value = target.group) => (value ? { group: value } : {});
  const added: SchemaField[] = [];
  if (options.hero !== false && !has(massicHeroField.name))
    added.push({ ...massicHeroField, ...group(options.heroGroup) });
  if (options.seo && !has('seoTitle'))
    added.push({ name: 'seoTitle', title: 'Generated title tag', type: 'string', hidden: generatedOnly, ...group() });
  if (options.seo && !has('seoDescription'))
    added.push({
      name: 'seoDescription',
      title: 'Generated meta description',
      type: 'text',
      hidden: generatedOnly,
      ...group(),
    });
  fields.splice(index, 0, ...added);
  if (!has(massicSourceField.name)) fields.push({ ...massicSourceField, ...group(options.sourceGroup) });
  return { ...document, fields };
}

/**
 * The site's Studio schema plus everything Massic needs: section types, the page document and blog fields.
 * `schema: { types: withMassicSchema(schemaTypes) }`. Types the schema already has are left alone.
 */
export function withMassicSchema<T extends SchemaType>(types: T[], options: WithMassicSchemaOptions = {}) {
  const documents = { ...defaultDocuments, ...options.documents };
  if (options.publishing && !hasPublishingDocumentNames(documents)) {
    throw new Error('Massic API publishing requires the standard page and blog document field names.');
  }
  const names = new Set(types.map((type) => type.name));
  const blog = (type: T): T => {
    if (options.blog === false || type.name !== documents.blog || !Array.isArray(type.fields)) return type;
    const fields = type.fields as SchemaField[];
    if (!fields.some((field) => field.name === documents.blogBody && field.type === 'array')) return type;
    return withMassic(type as unknown as DocumentSchema, { sections: documents.blogBody, seo: true }) as unknown as T;
  };
  const additions: SchemaType[] = massicSchemaTypes.filter((type) => !names.has(type.name));
  if (options.page !== false && !names.has(documents.page)) {
    additions.push(createMassicSitePageSchema({ nativePagePaths: options.nativePagePaths }));
  }
  if (options.publishing && !names.has(publishingRouteType)) additions.push(publicationRoute);
  const configured = [...types.map(blog), ...additions];
  return (options.publishing ? configured.map(withPublishing) : configured) as T[];
}
