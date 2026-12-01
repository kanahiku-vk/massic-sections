# @massic/sections

Renders Massic page artifacts (71 registry sections) as editable Sanity content and themeable Astro sections.
The sections take the host site's look from its own tokens; nothing in a Massic artifact controls styling.

- **One install, every site.** Astro integration + Studio plugin + CLI. No copied folders.
- **Matches the site.** A preset reads the template's tokens and uses the site's own button classes; sections line
  up with the site header, buttons size to their label, text keeps a readable line length.
- **No lock-in.** Build-time dependency only. Published pages never call Massic or us. `massic eject` hands the
  source to the site.

## Install

Requires Astro 5+ (tested on 7), Sanity Studio v3/v4 and Node 22.12+.

```bash
npm i @massic/sections                 # site
npm i @massic/sections --prefix studio # if the Studio is a separate package
npx massic init                        # shows the changes; add --write to apply
npx massic doctor                      # checks the setup; exits 1 on errors
```

`init` adds the integration to `astro.config`, registers the Studio types, creates `src/massic.config.ts`,
documents `SANITY_API_WRITE_TOKEN` in `.env.example` and adds a `check:massic` script. Templates differ per site, so
rendering is the one manual step:

```astro
---
import { MassicBody, MassicSection } from '@massic/sections/astro';
const hero = page.massicHero?.[0];
---

{hero ? <MassicSection section={hero} headingLevel={1} /> : <SiteHero />}
<MassicBody blocks={page.sections} fallback={SiteSections} />
```

`MassicBody` renders Massic sections in order and hands runs of the site's own blocks to `fallback`.
For blog bodies pass `article` so sections render as article blocks.

Open `/massic-guide/` on the dev server: every section drawn live with this site's styles, the token values in use
and a setup check (edge alignment with the header, button widths, unconnected tokens).

### Manual wiring

```ts
// astro.config.ts
import massic from '@massic/sections/integration';
export default defineConfig({ integrations: [massic()] });

// sanity.config.ts
import { massicPlugin } from '@massic/sections/sanity';
export default defineConfig({ plugins: [massicPlugin()] });

// studio document: adds the hero field, the source field and the 71 members to `sections`
import { withMassic } from '@massic/sections/sanity';
export default withMassic(sitePage, { sections: 'sections', heroGroup: 'content', sourceGroup: 'seo' });
```

`massicSchemaTypes`, `massicHeroField`, `massicSourceField` and `massicSectionMembers` are exported for hand wiring.

## Integration options

```ts
massic({
  preset: 'astrowind', // 'astrowind' (default) | 'none'
  config: './src/massic.config.ts', // default: src/massic.config.{ts,mjs,js}
  form: './src/components/MassicForm.astro', // contact-form sections; receives `section`
  guide: 'dev', // 'dev' (default) | true | false | { enabled, path, layout }
  styles: true, // inject massic.css (+ preset) on every page
});
```

- **Styles** are injected on every page. Don't import `massic.css` yourself.
- **Render options** come from the site config through `virtual:massic/options`, so components need no `options`
  prop. Passing `options` still overrides for one call.
- **Guide** is on in `astro dev` only. `guide: { layout: './src/layouts/PageLayout.astro' }` wraps it in the site
  layout (receives `metadata`). `MASSIC_GUIDE=true` enables it in a build.
- **Routes**: on every dev/build the integration writes `.astro/massic-routes.json`; `massic check` and `publish`
  reject artifact paths the site already serves.

## Site config

```ts
// src/massic.config.ts — loaded by Astro and by the CLI under plain Node: no .astro or ~ imports.
import { defineMassicConfig } from '@massic/sections/core';

export default defineMassicConfig({
  sanity: { projectId: env.SANITY_PROJECT_ID ?? '', dataset: env.SANITY_DATASET || 'production' },
  isReservedPath: (path) => false, // extra paths to protect beyond the recorded routes
  defaults: { blog: { showSiteCta: false } }, // fields written on every generated draft
  render: {
    surfaces: 'alternate', // every other section gets --ms-subtle; 'none' = one surface
    align: 'start', // narrow sections share the header's left edge; 'center' centres them
    classes: { button: 'btn-primary', buttonSecondary: 'btn-secondary', container: '', link: '' },
    widths: { 'prose:rich': 'content' }, // per layout or layout:mode
    formFallback: { label: 'Request an estimate', href: '/online-estimate/' },
    embedProviders: { 'www.google.com': (url) => url.href }, // only providers allowed by the CSP
  },
});
```

