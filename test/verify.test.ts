// Library self-check: `npm test`.
// Converts every fixture, checks the catalog against Studio and the layouts, and renders every section.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { after, before, describe, test } from 'node:test';
import { catalog, isHeader, layoutModes, sectionIds, sectionType } from '../src/core/catalog.ts';
import {
  documentContentHash,
  MassicConversionError,
  prepareMassicDraft,
  type DraftTarget,
} from '../src/core/convert.ts';
import { collectHeadings } from '../src/core/headings.ts';
import { blogMeta, readingMinutes } from '../src/astro/blogMeta.ts';
import { MS_VARIABLE_NAMES, msVariablesToCss, msVariablesToStyle } from '../src/core/tokens.ts';
import { massicHeroField, massicSchemaTypes } from '../src/sanity/schemas.ts';

const library = fileURLToPath(new URL('../src/', import.meta.url));
const fixture = (name: string) => JSON.parse(readFileSync(`${library}fixtures/${name}.json`, 'utf8'));
const targets: Record<string, DraftTarget> = {
  'all-sections': { page: '/massic-all-sections/' },
  'service-area-riverside': { page: '/service-areas/riverside/' },
  'location-downtown': { page: '/locations/downtown-office/' },
  'editorial-water-heaters': { blog: 'water-heater-guide', date: '2026-11-26' },
};
const fixtures = readdirSync(`${library}fixtures`).map((file) => file.replace(/\.json$/, ''));
const now = new Date('2026-11-30T00:00:00Z');
const convert = (name: string) => prepareMassicDraft(fixture(name), { target: targets[name], now });

describe('fixtures convert', () => {
  test('every fixture has a target', () => assert.deepEqual(fixtures.sort(), Object.keys(targets).sort()));
  for (const name of Object.keys(targets)) {
    test(name, () => {
      const source = fixture(name);
      const { draft, trace } = convert(name);
      assert.equal(trace.length, source.assembly.sections.length);
      assert.equal(draft.massicSource.contentHash, documentContentHash(draft));
      assert.equal(convert(name).draft._id, draft._id, 'draft IDs are deterministic');
      assert.ok(!JSON.stringify(draft).includes('"blank"'), 'links carry no unknown Studio field');
    });
  }
  test('placeholder and unuploaded media become warnings', () => {
    const { warnings, pendingMedia } = convert('all-sections');
    assert.ok(warnings.some((line) => line.includes('Massic has no image yet')));
    assert.deepEqual(pendingMedia, [{ url: 'https://example.com/images/sample.jpg', kind: 'image' }]);
  });
  test('an uploaded asset becomes a Sanity reference', () => {
    const assets = { 'https://example.com/images/sample.jpg': 'image-abc123-800x600-jpg' };
    const { draft, pendingMedia } = prepareMassicDraft(fixture('all-sections'), {
      ...targetOf('all-sections'),
      assets,
    });
    assert.equal(pendingMedia.length, 0);
    assert.ok(JSON.stringify(draft).includes('"_ref":"image-abc123-800x600-jpg"'));
  });
  test('an editor change no longer matches the import hash', () => {
    const { draft } = convert('service-area-riverside');
    assert.notEqual(documentContentHash({ ...draft, title: 'Edited' }), draft.massicSource.contentHash);
  });
  test('every problem is reported at once', () => {
    const source = fixture('location-downtown');
    source.assembly.sections[1].fields.unknown_field = 'x';
    source.assembly.sections[2].registry_id = 'text.unknown';
    const error = captureError(() =>
      prepareMassicDraft(source, { target: { page: '/blog/' }, isReservedPath: () => true })
    );
    assert.ok(error instanceof MassicConversionError);
    assert.equal(error.problems.length, 3, error.message);
  });
});

describe('catalog coverage', () => {
  const studioTypes = new Map(massicSchemaTypes.map((type) => [type.name, type]));
  for (const id of sectionIds) {
    test(id, () => {
      const [layout, mode] = catalog[id].render;
      assert.ok((layoutModes[layout] as readonly string[]).includes(mode));
      const type = studioTypes.get(sectionType(id)) as { fields: { name: string }[] } | undefined;
      assert.ok(type, 'has a Studio type');
      const names = type.fields.map((field) => field.name);
      for (const field of Object.keys(catalog[id].fields)) assert.ok(names.includes(field), `Studio field ${field}`);
    });
  }
  test('the hero field accepts every hero and header', () => {
    const accepted = massicHeroField.of.map((member) => member.type);
    assert.deepEqual(accepted, sectionIds.filter(isHeader).map(sectionType));
  });
});

