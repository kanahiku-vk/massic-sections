/**
 * Website Builder Design Variables v3 — canonical `--ms-*` token contract.
 *
 * Matches the `msVariables` structure in each site's `brand-v3.ts`, so any project
 * with a `brand-v3.ts` file can theme `@massic/sections` without mapping tokens by hand.
 */

export const MS_SHADES = [100, 200, 300, 400, 500, 600, 700] as const;
export type MsShade = (typeof MS_SHADES)[number];

export const MS_COLOR_SCALE_NAMES = [
  '--ms-primary-100',
  '--ms-primary-200',
  '--ms-primary-300',
  '--ms-primary-400',
  '--ms-primary-500',
  '--ms-primary-600',
  '--ms-primary-700',
  '--ms-secondary-100',
  '--ms-secondary-200',
  '--ms-secondary-300',
  '--ms-secondary-400',
  '--ms-secondary-500',
  '--ms-secondary-600',
  '--ms-secondary-700',
  '--ms-tertiary-100',
  '--ms-tertiary-200',
  '--ms-tertiary-300',
  '--ms-tertiary-400',
  '--ms-tertiary-500',
  '--ms-tertiary-600',
  '--ms-tertiary-700',
  '--ms-grey-100',
  '--ms-grey-200',
  '--ms-grey-300',
  '--ms-grey-400',
  '--ms-grey-500',
  '--ms-grey-600',
  '--ms-grey-700',
  '--ms-error',
] as const;

export const MS_SEMANTIC_COLOR_NAMES = [
  '--ms-heading',
  '--ms-text',
  '--ms-text-muted',
  '--ms-action',
  '--ms-action-hover',
  '--ms-action-pressed',
  '--ms-focus',
  '--ms-subtle',
  '--ms-dark',
  '--ms-link',
  '--ms-link-hover',
  '--ms-border',
] as const;

export const MS_TYPOGRAPHY_NAMES = [
  '--ms-heading-font',
  '--ms-body-font',
  '--ms-cta-font',
  '--ms-h1',
  '--ms-h2',
  '--ms-h3',
  '--ms-h4',
  '--ms-h5',
  '--ms-h6',
  '--ms-body-size',
  '--ms-small-size',
] as const;

export const MS_LAYOUT_NAMES = [
  '--ms-radius',
  '--ms-button-radius',
  '--ms-border-width',
  '--ms-section-space',
  '--ms-card-gap',
  '--ms-side-space',
  '--ms-width',
  '--ms-shadow',
  '--ms-shadow-hover',
] as const;

export const MS_MOTION_NAMES = [
  '--ms-duration-fast',
  '--ms-duration-base',
  '--ms-duration-slow',
  '--ms-duration-press',
  '--ms-ease',
  '--ms-lift-button',
  '--ms-lift-card',
  '--ms-zoom-image',
  '--ms-reveal-distance',
  '--ms-reveal-duration',
  '--ms-reveal-stagger',
] as const;

/** All 72 canonical v3 `--ms-*` variables exported by a site's `brand-v3.ts`. */
export const MS_VARIABLE_NAMES = [
  ...MS_COLOR_SCALE_NAMES,
  ...MS_SEMANTIC_COLOR_NAMES,
  ...MS_TYPOGRAPHY_NAMES,
  ...MS_LAYOUT_NAMES,
  ...MS_MOTION_NAMES,
] as const;

export type MsVariableName = (typeof MS_VARIABLE_NAMES)[number];
export type MsVariables = Record<MsVariableName, string>;

/** Serialize `msVariables` (from `brand-v3.ts`) into a CSS rule block (default `:root`). */
export function msVariablesToCss(variables: Readonly<Record<string, string | undefined>>, selector = ':root'): string {
  const declarations = Object.entries(variables)
    .filter((entry): entry is [string, string] => entry[0].startsWith('--ms-') && Boolean(entry[1]))
    .map(([name, value]) => `  ${name}: ${value};`);
  return declarations.length ? `${selector} {\n${declarations.join('\n')}\n}` : '';
}

/** Serialize `msVariables` into an inline `style` attribute value. */
export function msVariablesToStyle(variables: Readonly<Record<string, string | undefined>>): string {
  return Object.entries(variables)
    .filter((entry): entry is [string, string] => entry[0].startsWith('--ms-') && Boolean(entry[1]))
    .map(([name, value]) => `${name}: ${value}`)
    .join('; ');
}