## Theming

Resolution order for every value: **site `--ms-*` → preset `--ms-preset-*` → neutral library default**.
A site value always wins, whatever the stylesheet order. All library rules are in `@layer components`, so site
utilities and unlayered rules beat them too.

```css
/* site CSS: override anything the preset maps */
:root {
  --ms-heading-weight: 300;
  --ms-reading-width: 760px;
}
```

### Presets

`astrowind` reads the `--aw-*` tokens from the AstroWind `brand.ts` (colours, `--aw-text-h1…h4`, button colours and
size, `--aw-layout-*`, `--aw-section-*`, `--aw-reading-width`) and Tailwind's `--font-heading` / `--font-sans`. It
also uses the site's `btn-primary` / `btn-secondary` classes for buttons. Missing tokens fall back to the AstroWind
container (`max-w-container px-5 md:px-16`). `massic doctor` lists which ones a site lacks.

`none` sets nothing: map the tokens yourself.

### Site classes

When a site's buttons or container can't be expressed as tokens, point the library at the site's classes
(`render.classes`). The structural classes stay: `ms-action` keeps buttons at their natural width,
`ms-frame` keeps the section inside the container. Empty string = use the library look.

### Width and alignment

```
<section class="ms-block" data-ms-width="content|reading|full" data-ms-align="start|center">
  <div class="ms-frame {classes.container}">   ← site container: --ms-width + --ms-gutter-*
    <div class="ms-inner">                      ← section width
```

| Width     | Meaning                                         | Default for                                                        |
| --------- | ----------------------------------------------- | ------------------------------------------------------------------ |
| `content` | The site container, same edges as the header    | everything else                                                    |
| `reading` | `--ms-reading-width`                            | rich text, highlight, featured testimonial, video, FAQ, expandable |
| `full`    | No max width (gutters stay)                     | —                                                                  |

Order: the editor's **Display** field on the section (Studio) → `render.widths` → the defaults above.
Text inside any width is capped at `--ms-measure`. Breakpoints: 40rem / 48rem / 64rem (Tailwind sm / md / lg).

## Tokens

All optional. Defaults are neutral system values; the preset column shows what `astrowind` maps.

