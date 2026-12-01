#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const usage = `massic <command>

Setup
  init     [--write] [--preset astrowind|none]   Wire the package into this Astro + Sanity site
  doctor                                          Check the setup (exit 1 on errors)
  eject    [--write]                              Copy the library into src/massic-sections and drop the dependency

Content
  check    <artifact.json> (--page /path/ | --blog slug [--date YYYY-MM-DD]) [--json]
  publish  <artifact.json> (--page /path/ | --blog slug) --dataset <name> [--dry-run] [--force]

Options
  --config <file>   Site config (default: src/massic.config.ts)
  --root <dir>      Site root (default: current directory)`;

const [command, ...args] = process.argv.slice(2);
const needsConfig = ['check', 'publish', 'doctor'].includes(command);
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
