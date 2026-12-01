import { massicHeroField, massicSchemaTypes, massicSectionMembers, massicSourceField } from './schemas.ts';

type SchemaField = { name: string; type: string; of?: unknown[]; [property: string]: unknown };
type DocumentSchema = { name: string; fields: SchemaField[]; [property: string]: unknown };

export type WithMassicOptions = {
  /** Array field that receives the 71 Massic section members. Default `sections`. */
  sections?: string;
  /** Add the generated hero field before the sections field. Default `true`. */
  hero?: boolean;
  /** Field groups, when the document uses groups. */
  heroGroup?: string;
  sourceGroup?: string;
};

/** Studio plugin: registers every Massic section object type. `plugins: [massicPlugin()]`. */
export function massicPlugin() {
  return { name: '@massic/sections', schema: { types: massicSchemaTypes } };
}

/** Adds the Massic hero, source and section members to an existing document type. */
export function withMassic<T extends DocumentSchema>(document: T, options: WithMassicOptions = {}): T {
  const name = options.sections ?? 'sections';
  const index = document.fields.findIndex((field) => field.name === name && field.type === 'array');
  if (index < 0) throw new Error(`withMassic: document "${document.name}" has no array field "${name}"`);
  const has = (fieldName: string) => document.fields.some((field) => field.name === fieldName);
  const fields = document.fields.map((field, position) =>
    position === index ? { ...field, of: [...(field.of ?? []), ...massicSectionMembers] } : field
  );
  const group = (value?: string) => (value ? { group: value } : {});
  if (options.hero !== false && !has(massicHeroField.name)) {
    fields.splice(index, 0, { ...massicHeroField, ...group(options.heroGroup) });
  }
  if (!has(massicSourceField.name)) fields.push({ ...massicSourceField, ...group(options.sourceGroup) });
  return { ...document, fields };
}