| Token | Purpose | Default | astrowind |
| --- | --- | --- | --- |
| `--ms-surface` | Section background | `Canvas` | `--aw-color-bg-page` |
| `--ms-subtle` | Alternate section, table head, notes | 4% tint | `--aw-color-bg-section-grey` |
| `--ms-card` | Card background | surface | `--aw-color-bg-card` |
| `--ms-text` | Body text | `CanvasText` | `--aw-color-text-default` |
| `--ms-heading` | Headings | text | `--aw-color-text-heading` |
| `--ms-muted` | Secondary text | 72% text | `--aw-color-text-muted` |
| `--ms-accent` | Links, markers, focus ring | `LinkText` | `--aw-color-accent` |
| `--ms-border` | Card and table lines | 18% text | `--aw-color-card-border-outlined` |
| `--ms-shadow` | Card shadow | none | `--aw-shadow-card` |
| `--ms-overlay` | Overlay hero panel | 72% black | — |
| `--ms-overlay-text` | Overlay hero text | white | — |
| `--ms-action` | Primary button fill | accent | `--aw-color-btn-primary-bg` |
| `--ms-action-text` | Primary button text | `Canvas` | `--aw-color-btn-primary-text` |
| `--ms-action-hover` | Primary hover fill | action | `--aw-color-btn-primary-bg-hover` |
| `--ms-action-text-hover` | Primary hover text | action text | `--aw-color-btn-primary-text-hover` |
| `--ms-action-border` | Primary border | transparent | `--aw-color-btn-primary-border` |
| `--ms-action-secondary` | Secondary button fill | transparent | `--aw-color-btn-secondary-bg` |
| `--ms-action-secondary-text` | Secondary text | action | `--aw-color-btn-secondary-text` |
| `--ms-action-secondary-hover` | Secondary hover fill | subtle | `--aw-color-btn-secondary-bg-hover` |
| `--ms-action-secondary-text-hover` | Secondary hover text | secondary text | `--aw-color-btn-secondary-text-hover` |
| `--ms-action-secondary-border` | Secondary border | `currentColor` | `--aw-color-btn-secondary-border` |
| `--ms-button-font` | Button font | inherit | `--font-sans` |
| `--ms-button-size` | Button text size | 1rem | `--aw-text-button` |
| `--ms-button-weight` | Button weight | 650 | 700 |
| `--ms-button-tracking` | Button letter spacing | normal | `--aw-tracking-button` / 0.08em |
| `--ms-button-transform` | Button case | none | uppercase |
| `--ms-button-leading` | Button line height | 1.2 | 1 |
| `--ms-button-padding` | Button padding | 0.75em 1.25em | 1.125em 1.75em |
| `--ms-button-radius` | Button corners | radius | `--aw-radius` |
| `--ms-button-min-height` | Button minimum height | auto | — |
| `--ms-heading-font` | Heading font | body font | `--font-heading` |
| `--ms-heading-weight` | Heading weight | 650 | `--aw-weight-heading` / 400 |
| `--ms-heading-leading` | Heading line height | 1.2 | `--aw-leading-h2` |
| `--ms-heading-tracking` | Heading letter spacing | normal | `--aw-tracking-heading` / `--aw-tracking-h2` |
| `--ms-heading-transform` | Heading case | none | — |
| `--ms-heading-measure` | Longest heading line | none | — |
| `--ms-h1-mobile` / `--ms-h1-desktop` | Hero title | 2.5rem / 3.5rem | `--aw-text-h1-mobile` / `--aw-text-h1` |
| `--ms-h2-mobile` / `--ms-h2-desktop` | Section title, stats | 1.65rem / 2.25rem | `--aw-text-h2-*` |
| `--ms-h3-mobile` / `--ms-h3-desktop` | Sub-headings, column titles | 1.2rem / 1.4rem | `--aw-text-h3-*` |
| `--ms-h4-mobile` / `--ms-h4-desktop` | Card, item and step titles | 1.05rem / 1.15rem | `--aw-text-h4-*` |
| `--ms-body-font` | Body font | system-ui | `--font-sans` |
| `--ms-body-size-mobile` / `--ms-body-size` | Body size | 1rem / mobile | `--aw-text-body-mobile` / `--aw-text-body` |
| `--ms-body-leading` | Body line height | 1.6 | `--aw-leading-body` |
| `--ms-lead-size-mobile` / `--ms-lead-size` | Hero summary, featured quote | 1.125rem / 1.25rem | `--aw-text-body-lg-*` |
| `--ms-small-size` | Small text | 0.875rem | `--aw-text-small` |
| `--ms-measure` | Longest text line | 72ch | `--aw-reading-width` |
| `--ms-prose-gap` | Space between rich-text blocks | 0.8em | — |
| `--ms-width` | Container max width | 75rem | `--aw-layout-max-width` / 1440px |
| `--ms-gutter-mobile` / `--ms-gutter-desktop` | Container side padding | 1.25rem / 2rem | `--aw-layout-padding-x-mobile` / `--aw-layout-padding-x` |
| `--ms-space-mobile` / `--ms-space-desktop` | Section top/bottom padding | 3rem / 5rem | `--aw-section-padding-*` |
| `--ms-compact-space-mobile` / `--ms-compact-space-desktop` | Compact and minimal hero padding | 2rem / 3rem | `--aw-compact-hero-padding-*` |
| `--ms-section-gap-mobile` / `--ms-section-gap-desktop` | Heading block → content | 1.75rem / 2.5rem | `--aw-section-gap-*` |
| `--ms-heading-gap` | Title → intro | 0.75rem | — |
| `--ms-gap` | Inside stacks and cards | 1rem | — |
| `--ms-grid-gap` | Between cards and columns | 1.5rem | — |
| `--ms-actions-space` | Extra space above buttons | 0.5rem | — |
| `--ms-reading-width` | Reading width sections | 48rem | `--aw-reading-width` |
| `--ms-radius` | Cards, media, embeds | 0.5rem | `--aw-radius-md` |
| `--ms-card-padding` | Card padding | 1.5rem | — |
| `--ms-band-padding` | CTA band and overlay padding | 2.5rem | — |
| `--ms-cell-padding` | Table cells | 0.6em 0.85em | — |
| `--ms-carousel-width` | Carousel card width | 17rem | — |
| `--ms-media-max-height` | Image and video max height | 32rem | — |
| `--ms-hero-media-height` | Overlay hero min height | 22rem | — |
| `--ms-embed-height` | Map and booking embeds | 20rem | — |
| `--ms-anchor-offset` | Scroll offset under a sticky header | 7rem | — |
| `--ms-article-spacing` | Space around sections in a blog body | 1.5rem | — |
| `--ms-article-gap` | Heading → content in a blog body | gap | — |

