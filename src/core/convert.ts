import { catalog, isHeader, isSectionId, registryVersion, sectionType, type Field, type Fields } from './catalog.ts';
import { defaultDocuments, type DocumentNames } from './config.ts';
import { readArtifact } from './contract.ts';
import { contentHash, key } from './keys.ts';
import { blogSlug, imageRef, object, safeHref, text, videoRef, webUrl, type Data, type Section } from './links.ts';
import { markdownBlocks } from './markdown.ts';
import { normalizePublishingPath } from './publishing.ts';

export type DraftTarget = { page: string } | { blog: string; date?: string };

export type ConvertOptions = {
  target: DraftTarget;
  /** Source media URL → uploaded Sanity asset ID (`image-…` / `file-…`). */
  assets?: Readonly<Record<string, string>>;
  documents?: Partial<DocumentNames>;
  isReservedPath?: (path: string) => boolean;
  /** Extra fields written on new drafts, e.g. `{ showSiteCta: false }`. */
  defaults?: { page?: Data; blog?: Data };
  now?: Date;
};

export type PendingMedia = { url: string; kind: 'image' | 'video' };
export type TraceEntry = { instance: string; kind: string; target: string };

export type MassicDraft = Data & { _id: string; _type: string; massicSource: MassicSource };
export type MassicSource = {
  _type: 'massicSource';
  pageId: string;
  registryVersion: string;
  contentHash: string;
  importedAt: string;
};

export type ConvertResult = {
  draft: MassicDraft;
  trace: TraceEntry[];
  warnings: string[];
  /** Media the page uses that has no uploaded asset yet. */
  pendingMedia: PendingMedia[];
};

export class MassicConversionError extends Error {
  readonly problems: string[];
  constructor(problems: string[]) {
    super(`The Massic artifact cannot be converted:\n- ${problems.join('\n- ')}`);
    this.name = 'MassicConversionError';
    this.problems = problems;
  }
}

type Context = {
  origin: string;
  assets: Readonly<Record<string, string>>;
  problems: string[];
  warnings: string[];
  pendingMedia: Map<string, PendingMedia['kind']>;
};

function convertLink(value: unknown, context: Context, fallbackLabel: string, required = false) {
  const input = object(value);
  const blank = (part: unknown) => part == null || (typeof part === 'string' && !part.trim());
  if (!required && input === value && Object.values(input).every(blank)) return;
  // Skip empty aliases, but never fall back past a supplied, invalid destination.
  const rawUrl =
    typeof value === 'string' ? value : [input.url, input.final_url, input.href].find((part) => !blank(part));
  const href = safeHref(rawUrl, context.origin);
  if (!href) throw new Error('Expected a safe URL');
  return { href, label: text(input.text ?? input.label) || fallbackLabel || undefined };
}

function convertMedia(value: unknown, kind: 'image' | 'video', path: string, context: Context) {
  const input = object(value);
  const url = webUrl(typeof value === 'string' ? value : input.url, context.origin);
  const pattern = kind === 'image' ? imageRef : videoRef;
  const reference = url && Object.hasOwn(context.assets, url) ? context.assets[url] : undefined;
  // Infer can retain the placeholder flag after saving a usable media URL.
  if (!url) {
    const need = text(input.need) || text(input.alt);
    context.warnings.push(`${path}: Massic has no ${kind} yet${need ? ` (${need})` : ''}. Add one in Studio.`);
    return;
  }
  if (!reference) {
    context.pendingMedia.set(url, kind);
    context.warnings.push(`${path}: ${url} is not uploaded to Sanity yet.`);
    return;
  }
  if (!pattern.test(reference)) throw new Error(`${reference} is not a Sanity ${kind} asset ID`);
  return {
    _type: kind === 'image' ? 'image' : 'file',
    asset: { _type: 'reference', _ref: reference },
    ...(text(input.alt) && { alt: text(input.alt) }),
  };
}

