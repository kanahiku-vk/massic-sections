import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import type { ChangeSet } from '../changeset.ts';
import type { StudioProject } from '../detect/project.ts';
import type { Finding } from '../models.ts';

const workflow = '.github/workflows/massic-updates.yml';

export function configureAutoUpdates(changes: ChangeSet, studio: StudioProject | null): Finding[] {
  const guide = 'https://github.com/kanahiku-vk/massic-sections#automatic-client-updates';
  const incomplete = (message: string): Finding[] => [{ level: 'blocker', message, fix: guide }];
  let root: string;
  try {
    root = execFileSync('git', ['rev-parse', '--show-toplevel'], {
      cwd: changes.root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return incomplete('Initialize the Git repository before configuring automatic updates.');
  }
  if (resolve(root) !== changes.root) return incomplete('Automatic updates must be configured at the site Git root.');
  if (
    !studio ||
    studio.dir !== studio.packageDir ||
    !/^[\w-]+(?:\/[\w-]+)*$/.test(studio.dir) ||
    !changes.exists('package-lock.json') ||
    !changes.exists(join(studio.dir, 'package-lock.json'))
  )
    return incomplete('Automatic updates require separate npm lockfiles for Astro and Studio in the same repository.');

  const findings: Finding[] = [];
  const existingWorkflow = changes.read(workflow);
  if (
    existingWorkflow &&
    !existingWorkflow.includes('kanahiku-vk/massic-sections/.github/workflows/massic-consumer.yml@')
  )
    findings.push(...incomplete(`Connect the shared Massic workflow from the existing ${workflow}.`));
  if (findings.length) return findings;

  if (!existingWorkflow) changes.write(workflow, consumerWorkflow(studio.dir), 'build and deploy Massic updates');
  return findings;
}

function consumerWorkflow(studioDir: string) {
  return `name: Massic updates

on:
  pull_request:
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: read
  statuses: read

jobs:
  massic:
    uses: kanahiku-vk/massic-sections/.github/workflows/massic-consumer.yml@main
    with:
      studio: ${studioDir}
      site-url: \${{ vars.MASSIC_SITE_URL }}
      smoke-path: \${{ vars.MASSIC_SMOKE_PATH }}
      sanity-project: \${{ vars.SANITY_STUDIO_PROJECT_ID }}
      sanity-dataset: \${{ vars.SANITY_STUDIO_DATASET }}
      studio-host: \${{ vars.SANITY_STUDIO_HOSTNAME }}
      vercel-project: \${{ vars.MASSIC_VERCEL_PROJECT }}
    secrets:
      studio-token: \${{ secrets.SANITY_AUTH_TOKEN }}
`;
}
