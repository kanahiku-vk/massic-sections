# Changelog

## 0.1.0

First package release, replacing the `massic-sections` folder that sites copied by hand.

- Astro integration: injects styles, provides render options from `src/massic.config.ts`, dev-only `/massic-guide/`,
  records site routes for `massic check/publish`.
- Studio: `massicPlugin()` and `withMassic()`; every section gets an optional **Display** field (width, alignment).
- CLI: `init`, `doctor`, `eject` alongside `check` and `publish`.
- CSS: all rules in `@layer components`; breakpoints 40/48/64rem; width system (`content`, `reading`, `full`) with
  `start` alignment by default; `--ms-measure` line length; buttons always in `.ms-actions` and never stretch;
  primary/secondary buttons; card titles on the h4 scale; heading block (title → intro) spacing separate from
  heading → content; full button and type token set (78 tokens); `--ms-preset-*` layer so site values always win.
- AstroWind preset, including the site's `btn-primary` / `btn-secondary` classes.

### Changes for sites migrating from the copied folder

- Imports: `~/massic-sections/astro/...` → `@massic/sections/astro`, `.../core/...` → `@massic/sections/core`,
  Studio `.../sanity/schemas` → `@massic/sections/sanity`.
- Remove the hand-written `--ms-*` block from the site CSS (or keep only the values that differ from the preset).
- `--ms-body-size` is now the desktop size; the mobile size is `--ms-body-size-mobile`. Same for `--ms-lead-size`.
- `.ms-hero-description` is `.ms-lede`; `.ms-reading` / `.ms-wide` are replaced by `data-ms-width`.
- Item titles use `.ms-item-title` (h4 scale) instead of `.ms-subtitle`.
