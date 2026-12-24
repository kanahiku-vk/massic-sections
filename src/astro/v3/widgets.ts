import { formWidgets, isManagedFormAction } from '../../core/config.ts';
import { object, safeHref, text, webUrl, type Data, type RenderOptions } from '../types.ts';
import { readManagedForm } from './managed-form.ts';

type Widget = {
  Form?: NonNullable<RenderOptions>['formComponent'];
  managedForm?: ReturnType<typeof readManagedForm>;
  action?: string;
  embed?: string;
  link?: { href: string; label: string };
  title?: string;
  google?: boolean;
  managed?: boolean;
  location?: { name?: string; address: string };
};

function publicHttps(value: unknown) {
  if (typeof value !== 'string' || !/^https:\/\//i.test(value.trim())) return;
  const href = webUrl(value);
  if (!href) return;
  const url = new URL(href);
  if (url.protocol === 'https:' && !url.username && !url.password && !url.port) return url;
}

function googleEmbed(value: unknown) {
  const url = publicHttps(value);
  if (url?.hostname === 'www.google.com' && /^\/maps\/embed\/?$/.test(url.pathname) && !url.searchParams.has('key'))
    return url.href;
}

function locationMap(snapshot: Data, options?: RenderOptions, managed = false) {
  // Only the reviewed snapshot authorizes a pin, never the generated address or contact details.
  const address = text(snapshot.address);
  const mapUrl = googleEmbed(snapshot.mapUrl);
  if (!address && !mapUrl) return;
  const name = text(snapshot.name);
  const id = text(snapshot.googlePlaceId);
  const placeIdPattern = managed ? /^(?!\d+$)[A-Za-z0-9_-]{1,255}$/ : /^[A-Za-z0-9_-]+$/;
  const googlePlaceId = placeIdPattern.test(id) ? id : undefined;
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
    link: address
      ? { href: directions.href, label: 'Get directions' }
      : mapUrl && !embed
        ? { href: mapUrl, label: 'Open map' }
        : undefined,
    embed: embed ? (mapUrl ?? map.href) : undefined,
    title: name || address ? `${managed ? 'Map of' : 'Location map:'} ${name || address}` : 'Map',
    location: managed ? location : undefined,
    google: true,
  };
}

function approvedEmbed(href: string, options?: RenderOptions) {
  const providers = options?.embedProviders;
  const url = publicHttps(href);
  if (!url || !providers || !Object.hasOwn(providers, url.hostname)) return;
  return publicHttps(providers[url.hostname]?.(url))?.href;
}

function readSnapshot(value: unknown): Data | undefined {
  if (typeof value !== 'string' || value.length > 65_536) return;
  try {
    return object(JSON.parse(value));
  } catch {
    return;
  }
}

function managedEmbed(value: unknown, options?: RenderOptions) {
  const snapshot = readSnapshot(value);
  const url = publicHttps(snapshot?.url);
  if (snapshot?.version !== 1 || !url) return;
  const title = text(snapshot.title) || 'Open booking tool';
  return {
    link: { href: url.href, label: title },
    embed: approvedEmbed(url.href, options),
    title,
    google: false,
    managed: true,
  };
}

export function resolveWidget(value: unknown, fields: Data, options?: RenderOptions): Widget | undefined {
  if (value === 'location_map' || value === 'service_area_map') {
    if (fields.managedMapLocation != null) return locationMap(object(fields.managedMapLocation), options, true);
    if (value === 'location_map') return locationMap(object(fields.mapLocation), options);
  }
  const form = formWidgets.find((kind) => kind === value);
  if (form && fields.managedForm != null) {
    const managedForm = readManagedForm(readSnapshot(fields.managedForm));
    const action = managedForm?.submit_path ?? options?.managedFormAction;
    return managedForm && isManagedFormAction(action) ? { managedForm, action } : { link: options?.formFallback };
  }
  if (value === 'booking_tool' && fields.managedEmbed != null) return managedEmbed(fields.managedEmbed, options);
  const kind = form ?? (value === 'booking_tool' || value === 'service_area_map' ? value : undefined);
  if (!kind) return;
  const link = options?.widgetResolvers?.[kind]?.(fields);
  if (link && safeHref(link.href) && text(link.label)) {
    return { link, embed: approvedEmbed(link.href, options), title: link.label, google: false };
  }
  if (form) return { Form: options?.formComponent, link: options?.formFallback };
}