describe('blog post header', () => {
  const span = (text: string) => ({ _type: 'span', text });
  const paragraph = (text: string) => ({ _type: 'block', children: [span(text)] });
  test('reading time counts words in every span, at about 200 a minute, and is at least one minute', () => {
    const words = (count: number) => [
      { _type: 'massic_text_rich', body: Array.from({ length: count }, () => paragraph('word')) },
    ];
    assert.equal(readingMinutes(words(1)), 1);
    assert.equal(readingMinutes(words(450)), 2);
    assert.equal(readingMinutes(words(1000)), 5);
    assert.equal(readingMinutes([]), 1);
  });
  test('a date shows in UTC so it never shifts a day, and an invalid date is left out', () => {
    const meta = blogMeta({ title: 'Post', publishDate: '2026-12-03T00:00:00.000Z', sections: [] } as never);
    assert.equal(meta.dateLabel, 'Dec 3, 2026');
    assert.equal(meta.date, '2026-12-03T00:00:00.000Z');
    const invalid = blogMeta({ title: 'Post', publishDate: 'not a date', sections: [] } as never);
    assert.equal(invalid.date, undefined);
    assert.equal(invalid.dateLabel, undefined);
  });
  test('author and excerpt are trimmed and blank values are left out', () => {
    const meta = blogMeta({ title: 'Post', author: '  Ana  ', excerpt: '  Summary.  ', sections: [] } as never);
    assert.equal(meta.author, 'Ana');
    assert.equal(meta.excerpt, 'Summary.');
    const blank = blogMeta({ title: 'Post', author: '   ', excerpt: '', sections: [] } as never);
    assert.equal(blank.author, undefined);
    assert.equal(blank.excerpt, undefined);
  });
});

describe('sections render', () => {
  let close = async () => {};
  let render: (section: unknown, props?: Record<string, unknown>) => Promise<string>;
  before(async () => ({ render, close } = await createRenderer()));
  after(() => close());
  test('a row label repeated as the first cell is shown once', async () => {
    const table = (convert('editorial-water-heaters').draft.body as { _type: string }[]).find(
      (section) => section._type === 'massic_data_comparison_table'
    );
    const html = await render(table);
    assert.match(html, /<th scope="row">Tank<\/th><td>8 to 12 years<\/td>/);
    assert.doesNotMatch(html, /<thead><tr><td>/);
  });
  for (const name of Object.keys(targets)) {
    test(name, async () => {
      const { draft } = convert(name);
      const sections = [...((draft.massicHero as unknown[]) ?? []), ...((draft.sections ?? draft.body) as unknown[])];
      const headingIds = new Map(collectHeadings(sections).map(({ key, id }) => [key, id]));
      for (const section of sections as { _type: string; _key: string; heading?: string }[]) {
        const html = await render(section, { headingIds, headingId: headingIds.get(section._key) });
        assert.match(html, new RegExp(`data-massic-section="${section._type}"`), section._type);
        if (section.heading) assert.ok(html.includes(escapeHtml(section.heading)), `${section._type} heading`);
        assert.doesNotMatch(html, /<(ul|ol|dl|p|h2|h3)[^>]*>\s*<\/\1>/, `${section._type} has an empty element`);
      }
    });
  }
  test('dark surface renders data-surface="dark"', async () => {
    const first = (convert('service-area-riverside').draft.sections as { _type: string }[])[0];
    const html = await render(first, { surface: 'dark' });
    assert.match(html, /data-surface="dark"/);
  });
});

describe('brand-v3 design tokens', () => {
  test('every brand-v3 --ms-* variable is read by massic.css', () => {
    const css = readFileSync(`${library}styles/massic.css`, 'utf8');
    assert.equal(MS_VARIABLE_NAMES.length, 72);
    for (const name of MS_VARIABLE_NAMES) {
      assert.ok(css.includes(`var(${name},`), `massic.css should read ${name}`);
    }
  });
  test('msVariablesToCss and msVariablesToStyle serialize brand-v3 variables', () => {
    const sample = {
      '--ms-primary-400': '#1C649E',
      '--ms-heading-font': 'Funnel Display',
      '--ms-duration-base': '200ms',
      ignored: 'nope',
    };
    const css = msVariablesToCss(sample);
    assert.match(css, /^:root \{/);
    assert.ok(css.includes('  --ms-primary-400: #1C649E;'));
    assert.ok(css.includes('  --ms-heading-font: Funnel Display;'));
    assert.ok(!css.includes('ignored'));
    assert.equal(
      msVariablesToStyle(sample),
      '--ms-primary-400: #1C649E; --ms-heading-font: Funnel Display; --ms-duration-base: 200ms'
    );
  });
});

function targetOf(name: string) {
  return { target: targets[name], now };
}

function captureError(run: () => unknown) {
  try {
    run();
  } catch (error) {
    return error;
  }
  assert.fail('expected an error');
}

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

async function createRenderer() {
  const { createServer } = await import('vite');
  const { getViteConfig } = await import('astro/config');
  const { default: massic } = await import('../src/integration/index.ts');
  const config = await getViteConfig(
    { server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error' },
    { integrations: [massic({ preset: 'none', guide: false })], devToolbar: { enabled: false }, logLevel: 'error' }
  )({ command: 'serve', mode: 'development' });
  const server = await createServer({ ...config, configFile: false });
  const { experimental_AstroContainer } = await server.ssrLoadModule('astro/container');
  const { default: MassicSection } = await server.ssrLoadModule(`${library}astro/MassicSection.astro`);
  const container = await experimental_AstroContainer.create();
  return {
    render: (section: unknown, props: Record<string, unknown> = {}) =>
      container.renderToString(MassicSection, { props: { section, ...props } }) as Promise<string>,
    // Astro boots its dev app in the background; closing before that finishes logs a spurious error.
    close: async () => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await server.close();
    },
  };
}
