import { createClient, type SanityClient } from '@sanity/client';

export type Target = { projectId: string; dataset: string };

/** Reads the project from the environment. The dataset is always chosen explicitly on the command line. */
export function sanityTarget(dataset: string | undefined, fallbackProjectId?: string): Target {
  const projectId = process.env.SANITY_PROJECT_ID || fallbackProjectId;
  if (!projectId) throw new Error('Set SANITY_PROJECT_ID (run with --env-file=.env)');
  if (!dataset || !/^[a-z0-9_-]+$/.test(dataset)) throw new Error('Pass --dataset <name>, for example --dataset test');
  return { projectId, dataset };
}

export function writeClient(target: Target): SanityClient {
  const token = process.env.SANITY_API_WRITE_TOKEN;
  if (!token) throw new Error('Set SANITY_API_WRITE_TOKEN to an Editor token for this project (never commit it)');
  return createClient({ ...target, token, apiVersion: '2025-02-19', useCdn: false, perspective: 'raw' });
}
