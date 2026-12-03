import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { defineMassicConfig, type MassicConfig } from '../core/config.ts';
import { prepareMassicDraft, type ConvertResult, type DraftTarget } from '../core/convert.ts';
import { uploadMedia } from './assets.ts';
import { sanityTarget, writeClient } from './client.ts';
import { routesFile, servedBySite } from '../integration/routes.ts';
import { findFirst } from './files.ts';
import { writeDraft } from './publish.ts';
import { resolveSource } from './source.ts';

const usage = `Usage:
  massic check   <artifact.json> (--page /path/ | --blog slug [--date YYYY-MM-DD]) [--json]
  massic publish <artifact.json> (--page /path/ | --blog slug [--date YYYY-MM-DD]) --dataset <name> [--dry-run] [--force]
Options:
  --config <file>  Site config (default: src/massic.config.ts)
  --root <dir>     Site root (default: current directory)`;

const log = (line: string) => console.error(line);

/** Site routes recorded by the integration on the last `astro dev` / `astro build`. */
function siteRoutes(root: string): { paths?: string[]; patterns?: string[] } | undefined {
  const file = resolve(root, routesFile);
  if (!existsSync(file)) return;
  return JSON.parse(readFileSync(file, 'utf8'));
}

export async function loadConfig(
  root: string,
  path?: string,
  { quiet = false }: { quiet?: boolean } = {}
): Promise<{ config: MassicConfig; file?: string }> {
  const file = path
    ? resolve(root, path)
    : findFirst(
        root,
        ['ts', 'mjs', 'js'].map((ext) => `src/massic.config.${ext}`)
      );
  if (path && !existsSync(file as string)) throw new Error(`Config not found: ${file}`);
  const loaded: MassicConfig = file
    ? await import(pathToFileURL(file).href).then((module) => module.default)
    : defineMassicConfig();
  const routes = siteRoutes(root);
  if (!routes && !quiet)
    log('note: no .astro/massic-routes.json yet; run `astro dev` or `astro build` once to record site routes');
  const isReservedPath = (route: string) =>
    loaded.isReservedPath(route) || Boolean(routes && servedBySite(routes, route));
  return { config: { ...loaded, isReservedPath }, file };
}

function readTarget(values: { page?: string; blog?: string; date?: string }): DraftTarget {
  if (Boolean(values.page) === Boolean(values.blog)) throw new Error('Pass exactly one of --page or --blog');
  return values.page ? { page: values.page } : { blog: values.blog as string, date: values.date };
}

function report(result: ConvertResult) {
  for (const entry of result.trace) log(`  ${entry.instance.padEnd(24)} ${entry.kind.padEnd(28)} → ${entry.target}`);
  for (const warning of result.warnings) log(`  warning: ${warning}`);
  log(`${result.draft._type} ${result.draft._id}: ${result.trace.length} sections, ${result.warnings.length} warnings`);
}

const convertOptions = (config: MassicConfig, target: DraftTarget) => ({
  target,
  documents: config.documents,
  isReservedPath: config.isReservedPath,
  defaults: config.defaults,
});

async function publish(source: unknown, target: DraftTarget, config: MassicConfig, flags: Record<string, unknown>) {
  const options = convertOptions(config, target);
  if (flags['dry-run']) {
    const result = prepareMassicDraft(source, options);
    report(result);
    console.log(JSON.stringify(result.draft));
    return;
  }
  const dataset = sanityTarget(String(flags.dataset ?? ''), config.sanity.projectId || undefined);
  log(`Writing a draft to project ${dataset.projectId}, dataset "${dataset.dataset}"`);
  const client = writeClient(dataset);
  const first = prepareMassicDraft(source, options);
  const assets = await uploadMedia(client, first.pendingMedia, log);
  const result = prepareMassicDraft(source, { ...options, assets });
  report(result);
  const { replaced, published } = await writeDraft(client, result.draft, config, Boolean(flags.force));
  log(
    `${replaced ? 'Replaced' : 'Created'} draft ${result.draft._id}${published ? ' (a published version exists)' : ''}.`
  );
  log('Review it in Studio and select Publish.');
}

export async function runMassicCli(args: string[]) {
  const { positionals, values } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      page: { type: 'string' },
      blog: { type: 'string' },
      date: { type: 'string' },
      dataset: { type: 'string' },
      config: { type: 'string' },
      root: { type: 'string' },
      'dry-run': { type: 'boolean' },
      force: { type: 'boolean' },
      json: { type: 'boolean' },
    },
  });
  const [command, input] = positionals;
  if (!['check', 'publish'].includes(command) || !input || positionals.length > 2) throw new Error(usage);
  const { config } = await loadConfig(resolve(values.root ?? '.'), values.config);
  const target = readTarget(values);
  const source = await resolveSource(input).load();
  if (command === 'publish') return publish(source, target, config, values);
  const result = prepareMassicDraft(source, convertOptions(config, target));
  report(result);
  if (values.json) console.log(JSON.stringify(result, null, 2));
}