function convertField(value: unknown, field: Field, path: string, input: Data, context: Context): unknown {
  if (field.kind === 'image' || field.kind === 'video') {
    return value == null ? undefined : convertMedia(value, field.kind, path, context);
  }
  if (value == null || (typeof value === 'string' && !value.trim())) {
    if (field.required) throw new Error('is required');
    return;
  }
  switch (field.kind) {
    case 'string':
    case 'text':
      if (typeof value !== 'string') throw new Error('Expected text');
      return value.trim();
    case 'rich': {
      if (typeof value !== 'string') throw new Error('Expected Markdown text');
      const blocks = markdownBlocks(value, path, (href) => safeHref(href, context.origin));
      if (!blocks.length) throw new Error('Expected editable text');
      return blocks;
    }
    case 'boolean':
      if (typeof value !== 'boolean') throw new Error('Expected a boolean');
      return value;
    case 'number': {
      const number = typeof value === 'number' ? value : text(value) ? Number(value) : NaN;
      if (!Number.isFinite(number)) throw new Error('Expected a finite number');
      return number;
    }
    case 'choice':
      if (!field.values.some((choice) => choice === value))
        throw new Error(`Expected one of ${field.values.join(', ')}`);
      return value;
    case 'link':
      return convertLink(value, context, text(input.title ?? input.label ?? input.name), field.required);
    case 'items':
      if (!Array.isArray(value) || (field.required && value.length === 0)) throw new Error('Expected a nonempty list');
      return value.map((item, index) => {
        const id = `${path}.${index}`;
        return { ...convertFields(item, field.fields, id, context), _type: 'item', _key: key(id) };
      });
  }
}

function convertFields(value: unknown, fields: Fields, path: string, context: Context): Data {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    context.problems.push(`${path} must be an object`);
    return {};
  }
  const input = object(value);
  for (const [name, entry] of Object.entries(input)) {
    if (!Object.hasOwn(fields, name) && entry != null && entry !== '')
      context.problems.push(`${path} has unsupported field ${name}`);
  }
  const data: Data = {};
  for (const [name, field] of Object.entries(fields)) {
    const fieldPath = `${path}.${name}`;
    try {
      const result = convertField(input[name], field, fieldPath, input, context);
      if (result !== undefined) data[name] = result;
    } catch (error) {
      context.problems.push(`${fieldPath}: ${(error as Error).message}`);
    }
  }
  return data;
}

function tableProblem(section: Section) {
  const columns = section.columns ?? section.packages;
  if (!Array.isArray(columns) || !Array.isArray(section.rows)) return;
  const row = section.rows.findIndex((entry) => {
    const { cells } = object(entry);
    return !Array.isArray(cells) || cells.length !== columns.length;
  });
  return row < 0 ? undefined : `row ${row + 1} must have ${columns.length} cells`;
}

function convertSections(raw: unknown[], editorial: boolean, documents: DocumentNames, context: Context) {
  const seen = new Set<string>();
  const trace: TraceEntry[] = [];
  const body: Section[] = [];
  let hero: Section | undefined;
  for (const [index, value] of raw.entries()) {
    const input = object(value);
    const instance = text(input.instance_id);
    const kind = text(input.registry_id);
    const label = `section ${instance || index + 1} (${kind || 'unknown'})`;
    const problems = context.problems.length;
    if (!instance || seen.has(instance)) context.problems.push(`${label}: missing or duplicate instance_id`);
    seen.add(instance);
    if (!isSectionId(kind) || input.entry_version !== registryVersion) {
      context.problems.push(`${label}: unsupported registry_id or entry_version ${String(input.entry_version)}`);
      continue;
    }
    const entry = catalog[kind];
    const section: Section = {
      ...convertFields(input.fields, entry.fields, `${label} fields`, context),
      _type: sectionType(kind),
      _key: key(instance),
    };
    const config = convertFields(input.config ?? {}, entry.config, `${label} config`, context);
    if (Object.keys(config).length) section.config = config;
    const table = tableProblem(section);
    if (table) context.problems.push(`${label}: ${table}`);
    if (context.problems.length > problems) continue;
    const lead = index === 0 && isHeader(kind);
    const field = editorial ? documents.blogBody : documents.pageSections;
    trace.push({ instance, kind, target: lead ? `${documents.hero}[0]` : `${field}[${body.length}]` });
    if (lead) hero = section;
    else body.push(section);
  }
  return { hero, body, trace };
}