`npm run check:css` fails if this table and `massic.css` drift apart.

## CLI

```bash
npx massic init [--write] [--preset astrowind|none]
npx massic doctor
npx massic check   artifact.json --page /service-areas/riverside/ [--json]
npx massic check   artifact.json --blog water-heater-guide --date 2026-11-26
npx massic publish artifact.json --page /x/ --dataset test --dry-run   # prints the draft, no token needed
npx massic publish artifact.json --page /x/ --dataset test [--force]   # uploads media, writes the draft
npx massic eject [--write]
```

`.env` in the current directory is loaded automatically. `publish` needs `SANITY_PROJECT_ID` and an **Editor**
token in `SANITY_API_WRITE_TOKEN` — keep it in 1Password / your shell, never in Git or Vercel. Test on the `test`
dataset. It only writes the **draft**; an editor reviews and publishes in Studio. It refuses when the document was
edited in Studio since the last import (re-run with `--force` after reviewing), when the path belongs to another
document, or when the site already serves that path.

## Updates and independence

- Semver: patch = fixes, minor = new sections/modes/tokens (always with defaults), major = removed or renamed
  tokens, classes, props or schema fields. See `CHANGELOG.md`.
- A site that is not updated keeps working on its pinned version. Artifacts newer than the installed registry are
  rejected with an "update @massic/sections" message instead of rendering half a page.
- Published pages depend only on the site's own code and Sanity. `npx massic eject --write` copies the source into
  `src/massic-sections/`, rewrites imports and replaces the dependency with the library's own dependencies.

## Add a section

1. Add the entry to `src/core/catalog.ts`: title, `[layout, mode]`, fields, config. A new mode goes in
   `layoutModes` and its layout; a genuinely new shape gets a new layout in `src/astro/layouts/` registered in
   `src/astro/render.ts` (and a default width in `defaultWidths` if it should not fill the container).
2. Studio schemas and the converter are generated from the catalog.
3. Add an instance to `src/fixtures/all-sections.json`, then `npm test` and `npm run check:css`. Release as a minor.

## Develop

```bash
npm install
npm test            # converts every fixture, checks catalog ↔ Studio ↔ layouts, renders every section
npm run check:css   # token contract
npm run build       # compiles core, sanity, integration and cli to dist/
npm run check:package
```

## How it works

1. **Artifact.** One JSON per page; the library reads `page_id`, `inputs.page.page_type`,
   `inputs.business.site_url`, `assembly.meta` and `assembly.sections[]` (`registry_id`, `config`, `fields`).
2. **Catalog.** `core/catalog.ts` maps each of the 71 registry ids to fields, layout config and a `[layout, mode]`.
   Studio types (`massic_<family>_<variant>`), the converter and the renderer are all generated from it.
3. **Convert.** Markdown becomes Portable Text, links pass `safeHref`, media becomes Sanity references (placeholders
   become warnings), keys and draft ids are deterministic, and the draft is stamped with a content hash so re-imports
   detect editor changes.
4. **Render.** `MassicSection` looks the `_type` up, picks the layout and mode, sets width/alignment and wraps it in
   the site container. 13 layouts are built from 7 primitives (`Panel`, `Title`, `RichText`, `Card`, `Actions`,
   `Link`, `Media`). The hero renders the page's only `h1`; section titles are `h2`, item titles `h3`.
   Accordions are native `<details>`; tabs and the filterable grid add a small inline script and degrade to all
   panels visible.

## Registry 1.0 coverage

