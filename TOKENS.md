# Theming and tokens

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

### Width, alignment and bands

```
<section class="ms-block" data-ms-width="content|reading|full" data-ms-align="start|center" data-ms-band="contained|full">
  <div class="ms-frame {classes.container}">   ← site container: --ms-width + --ms-gutter-*
    <div class="ms-inner">                      ← section width
```

| Width     | Meaning                                         | Default for                                                        |
| --------- | ----------------------------------------------- | ------------------------------------------------------------------ |
| `content` | The site container, same edges as the header    | everything else                                                    |
| `reading` | `--ms-reading-width`                            | rich text, highlight, featured testimonial, video, FAQ, expandable |
| `full`    | No max width (gutters stay)                     | —                                                                  |

Order: the editor's **Display** field on the section (Studio) → `render.widths` → the defaults above.
Running text and section intros are capped at `--ms-measure`; grid cells, cards and contact details fill their
column. Breakpoints: 40rem / 48rem / 64rem (Tailwind sm / md / lg).

**Alignment** follows the same order: the editor's Display field → `render.aligns['layout:mode']` →
`render.aligns[layout]` → `render.align` → `start`. Layouts never centre themselves, so a page only mixes left and
centred sections when the site asks for it. Match the site's own pages, e.g. a site whose closing CTA band is centred:

```ts
render: { align: 'start', aligns: { 'contact:cta': 'center' } }
```

**Surfaces.** With `surfaces: 'alternate'`, each section that has a heading opens a new band (base, subtle, base…).
A section without a heading continues the band above it, at heading-to-content distance (`data-ms-joined`), so a
closing note never becomes a tinted strip of its own. Two adjacent sections on the same surface share one gap.

**CTA band** (`render.band`): `contained` (default) draws the band as a card inside the section; `full` paints the
whole section edge to edge, like most sites' closing call to action. Inside the band, colours come from the
`--ms-cta-*` tokens, so a dark band keeps readable text and buttons.

### Buttons

