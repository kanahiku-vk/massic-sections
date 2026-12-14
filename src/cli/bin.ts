#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const usage = `massic <command>

Setup
  init     Wire this Astro + Sanity site for Massic publishing (applies changes, then runs doctor)
             --dry-run                 Show the diff without writing
             --layout <file>           Site layout for Massic pages (asked when ambiguous)
             --studio <dir>            Studio directory (asked when several exist)
             --workspace <name>        Studio workspace Massic publishes into
             --preset astrowind|none   Theme preset (detected)
             --edge-middleware off|keep  Vercel edgeMiddleware (off is required for publishing)
             --yes                     Accept recommended answers; never prompt
             --skip-install            Do not install the Studio dependency
             --auto-updates            Scaffold automatic Massic rollout workflow for GitHub + npm
           Exit codes: 0 ready, 1 error, 2 needs an answer (pass the named flag), 3 setup incomplete
  doctor   [--site <url>] [--bypass <secret>] [--limit n] [--json]
           Check the setup; --site checks every sitemap URL of a deployed site (--bypass or
           VERCEL_AUTOMATION_BYPASS_SECRET for protected Vercel previews)
  eject    [--write]                              Copy the library into src/massic-sections and drop the dependency

Content
  check    <artifact.json> (--page /path/ | --blog slug [--date YYYY-MM-DD]) [--json]
  publish  <artifact.json> (--page /path/ | --blog slug) --dataset <name> [--dry-run] [--force]

Options
  --config <file>   Site config (default: src/massic.config.ts)
  --root <dir>      Site root (default: current directory)`;

const [command, ...args] = process.argv.slice(2);
const needsConfig = ['check', 'publish', 'doctor', 'init'].includes(command);
const features = process.features as { typescript?: string | false };

if (existsSync('.env')) process.loadEnvFile?.('.env');

if (needsConfig && !features.typescript && !process.execArgv.includes('--experimental-strip-types')) {
  // The site config is TypeScript; older Node 22 releases only strip types behind a flag.
  const script = fileURLToPath(import.meta.url);
  const result = spawnSync(
    process.execPath,
    ['--experimental-strip-types', '--no-warnings', script, command, ...args],
    {
      stdio: 'inherit',
    }
  );
  process.exit(result.status ?? 1);
}

async function main() {
  switch (command) {
    case 'init':
      return (await import('./init.ts')).runInit(args);
    case 'doctor':
      return (await import('./doctor.ts')).runDoctor(args);
    case 'eject':
      return (await import('./eject.ts')).runEject(args);
    case 'check':
    case 'publish':
      return (await import('./index.ts')).runMassicCli([command, ...args]);
    default:
      console.log(usage);
      if (command && command !== 'help' && command !== '--help') process.exitCode = 1;
  }
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
