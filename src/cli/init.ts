import { existsSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { rendersMassicPages, rootCatchAll } from '../integration/routes.ts';
import { findFirst, packageName, read, runChanges, walk, writeChange, type Change } from './files.ts';

const log = (line: string) => console.log(line);
const astroConfigs = ['astro.config.ts', 'astro.config.mts', 'astro.config.mjs', 'astro.config.js'];
const studioConfigs = ['studio/sanity.config.ts', 'studio/sanity.config.js', 'sanity.config.ts', 'sanity.config.js'];
const layouts = ['src/layouts/PageLayout.astro', 'src/layouts/Layout.astro', 'src/layouts/BaseLayout.astro'];
const blogTemplates = [
  'src/pages/blog/[slug]/index.astro',
  'src/pages/blog/[slug].astro',
  'src/pages/blog/[...slug].astro',
];

const siteConfig = `// Connects this site to @massic/sections. Loaded by Astro and by the \`massic\` CLI (plain Node),
// so keep imports to plain .ts/.js files (no .astro, no ~ aliases).
import { defineMassicConfig } from '${packageName}/core';

const env: Record<string, string | undefined> =
  (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env ?? process.env;

export default defineMassicConfig({
  sanity: {
    projectId: env.SANITY_PROJECT_ID ?? env.PUBLIC_SANITY_PROJECT_ID ?? '',
    dataset: env.SANITY_DATASET || 'production',
    token: env.SANITY_API_TOKEN || undefined,
  },
  render: { formFallback: { label: 'Contact us', href: '/contact/' } },
});
`;

function addImport(source: string, line: string) {
  const imports = [...source.matchAll(/^import[\s\S]*?from\s+['"][^'"]+['"];?[ \t]*$/gm)];
  const last = imports.at(-1);
  if (!last) return `${line}\n${source}`;
  const end = (last.index ?? 0) + last[0].length;
  return `${source.slice(0, end)}\n${line}${source.slice(end)}`;
}

function astroChange(root: string, preset: string): Change | string {
  const file = findFirst(root, astroConfigs);
  if (!file) return 'No astro.config.* found. Is this the site root?';
  const source = read(file);
  if (source.includes(`${packageName}/integration`)) return `${relative(root, file)}: integration already added`;
  if (!/integrations:\s*\[/.test(source))
    return `${relative(root, file)}: add \`massic({ layout: './src/layouts/PageLayout.astro' })\` to integrations by hand`;
  const layout = findFirst(root, layouts);
  const settings = [
    layout && `layout: './${relative(root, layout).replaceAll('\\', '/')}'`,
    preset !== 'astrowind' && `preset: '${preset}'`,
  ].filter(Boolean);
  const call = settings.length ? `massic({ ${settings.join(', ')} })` : 'massic()';
  const next = addImport(source, `import massic from '${packageName}/integration';`).replace(
    /integrations:\s*\[/,
    (match) => `${match}\n    ${call},`
  );
  return writeChange(file, next, `add ${call}${layout ? ' (serves Massic pages in this layout)' : ''}`);
}

function studioChange(root: string): Change | string {
  const file = findFirst(root, studioConfigs);
  if (!file) return `No sanity.config.* found. Wrap the Studio schema: types: withMassicSchema(schemaTypes).`;
  const name = relative(root, file);
  const studioSource = walk(join(root, 'studio'), ['.ts', '.js', '.tsx']).map(read).join('\n') + read(file);
  if (studioSource.includes('withMassicSchema')) return `${name}: Studio schema already includes Massic`;
  if (/massicPlugin|massicSchemaTypes/.test(studioSource))
    return `${name}: Massic types are registered by hand; switch to types: withMassicSchema(schemaTypes) to add the page document and blog fields`;
  const source = read(file);
  const match = /(schema:\s*\{[^}]*?types:\s*)([A-Za-z_$][\w$]*)/.exec(source);
  if (!match) return `${name}: wrap the schema types by hand: types: withMassicSchema(schemaTypes)`;
  const next = addImport(
    source.replace(match[0], `${match[1]}withMassicSchema(${match[2]})`),
    `import { withMassicSchema } from '${packageName}/sanity';`
  );
  return writeChange(file, next, 'add Massic section types, the Massic page document and blog fields');
}

function fileChanges(root: string): Change[] {
  const changes: Change[] = [];
  if (!findFirst(root, ['src/massic.config.ts', 'src/massic.config.mjs', 'src/massic.config.js'])) {
    changes.push(writeChange(join(root, 'src/massic.config.ts'), siteConfig, 'create the site config'));
  }
  const example = join(root, '.env.example');
  const env = read(example);
  if (!env.includes('SANITY_API_WRITE_TOKEN')) {
    const line = '# Editor token for `massic publish`. Never commit a real value.\nSANITY_API_WRITE_TOKEN=\n';
    changes.push(
      writeChange(example, `${env}${env && !env.endsWith('\n') ? '\n' : ''}${line}`, 'document SANITY_API_WRITE_TOKEN')
    );
  }
  const manifest = join(root, 'package.json');
  const pkg = read(manifest);
  if (pkg && !pkg.includes('massic doctor')) {
    const parsed = JSON.parse(pkg);
    parsed.scripts = { ...parsed.scripts, 'check:massic': 'massic doctor' };
    changes.push(writeChange(manifest, `${JSON.stringify(parsed, null, 2)}\n`, 'add the check:massic script'));
  }
  return changes;
}

/** Template edits init cannot make safely: printed only when they are still missing. */
export function manualSteps(root: string): string[] {
  const steps: string[] = [];
  const catchAll = rootCatchAll(join(root, 'src/pages'));
  if (catchAll && !rendersMassicPages(read(join(root, 'src/pages', catchAll))))
    steps.push(
      `src/pages/${catchAll} answers every path, so the built-in Massic page route is off. Render the page there:\n` +
        `    import { MassicPage, getMassicPage } from '${packageName}/astro';  →  const page = await getMassicPage(Astro.url.pathname);  →  <MassicPage page={page} />`
    );
  const blog = findFirst(root, blogTemplates);
  if (blog && !/MassicSection|MassicBody/.test(read(blog)))
    steps.push(
      `Blog posts (${relative(root, blog)} and its query):\n` +
        `    query:    add \${massicBlogFields} to the post projection (import { massicBlogFields } from '${packageName}/core')\n` +
        `    hero:     {post.massicHero?.[0] ? <MassicSection section={post.massicHero[0]} headingLevel={1} article /> : <YourTitle />}\n` +
        `    body:     render blocks where isMassicSection(block) with <MassicSection section={block} article />`
    );
  const structure = findFirst(root, ['studio/structure.ts', 'studio/structure.js', 'studio/deskStructure.ts']);
  if (structure && /S\.list\(/.test(read(structure)) && !read(structure).includes("'sitePage'"))
    steps.push(
      `Studio sidebar (${relative(root, structure)}) lists documents by hand. Add: S.documentTypeListItem('sitePage').title('Massic pages'),`
    );
  const files = walk(join(root, 'src'), ['.ts', '.astro']);
  const sitemap = files.find((file) => /sitemap/i.test(file));
  if (sitemap && !files.some((file) => read(file).includes('getMassicPagePaths')))
    steps.push(
      `Sitemap (${relative(root, sitemap)}): add Massic pages with getMassicPagePaths() from '${packageName}/astro'.`
    );
  return steps;
}

export function runInit(args: string[]) {
  const { values } = parseArgs({
    args,
    options: { write: { type: 'boolean' }, preset: { type: 'string' }, root: { type: 'string' } },
  });
  const root = resolve(values.root ?? '.');
  const preset = values.preset ?? 'astrowind';
  if (!['astrowind', 'none'].includes(preset)) throw new Error('--preset must be astrowind or none');
  if (!existsSync(join(root, 'node_modules', packageName)))
    log(`note: ${packageName} is not installed here yet (npm i ${packageName})`);
  const planned = [astroChange(root, preset), studioChange(root), ...fileChanges(root)];
  for (const note of planned.filter((entry): entry is string => typeof entry === 'string')) log(`- ${note}`);
  runChanges(
    root,
    planned.filter((entry): entry is Change => typeof entry !== 'string'),
    Boolean(values.write),
    log
  );
  if (existsSync(join(root, 'studio/package.json')) && !read(join(root, 'studio/package.json')).includes(packageName))
    log(`\nThe Studio is a separate package: also run \`npm i ${packageName} --prefix studio\`.`);
  const steps = manualSteps(root);
  if (steps.length) log(`\nStill to do by hand:\n${steps.map((step) => `- ${step}`).join('\n')}`);
  log(
    '\nFor Web V2 publishing, configure the Studio and register any replaceable native URLs with nativePages. See the package README.'
  );
  log('\nThen run: npx massic doctor');
}
