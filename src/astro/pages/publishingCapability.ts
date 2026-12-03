import type { APIRoute } from 'astro';
import { getMassicPublishingCapabilities, getMassicPublishingCapability } from '../publishing.ts';

export const prerender = false;

const headers = { 'Cache-Control': 'no-store' };

export const GET: APIRoute = async ({ url }) => {
  try {
    const info = await getMassicPublishingCapability(url.searchParams.get('path'));
    return info ? Response.json(info, { headers }) : new Response(null, { status: 404, headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
};

/** Batch rules: `{ "paths": ["/", "/services/"] }`, at most `getMassicPublishingCapabilities.limit` paths. Read-only. */
export const POST: APIRoute = async ({ request }) => {
  const length = Number(request.headers.get('content-length') ?? 0);
  if (!/^application\/json\b/i.test(request.headers.get('content-type') ?? '') || length > 64_000) {
    return new Response(null, { status: 415, headers });
  }
  let paths: unknown;
  try {
    const text = await request.text();
    if (text.length > 64_000) return new Response(null, { status: 413, headers });
    paths = (JSON.parse(text) as { paths?: unknown }).paths;
  } catch {
    return new Response(null, { status: 400, headers });
  }
  if (
    !Array.isArray(paths) ||
    !paths.length ||
    paths.length > getMassicPublishingCapabilities.limit ||
    !paths.every((path) => typeof path === 'string' && path.length <= 256)
  ) {
    return new Response(null, { status: 400, headers });
  }
  try {
    const info = await getMassicPublishingCapabilities([...new Set(paths as string[])]);
    return info ? Response.json(info, { headers }) : new Response(null, { status: 404, headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
};
