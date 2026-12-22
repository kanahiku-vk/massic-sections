import { inlineText, object, records, safeHref, text, type Data } from '../types.ts';

export const href = (link: unknown) => safeHref(object(link).href);
export const strings = (value: unknown) => (Array.isArray(value) ? value.map(text).filter(Boolean) : []);
export const hasCopy = (item: Data) => [item.eyebrow, item.heading, item.body, item.description].some(hasText);
export function hasText(value: unknown) {
  return !!text(value) || (Array.isArray(value) && value.some((block) => object(block)._type === 'block'));
}
const selectedAddress = (fields: Data) => text(object(fields.mapLocation).address);
export const address = (fields: Data) => selectedAddress(fields) || text(fields.address);

const addressLabel =
  /^(?:(?:(?:office|business|street|physical|postal|mailing) )?(?:address|location)|office|visit us)$/i;

export function contactRows(fields: Data, key: 'details' | 'info_rows') {
  const selected = selectedAddress(fields);
  return records(fields[key]).flatMap((row) => {
    const label = text(row.label);
    const value = text(row.text);
    if (!label && !value) return [];
    const name = inlineText(label).replace(/\s+/g, ' ').replace(/\s*:$/, '').trim();
    // The generated destination belongs to the original address, even if the visible text happens to match.
    const resolved = !!selected && (addressLabel.test(name) || (!name && value === text(fields.address)));
    return [
      {
        label,
        icon: row.icon,
        value: resolved ? selected : value,
        link: resolved ? undefined : row.link_ref,
        resolved,
      },
    ];
  });
}
