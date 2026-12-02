import type { APIRoute } from 'astro';
import { getMassicPublishingCapability } from '../publishing.ts';

export const prerender = false;

export const GET: APIRoute = async ({ url }) => {
  const headers = { 'Cache-Control': 'no-store' };
  try {
    const info = await getMassicPublishingCapability(url.searchParams.get('path'));
    return info ? Response.json(info, { headers }) : new Response(null, { status: 404, headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
};
