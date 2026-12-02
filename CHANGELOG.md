# Changelog

## 0.3.0

- Add opt-in Massic Web V2 publishing support for Astro and Sanity Studio.
- Ship a publishing capability endpoint, managed route rendering, native replacement hooks, and a guarded Studio Publish action.
- `astro` is now an optional peer, so services that only use `@massic/sections/convert` or `/core` no longer install it.

## 0.2.1

- A root catch-all written as a folder (`src/pages/[...slug]/index.astro`) is now detected, so the page route is not
  injected twice. `init` and `doctor` show how to render `<MassicPage>` from it.
- A root catch-all no longer counts as serving every path, so `massic publish` accepts page paths on those sites.

## 0.2.0

Most of the wiring is now done by `massic init`. Sites on 0.1.0 keep working unchanged.

- Pages: `massic({ layout })` serves Massic pages at their own path inside the site layout (static or on-demand,
  following the site adapter), with the site 404 for unknown paths. No page file, query or route list needed.
  `getMassicPage`, `getMassicPagePaths` and `<MassicPage>` cover sites with their own catch-all or sitemap.
- Studio: `withMassicSchema(schemaTypes)` adds the sections, a `sitePage` document and blog hero + SEO fields.
- Reserved paths: static and dynamic site routes are protected automatically; `isReservedPath` is only for extra paths.
- `massicBlogFields` (from `/core`) for blog queries; `sanity.token` in the site config for a server-side Viewer token.
- `init` wires `astro.config` and the Studio schema, and lists only the edits a site still needs (blog template,
  sitemap, custom Studio sidebar). `doctor` checks the same.
- Docs: shorter README; tokens moved to `TOKENS.md`, contributor notes to `CONTRIBUTING.md`.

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
