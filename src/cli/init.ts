import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { findFirst, packageName, read, runChanges, walk, writeChange, type Change } from './files.ts';

const log = (line: string) => console.log(line);
const astroConfigs = ['astro.config.ts', 'astro.config.mts', 'astro.config.mjs', 'astro.config.js'];
const studioConfigs = ['sanity.config.ts', 'sanity.config.js', 'studio/sanity.config.ts', 'studio/sanity.config.js'];

const siteConfig = `// Connects this site to @massic/sections. Loaded by Astro and by the \`massic\` CLI (plain Node),
// so keep imports to plain .ts/.js files (no .astro, no ~ aliases).
import { defineMassicConfig } from '${packageName}/core';

const env: Record<string, string | undefined> =
  (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env ?? process.env;

export default defineMassicConfig({
  sanity: { projectId: env.SANITY_PROJECT_ID ?? env.PUBLIC_SANITY_PROJECT_ID ?? '', dataset: env.SANITY_DATASET || 'production' },
  render: {
    surfaces: 'alternate',
    align: 'start',
    formFallback: { label: 'Contact us', href: '/contact/' },
  },
});
`;

const templateSnippet = `
Next, render Massic content in the page and blog templates (they differ per site, so this step is manual):

  ---
  import { MassicBody, MassicSection } from '${packageName}/astro';
  const hero = page.massicHero?.[0];
  ---
  {hero ? <MassicSection section={hero} headingLevel={1} /> : <YourHero />}
  <MassicBody blocks={page.sections} fallback={YourSections} />

Then run: npx massic doctor`;

function addImport(source: string, line: string) {
  const imports = [...source.matchAll(/^import[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm)];
  const last = imports.at(-1);
  if (!last) return `${line}\n${source}`;
  const end = (last.index ?? 0) + last[0].length;
  return `${source.slice(0, end)}\n${line}${source.slice(end)}`;
}

function astroChange(root: string, preset: string): Change | string {
  const file = findFirst(root, astroConfigs);
  if (!file) return 'No astro.config.* found. Is this the site root?';
  const source = read(file);
  if (source.includes(`${packageName}/integration`)) return `${file}: integration already added`;
  if (!/integrations:\s*\[/.test(source))
    return `${file}: add \`massic({ preset: '${preset}' })\` to integrations by hand`;
  const call = preset === 'astrowind' ? 'massic()' : `massic({ preset: '${preset}' })`;
  const next = addImport(source, `import massic from '${packageName}/integration';`).replace(
    /integrations:\s*\[/,
    (match) => `${match}\n    ${call},`
  );
  return writeChange(file, next, `add ${call} integration`);
}

function studioChange(root: string): Change | string {
  const studioFiles = [
    ...walk(join(root, 'studio'), ['.ts', '.js', '.tsx']),
    ...studioConfigs.map((name) => join(root, name)),
  ];
  if (studioFiles.some((file) => /massicPlugin|massicSchemaTypes|@massic\/sections\/sanity/.test(read(file)))) {
    return 'Studio: Massic section types already registered';
  }
  const file = findFirst(root, studioConfigs);
  if (!file)
    return `No sanity.config.* found. Add \`massicPlugin()\` from '${packageName}/sanity' to your Studio plugins.`;
  const source = read(file);
  if (!/plugins:\s*\[/.test(source)) return `${file}: add \`massicPlugin()\` to plugins by hand`;
  const next = addImport(source, `import { massicPlugin } from '${packageName}/sanity';`).replace(
    /plugins:\s*\[/,
    (match) => `${match}massicPlugin(), `
  );
  return writeChange(file, next, 'register Massic section types (massicPlugin)');
}

function fileChanges(root: string): Change[] {
  const changes: Change[] = [];
  const config = join(root, 'src/massic.config.ts');
  if (!findFirst(root, ['src/massic.config.ts', 'src/massic.config.mjs', 'src/massic.config.js'])) {
    changes.push(writeChange(config, siteConfig, 'create the site config'));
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
  if (existsSync(join(root, 'studio/package.json')) && !read(join(root, 'studio/package.json')).includes(packageName)) {
    log(`\nThe Studio is a separate package: also run \`npm i ${packageName} --prefix studio\`.`);
  }
  log(templateSnippet);
}