Button label colour, button fill and text decoration are pinned with `!important` inside `@layer components`. That
beats every normal rule and every later layer's `!important`, so host wrappers such as `[&_a]:text-accent` or an
unlayered `a { color }` cannot hide a label. Change buttons through the `--ms-action*` tokens (and `--ms-cta-*` in
the band). Site button classes (`render.classes.button`) keep their own background, gradients included; only the
label colour is pinned, so keep `--ms-action-text` equal to the class's text colour.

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
| `--ms-action-text` | Primary button text | white | `--aw-color-btn-primary-text` |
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
| `--ms-item-title-font` | Card, item and step title font | heading font | — |
| `--ms-item-title-size` | Card, item and step title size | h4 | — |
| `--ms-item-title-weight` | Card, item and step title weight | heading weight | — |
| `--ms-item-title-tracking` | Card, item and step title letter spacing | heading tracking | — |
| `--ms-body-font` | Body font | system-ui | `--font-sans` |
| `--ms-body-size-mobile` / `--ms-body-size` | Body size | 1rem / mobile | `--aw-text-body-mobile` / `--aw-text-body` |
| `--ms-body-leading` | Body line height | 1.6 | `--aw-leading-body` |
| `--ms-lead-size-mobile` / `--ms-lead-size` | Hero summary, featured quote | 1.125rem / 1.25rem | `--aw-text-body-lg-*` |
| `--ms-small-size` | Small text | 0.875rem | `--aw-text-small` |
| `--ms-measure` | Longest text line | 72ch | `--aw-reading-width` |
| `--ms-prose-gap` | Space between rich-text blocks | 0.8em | — |
| `--ms-width` | Container max width | 75rem | `--aw-layout-max-width` / 1440px |
| `--ms-gutter-mobile` / `--ms-gutter-desktop` | Container side padding | 1.25rem / 2rem | `--aw-layout-padding-x-mobile` / `--aw-layout-padding-x` |
| `--ms-space-mobile` / `--ms-space-desktop` | Section top/bottom padding: match the site's content sections, not its hero | 2.5rem / 4rem | `--aw-section-padding-*` / 3rem / 5rem |
| `--ms-compact-space-mobile` / `--ms-compact-space-desktop` | Compact and minimal hero padding | 2rem / 3rem | `--aw-compact-hero-padding-*` |
| `--ms-section-gap-mobile` / `--ms-section-gap-desktop` | Heading block → content | 1.75rem / 2.5rem | `--aw-section-gap-*` |
| `--ms-heading-gap` | Title → intro | 0.75rem | — |
| `--ms-gap` | Inside stacks and cards | 1rem | — |
| `--ms-grid-gap` | Between cards and columns | 1.5rem | — |
| `--ms-actions-space` | Extra space above buttons | 0.5rem | — |
| `--ms-reading-width` | Reading width sections (a width, not a `ch` measure) | 48rem | `--aw-reading-width` / 48rem |
| `--ms-radius` | Cards, media, embeds | 0.5rem | `--aw-radius-md` |
| `--ms-card-padding` | Card padding | 1.5rem | — |
| `--ms-band-padding` | Contained CTA band and overlay padding | 2.5rem | — |
| `--ms-cta-surface` | CTA band background (a gradient works) | subtle | — |
| `--ms-cta-border` | Contained CTA band border | border | — |
| `--ms-cta-heading` | CTA band heading | heading | — |
| `--ms-cta-text` | CTA band text | text | — |
| `--ms-cta-muted` | CTA band description | CTA text | — |
| `--ms-cta-action` | CTA band primary button fill | action | — |
| `--ms-cta-action-text` | CTA band primary button text | action text | — |
| `--ms-cta-action-hover` | CTA band primary hover fill | action hover | — |
| `--ms-cta-action-text-hover` | CTA band primary hover text | action text hover | — |
| `--ms-cta-secondary-text` | CTA band secondary button text | secondary text | — |
| `--ms-cta-secondary-hover` | CTA band secondary hover fill | secondary hover | — |
| `--ms-cta-secondary-border` | CTA band secondary border | secondary border | — |
| `--ms-cell-padding` | Table cells | 0.6em 0.85em | — |
| `--ms-carousel-width` | Carousel card width | 17rem | — |
| `--ms-media-max-height` | Image and video max height (unframed media) | 32rem | — |
| `--ms-media-ratio` | Frame for gallery, carousel and card images | `3 / 2` | — |
| `--ms-split-media-ratio` | Frame for split and split-hero images | `4 / 3` | — |
| `--ms-portrait-ratio` | Frame for people photos | `4 / 5` | — |
| `--ms-media-backdrop` | Fill behind framed logos and graphics | `transparent` | — |
| `--ms-hero-media-height` | Overlay hero min height | 22rem | — |
| `--ms-embed-height` | Map and booking embeds | 20rem | — |
| `--ms-anchor-offset` | Scroll offset under a sticky header | 7rem | — |
| `--ms-article-spacing` | Space around sections in a blog body | 1.5rem | — |
| `--ms-article-gap` | Heading → content in a blog body | gap | — |
| `--ms-article-body-size-mobile` / `--ms-article-body-size` | Blog body text size | the site's body size | — |
| `--ms-article-leading` | Blog body line height | 1.7 | — |
| `--ms-article-measure` | Blog body line length | 65ch | — |
| `--ms-article-h1-mobile` / `--ms-article-h1-desktop` | Blog post title | 1.9 / 2.5 × body size | — |
| `--ms-article-h2-mobile` / `--ms-article-h2-desktop` | Blog section heading | 1.5 / 1.75 × body size | — |
| `--ms-article-h3-mobile` / `--ms-article-h3-desktop` | Blog sub-heading | 1.25 / 1.3 × body size | — |
| `--ms-article-h4-mobile` / `--ms-article-h4-desktop` | Blog minor heading | 1.05 / 1.1 × body size | — |
| `--ms-article-h2-space` | Space above a blog section heading (in its own size) | 1.75em | — |
| `--ms-article-h3-space` | Space above a blog sub-heading (in its own size) | 1.25em | — |

Blog post bodies read the `--ms-article-*` tokens for text, headings and line length, so the page's `--ms-h2-*`,
`--ms-h3-*` and `--ms-measure` never reach an article. Set the article tokens to change how posts read.

`npm run check:css` fails if this table and `massic.css` drift apart.

