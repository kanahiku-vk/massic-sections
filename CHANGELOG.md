# Changelog

## 0.5.0

Optimize can now publish over a site's native Astro pages at their existing URLs.

- `nativePages` option: register exact URLs with their original `.astro` templates (kept outside `src/pages`). Massic
  injects a server route that renders the published replacement when one is valid, and the original template
  otherwise, including during a Sanity outage or after a restore. Registered URLs are added to the replaceable paths
  and recorded as site routes. The build fails if another route serves the URL, the route is prerendered, or the path is
  `/`, reserved, or under `/api`, `/studio`, `/404` or `/blog`.
- Sites with registered native pages need an Astro server adapter and base `/`, even when publishing is disabled.
- `getMassicNativePagePaths()` lists the registered URLs for custom sitemaps.
- Studio: `withMassicSchema({ nativePagePaths })` protects native URLs on the default `sitePage`. A page can use one
  only when Massic owns its replacement route. `createMassicSitePagePathValidator` applies the same check to a custom
  `sitePage` schema.

Native templates render as components, so page-only features such as returning a `Response` or `Astro.redirect()` from
the frontmatter, `getStaticPaths` and `export const prerender` do not apply there.

## 0.4.0

Published sections now follow the host site's alignment, rhythm and button styles.

- Alignment: layouts no longer force centering (hero, call to action, result note). Every section starts at the site
  content edge unless the editor's Display field, `render.aligns` (by `layout:variant` or `layout`) or `render.align`
  says otherwise. Centered sections center grids and buttons too, while cards, tables and running text stay
  start-aligned.
- Call-to-action band: `render.band: 'full'` renders it as a full-width section, like a site's own closer. New
  `--ms-cta-*` tokens set its surface (gradients allowed), text and buttons. New `bandButton` /
  `bandButtonSecondary` classes use the site's dark-band button style.
- Buttons: label and background colours are pinned with `!important` inside `@layer components`, so a site link
  utility (`[&_a]:text-…`) can no longer hide a button label. Buttons carry `data-ms-action="primary|secondary"`.
  The `--ms-action-text` fallback is now `white`.
- Spacing: sections on the same surface share one gap, the first section after the hero continues its surface,
  and a section without a heading (a closing note) joins the section before it. Surfaces now alternate by group,
  not by index. Section spacing defaults are 2.5rem / 4rem (AstroWind preset: 3rem / 5rem).
- Width: `list:detail` is a two-column list with dividers, location details fill the row, and the line-length
  measure applies to running text only. AstroWind reading width fallback is 48rem.
- Tokens: `--ms-item-title-font`, `-size`, `-weight`, `-tracking` for list and card item titles.
- Guide setup check: flags button labels below 4.5:1, sections that miss the header edge and padding beyond 1.5×
  the section spacing. `doctor` warns when `--ms-space-*` points at a hero token or a `[&_a]:` wrapper restyles
  Massic buttons, accepts direct `--ms-*` overrides of preset tokens and a catch-all that renders `<MassicPage>`.

Migrating from 0.3: sites that relied on the centered hero or call to action set
`render.aligns: { 'hero:centered': 'center', 'contact:cta': 'center' }`. Check `/massic-guide/` after updating.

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