| Massic ID                  | Sanity type                       | Layout · mode           | Fields                                                               | Config                    |
| -------------------------- | --------------------------------- | ----------------------- | -------------------------------------------------------------------- | ------------------------- |
| hero.centered              | massic_hero_centered              | hero · centered         | heading, description, primary_cta, secondary_cta                     | —                         |
| hero.split                 | massic_hero_split                 | hero · split            | heading, description, image_ref, cta_ref, primary_cta, secondary_cta | image_position=left/right |
| header.compact             | massic_header_compact             | hero · compact          | heading, description                                                 | —                         |
| header.editorial           | massic_header_editorial           | hero · editorial        | heading, summary, author, date, media_ref                            | —                         |
| text.rich                  | massic_text_rich                  | prose · rich            | heading, body                                                        | —                         |
| text.highlight             | massic_text_highlight             | prose · highlight       | heading, statement                                                   | —                         |
| split.image_text           | massic_split_image_text           | split · image           | heading, description, cta_ref, image_ref                             | image_position=left/right |
| grid.cards                 | massic_grid_cards                 | cards · grid            | heading, description, cta_ref, items                                 | columns=2/3/4             |
| grid.image_cards           | massic_grid_image_cards           | cards · grid            | heading, description, cta_ref, items                                 | columns=2/3/4             |
| grid.icon_cards            | massic_grid_icon_cards            | cards · grid            | heading, items                                                       | columns=2/3/4             |
| list.checklist             | massic_list_checklist             | list · check            | heading, description, cta_ref, items                                 | —                         |
| list.detailed              | massic_list_detailed              | list · detail           | heading, items                                                       | —                         |
| process.steps              | massic_process_steps              | list · number           | heading, items                                                       | —                         |
| data.comparison_table      | massic_data_comparison_table      | table · comparison      | heading, columns, rows                                               | —                         |
| data.pros_cons             | massic_data_pros_cons             | paired · pros           | heading, pros, cons                                                  | —                         |
| proof.kpi_strip            | massic_proof_kpi_strip            | metrics · kpi           | heading, items                                                       | —                         |
| testimonial.featured       | massic_testimonial_featured       | testimonials · featured | quote, attribution, role                                             | —                         |
| testimonial.cards          | massic_testimonial_cards          | testimonials · cards    | heading, items                                                       | —                         |
| pricing.cards              | massic_pricing_cards              | pricing · cards         | heading, items                                                       | —                         |
| interaction.accordion      | massic_interaction_accordion      | disclosure · accordion  | heading, items                                                       | —                         |
| media.gallery              | massic_media_gallery              | gallery · grid          | heading, items                                                       | columns=2/3/4             |
| navigation.related_cards   | massic_navigation_related_cards   | cards · grid            | heading, description, cta_ref, items                                 | columns=2/3/4             |
| location.map_details       | massic_location_map_details       | contact · map           | heading, address, hours, map_ref                                     | —                         |
| conversion.cta_band        | massic_conversion_cta_band        | contact · cta           | heading, description, cta_ref                                        | —                         |
| conversion.lead_form       | massic_conversion_lead_form       | contact · form          | heading, description, cta_ref, submit_label                          | —                         |
| hero.full_media            | massic_hero_full_media            | hero · overlay          | heading, description, media_ref, cta_ref                             | —                         |
| hero.minimal               | massic_hero_minimal               | hero · minimal          | heading, description, cta_ref                                        | —                         |
| hero.media_showcase        | massic_hero_media_showcase        | hero · showcase         | heading, description, media_ref, cta_ref                             | —                         |
| text.two_column            | massic_text_two_column            | prose · columns         | heading, left, right                                                 | —                         |
| text.editorial_wide        | massic_text_editorial_wide        | prose · wide            | heading, body                                                        | —                         |
| split.video_text           | massic_split_video_text           | split · video           | heading, description, cta_ref, video_ref                             | video_position=left/right |
| split.text_text            | massic_split_text_text            | prose · split           | heading, left_heading, left, right_heading, right                    | —                         |
| split.feature_list         | massic_split_feature_list         | split · list            | heading, description, cta_ref, items                                 | list_position=left/right  |
| grid.scrolling             | massic_grid_scrolling             | cards · scroll          | heading, items                                                       | —                         |
| grid.feature_rows          | massic_grid_feature_rows          | cards · rows            | heading, items                                                       | —                         |
| grid.link_tiles            | massic_grid_link_tiles            | cards · links           | heading, items                                                       | columns=2/3/4             |
| bento.features             | massic_bento_features             | cards · bento           | heading, items                                                       | —                         |
| bento.media                | massic_bento_media                | gallery · bento         | heading, items                                                       | —                         |
| list.numbered              | massic_list_numbered              | list · number           | heading, items                                                       | —                         |
| list.included_excluded     | massic_list_included_excluded     | paired · included       | heading, included, excluded                                          | —                         |
| people.profile_grid        | massic_people_profile_grid        | cards · grid            | heading, items                                                       | columns=2/3/4             |
| people.featured            | massic_people_featured            | cards · rows            | heading, name, role, biography, photo_ref                            | —                         |
| people.profile_list        | massic_people_profile_list        | cards · rows            | heading, items                                                       | —                         |
| process.vertical_timeline  | massic_process_vertical_timeline  | list · timeline         | heading, items                                                       | —                         |
| process.horizontal         | massic_process_horizontal         | list · horizontal       | heading, items                                                       | —                         |
| process.illustrated        | massic_process_illustrated        | list · illustrated      | heading, items                                                       | —                         |
| data.specifications        | massic_data_specifications        | table · specifications  | heading, rows                                                        | —                         |
| data.option_cards          | massic_data_option_cards          | pricing · options       | heading, items                                                       | —                         |
| data.chart                 | massic_data_chart                 | metrics · chart         | heading, points, caption                                             | —                         |
| proof.credential_grid      | massic_proof_credential_grid      | cards · grid            | heading, items                                                       | —                         |
| proof.before_after         | massic_proof_before_after         | paired · text           | heading, before, after, caption                                      | —                         |
| proof.results_highlight    | massic_proof_results_highlight    | metrics · result        | heading, result, detail                                              | —                         |
| testimonial.carousel       | massic_testimonial_carousel       | testimonials · scroll   | heading, items                                                       | —                         |
| testimonial.case_study     | massic_testimonial_case_study     | testimonials · case     | heading, problem, solution, result, attribution                      | —                         |
| media.video                | massic_media_video                | gallery · video         | heading, video_ref, caption                                          | —                         |
| media.carousel             | massic_media_carousel             | gallery · scroll        | heading, items                                                       | —                         |
| media.before_after         | massic_media_before_after         | paired · media          | heading, before_ref, after_ref, caption                              | —                         |
| pricing.comparison         | massic_pricing_comparison         | table · pricing         | heading, packages, rows                                              | —                         |
| pricing.simple_list        | massic_pricing_simple_list        | pricing · list          | heading, items                                                       | —                         |
| pricing.featured           | massic_pricing_featured           | pricing · featured      | heading, name, price, description, inclusions, cta_ref               | —                         |
| interaction.tabs           | massic_interaction_tabs           | disclosure · tabs       | heading, items                                                       | —                         |
| interaction.expandable     | massic_interaction_expandable     | disclosure · expand     | heading, summary, detail                                             | —                         |
| navigation.category_list   | massic_navigation_category_list   | contact · categories    | heading, categories                                                  | —                         |
| navigation.filterable_grid | massic_navigation_filterable_grid | cards · filter          | heading, items                                                       | —                         |
| navigation.featured_links  | massic_navigation_featured_links  | cards · grid            | heading, description, cta_ref, items                                 | columns=2/3/4             |
| location.cards             | massic_location_cards             | cards · grid            | heading, items                                                       | columns=2/3/4             |
| location.coverage          | massic_location_coverage          | list · coverage         | heading, items                                                       | —                         |
| location.contact_details   | massic_location_contact_details   | contact · location      | heading, address, phone, hours, directions, map_ref                  | —                         |
| conversion.split_cta       | massic_conversion_split_cta       | split · image           | heading, description, cta_ref, image_ref                             | image_position=left/right |
| conversion.booking_embed   | massic_conversion_booking_embed   | contact · booking       | heading, description, cta_ref, embed_ref                             | —                         |
| conversion.contact_options | massic_conversion_contact_options | contact · options       | heading, items                                                       | —                         |
