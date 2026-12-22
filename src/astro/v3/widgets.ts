import { formWidgets } from '../../core/config.ts';
import { object, safeHref, text, webUrl, type Data, type RenderOptions } from '../types.ts';

function locationMap(fields: Data, options?: RenderOptions) {
  // Only the reviewed snapshot authorizes a pin, never the generated address or contact details.
  const snapshot = object(fields.mapLocation);
  const address = text(snapshot.address);
  if (!address) return;
  const name = text(snapshot.name);
  const id = text(snapshot.googlePlaceId);
  const googlePlaceId = /^[A-Za-z0-9_-]+$/.test(id) ? id : undefined;
  const location = { address, ...(name && { name }), ...(googlePlaceId && { googlePlaceId }) };
  const gate = options?.widgetResolvers?.location_map;
  const embed = gate ? gate(location) : true;
  const directions = new URL('https://www.google.com/maps/dir/');
  directions.searchParams.set('api', '1');
  directions.searchParams.set('destination', address);
  if (googlePlaceId) directions.searchParams.set('destination_place_id', googlePlaceId);
  const map = new URL('https://maps.google.com/maps');
  const q = googlePlaceId && name ? `${name}, ${address}` : address;
  map.search = new URLSearchParams({ q, t: 'm', z: '15', output: 'embed', iwloc: 'near' }).toString();
  return {
    link: { href: directions.href, label: 'Get directions' },
    embed: embed ? map.href : undefined,
    title: `Location map: ${name || address}`,
    google: true,
  };
}

function approvedEmbed(href: string, options?: RenderOptions) {
  const src = webUrl(href);
  const providers = options?.embedProviders;
  if (!src || !providers) return;
  const url = new URL(src);
  if (url.protocol !== 'https:' || url.port || !Object.hasOwn(providers, url.hostname)) return;
  const embed = webUrl(providers[url.hostname]?.(url));
  return embed?.startsWith('https:') ? embed : undefined;
}

export function resolveWidget(value: unknown, fields: Data, options?: RenderOptions) {
  if (value === 'location_map') return locationMap(fields, options);
  const form = formWidgets.find((kind) => kind === value);
  const kind = form ?? (value === 'booking_tool' || value === 'service_area_map' ? value : undefined);
  if (!kind) return;
  const link = options?.widgetResolvers?.[kind]?.(fields);
  if (link && safeHref(link.href) && text(link.label)) {
    return { link, embed: approvedEmbed(link.href, options), title: link.label, google: false };
  }
  if (form) return { Form: options?.formComponent, link: options?.formFallback };
}