const systemFields = new Set(['_id', '_rev', '_createdAt', '_updatedAt', '_system', 'massicSource']);

/** Hash of a document's editable content. It matches `massicSource.contentHash` until an editor changes it. */
export function documentContentHash(document: Data) {
  return contentHash(Object.fromEntries(Object.entries(document).filter(([name]) => !systemFields.has(name))));
}

export function prepareMassicDraft(source: unknown, options: ConvertOptions): ConvertResult {
  const artifact = readArtifact(source);
  const documents = { ...defaultDocuments, ...options.documents };
  const context: Context = {
    origin: artifact.siteUrl,
    assets: options.assets ?? {},
    problems: [],
    warnings: [],
    pendingMedia: new Map(),
  };
  const { hero, body, trace } = convertSections(artifact.sections, 'blog' in options.target, documents, context);
  const title = text(hero?.heading) || artifact.h1 || artifact.seoTitle;
  if (!title) context.problems.push('Missing a page title (hero heading, assembly.page.h1 or meta title)');

  let content: Data;
  if ('blog' in options.target) {
    const slug = options.target.blog.replace(/^\/blog\//, '').replace(/\/$/, '');
    const date = options.target.date ?? text(hero?.date);
    const excerpt = artifact.seoDescription ?? (text(hero?.summary ?? hero?.description) || undefined);
    if (!blogSlug(slug)) context.problems.push(`"${slug}" is not a valid blog slug`);
    if (!date || !Number.isFinite(Date.parse(date))) context.problems.push('A blog post needs a publication date');
    if (!excerpt) context.problems.push('A blog post needs a meta description or hero summary for its excerpt');
    if (!body.length) context.problems.push('A blog post needs an article body');
    content = {
      _id: `drafts.${documents.blog}-${key(`${artifact.pageId}:${slug}`)}`,
      _type: documents.blog,
      ...options.defaults?.blog,
      [documents.blogSlug]: { _type: 'slug', current: slug },
      excerpt: excerpt?.slice(0, 280),
      author: text(hero?.author) || undefined,
      publishDate: date && Number.isFinite(Date.parse(date)) ? new Date(date).toISOString() : undefined,
      [documents.blogBody]: body,
    };
  } else {
    const path = normalizePublishingPath(options.target.page);
    if (!path)
      context.problems.push(`"${options.target.page}" is not a valid full path such as / or /services/example/`);
    else if (options.isReservedPath?.(path)) context.problems.push(`${path} is already served by the site`);
    if (!body.length && !hero) context.problems.push('A page needs at least one section');
    content = {
      _id: `drafts.${documents.page}-${key(`${artifact.pageId}:${path}`)}`,
      _type: documents.page,
      ...options.defaults?.page,
      [documents.pagePath]: path,
      [documents.pageSections]: body,
    };
  }
  if (context.problems.length) throw new MassicConversionError(context.problems);

  const document: Data = JSON.parse(
    JSON.stringify({
      ...content,
      title,
      seoTitle: artifact.seoTitle,
      seoDescription: artifact.seoDescription,
      ...(hero && { [documents.hero]: [hero] }),
    })
  );
  const massicSource: MassicSource = {
    _type: 'massicSource',
    pageId: artifact.pageId,
    registryVersion,
    contentHash: documentContentHash(document),
    importedAt: (options.now ?? new Date()).toISOString(),
  };
  return {
    draft: { ...document, massicSource } as MassicDraft,
    trace,
    warnings: context.warnings,
    pendingMedia: [...context.pendingMedia].map(([url, kind]) => ({ url, kind })),
  };
}
