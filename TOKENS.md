# Theming and tokens

Resolution order for every value: **site `--ms-*` → preset `--ms-preset-*` → neutral library default**.
A site value always wins, whatever the stylesheet order. All library rules are in `@layer components`, so site
utilities and unlayered rules beat them too.

The core token names match the **Website Builder Design Variables v3** contract (`brand-v3.ts` → `msVariables`).
Any project with a `brand-v3.ts` file can theme every section automatically without custom token mapping:

```ts
import { msVariablesToCss } from '@massic/sections';
import { msVariables } from './brand-v3';

// Inject into <style is:global set:html={msVariablesToCss(msVariables)} />
```

```css
/* Or override individual tokens directly in site CSS */
:root {
  --ms-heading-weight: 600;
  --ms-reading-width: 720px;
}
```

### Presets

`astrowind` reads the `--aw-*` tokens from the AstroWind `brand.ts` (colours, `--aw-text-h1…h4`, button colours and
size, `--aw-layout-*`, `--aw-section-*`, `--aw-reading-width`) and Tailwind's `--font-heading` / `--font-sans`. It
also uses the site's `btn-primary` / `btn-secondary` classes for buttons. Missing tokens fall back to the AstroWind
container (`max-w-container px-5 md:px-16`). `massic doctor` lists which ones a site lacks.

`none` sets nothing: emit your `brand-v3.ts` `msVariables` into `:root` (or map the tokens yourself).

### Site classes

When a site's buttons or container can't be expressed as tokens, point the library at the site's classes
(`render.classes`). The structural classes stay: `ms-action` keeps buttons at their natural width,
`ms-frame` keeps the section inside the container. Empty string = use the library look.

### Width, alignment and bands

```
<section class="ms-block" data-ms-width="content|reading|full" data-ms-align="start|center" data-ms-band="contained|full" data-surface="base|subtle|dark">
  <div class="ms-frame {classes.container}">   ← site container: --ms-width + --ms-side-space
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

**Surfaces.** With `surfaces: 'alternate'`, each section that has a heading opens a new band (`base`, `subtle`, `base`…).
A section can also render on the dark band (`data-surface="dark"`), which uses `--ms-dark` with light text,
`--ms-grey-300` muted text, `--ms-grey-600` borders, no card shadows, and `--ms-primary-300` hover borders.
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

All optional. Core tokens match `brand-v3.ts` (`msVariables`); defaults are neutral system values; the preset column
shows what `astrowind` maps.

| Token | Purpose | Default | astrowind |
| --- | --- | --- | --- |
| `--ms-primary-100` / `--ms-primary-200` / `--ms-primary-300` / `--ms-primary-400` / `--ms-primary-500` / `--ms-primary-600` / `--ms-primary-700` | Primary colour scale (100 lightest → 700 darkest) | Neutral blue scale | `--aw-color-accent` (`400`) |
| `--ms-secondary-100` / `--ms-secondary-200` / `--ms-secondary-300` / `--ms-secondary-400` / `--ms-secondary-500` / `--ms-secondary-600` / `--ms-secondary-700` | Secondary colour scale | Neutral grey scale | — |
| `--ms-tertiary-100` / `--ms-tertiary-200` / `--ms-tertiary-300` / `--ms-tertiary-400` / `--ms-tertiary-500` / `--ms-tertiary-600` / `--ms-tertiary-700` | Tertiary colour scale | Same as secondary | — |
| `--ms-grey-100` / `--ms-grey-200` / `--ms-grey-300` / `--ms-grey-400` / `--ms-grey-500` / `--ms-grey-600` / `--ms-grey-700` | Fixed neutral grey scale (`#f5f5f5` → `#1f1f1f`) | `#f5f5f5` … `#1f1f1f` | — |
| `--ms-error` | Error colour, negative/excluded markers | `#dc2626` | — |
| `--ms-surface` | Page and section background | `Canvas` | `--aw-color-bg-page` |
| `--ms-subtle` | Alternate section, table head, notes | `--ms-grey-100` | `--aw-color-bg-section-grey` |
| `--ms-dark` | Dark section band background | `--ms-primary-700` | — |
| `--ms-card` | Card background | surface | `--aw-color-bg-card` |
| `--ms-text` | Body text | `--ms-grey-700` | `--aw-color-text-default` |
| `--ms-heading` | Headings | text | `--aw-color-text-heading` |
| `--ms-text-muted` | Secondary / muted text | `--ms-grey-500` | `--aw-color-text-muted` |
| `--ms-link` | Inline link colour | `--ms-primary-400` | `--aw-color-accent` |
| `--ms-link-hover` | Inline link hover colour | `--ms-primary-500` | `--aw-color-accent-hover` |
| `--ms-border` | Card, divider and table borders | `--ms-grey-200` | `--aw-color-card-border-outlined` |
| `--ms-focus` | Focus ring colour (2px solid, 2px offset) | `--ms-primary-300` | — |
| `--ms-shadow` | Card resting shadow | `none` | `--aw-shadow-card` |
| `--ms-shadow-hover` | Card hover shadow | shadow | — |
| `--ms-overlay` | Overlay hero panel | 72% black | — |
| `--ms-overlay-text` | Overlay hero text | white | — |
| `--ms-action` | Primary button fill | `--ms-primary-400` | `--aw-color-btn-primary-bg` |
| `--ms-action-text` | Primary button text | white | `--aw-color-btn-primary-text` |
| `--ms-action-hover` | Primary hover fill | `--ms-primary-500` | `--aw-color-btn-primary-bg-hover` |
| `--ms-action-pressed` | Primary pressed (`:active`) fill | `--ms-primary-600` | — |
| `--ms-action-text-hover` | Primary hover text | action text | `--aw-color-btn-primary-text-hover` |
| `--ms-action-border` | Primary border | transparent | `--aw-color-btn-primary-border` |
| `--ms-action-secondary` | Secondary button fill | transparent | `--aw-color-btn-secondary-bg` |
| `--ms-action-secondary-text` | Secondary button text | action | `--aw-color-btn-secondary-text` |
| `--ms-action-secondary-hover` | Secondary hover fill | `--ms-primary-100` | `--aw-color-btn-secondary-bg-hover` |
| `--ms-action-secondary-pressed` | Secondary pressed (`:active`) fill | `--ms-primary-200` | — |
| `--ms-action-secondary-text-hover` | Secondary hover text | secondary text | `--aw-color-btn-secondary-text-hover` |
| `--ms-action-secondary-border` | Secondary border | action | `--aw-color-btn-secondary-border` |
| `--ms-cta-font` | Button / CTA font | body font | `--font-sans` |
| `--ms-button-size` | Button text size | body size | `--aw-text-button` |
| `--ms-button-weight` | Button weight | 600 | 700 |
| `--ms-button-tracking` | Button letter spacing | 0.02em | `--aw-tracking-button` / 0.08em |
| `--ms-button-transform` | Button case | none | uppercase |
| `--ms-button-leading` | Button line height | 1 | 1 |
| `--ms-button-padding` | Button padding | 12px 24px | 1.125em 1.75em |
| `--ms-button-radius` | Button corners | radius | `--aw-radius` |
| `--ms-button-min-height` | Button minimum height | auto | — |
| `--ms-heading-font` | Heading font | body font | `--font-heading` |
| `--ms-heading-weight` | Heading weight (H1–H3) | 700 | `--aw-weight-heading` / 400 |
| `--ms-heading-leading` | Heading line height (H1–H2) | 1.1 | `--aw-leading-h2` |
| `--ms-heading-tracking` | Heading letter spacing (H1–H2) | -0.02em | `--aw-tracking-heading` / `--aw-tracking-h2` |
| `--ms-heading-transform` | Heading case | none | — |
| `--ms-heading-measure` | Longest heading line | none | — |
| `--ms-h1` | Fluid hero title size (`clamp`) | 40px → 49px | `--aw-text-h1-*` |
| `--ms-h2` | Fluid section title & stat size (`clamp`) | 33px → 39px | `--aw-text-h2-*` |
| `--ms-h3` | Fluid sub-heading & column title size (`clamp`) | 28px → 31px | `--aw-text-h3-*` |
| `--ms-h4` | Fluid card / item title size (`clamp`) | 23px → 25px | `--aw-text-h4-*` |
| `--ms-h5` | Fluid minor heading size (`clamp`) | 19px → 20px | — |
| `--ms-h6` | Fluid smallest heading size | 16px | — |
| `--ms-item-title-font` | Card, item and step title font | heading font | — |
| `--ms-item-title-size` | Card, item and step title size | h4 | — |
| `--ms-item-title-weight` | Card, item and step title weight | 600 | — |
| `--ms-item-title-tracking` | Card, item and step title letter spacing | -0.01em | — |
| `--ms-body-font` | Body font | system-ui | `--font-sans` |
| `--ms-body-size` | Body text size | 16px | `--aw-text-body` |
| `--ms-body-leading` | Body line height | 1.6 | `--aw-leading-body` |
| `--ms-lead-size` | Hero summary, featured quote | 18px → 20px | `--aw-text-body-lg` |
| `--ms-small-size` | Small text & captions | 14px | `--aw-text-small` |
| `--ms-measure` | Longest text line | 72ch | `--aw-reading-width` |
| `--ms-prose-gap` | Space between rich-text blocks | 16px | — |
| `--ms-width` | Container max width | 1280px | `--aw-layout-max-width` / 1440px |
| `--ms-side-space` | Container horizontal padding (desktop) | 32px | `--aw-layout-padding-x` / 4rem |
| `--ms-section-space` | Fluid section top/bottom padding (`clamp`) | 56px → 96px | `--aw-section-padding-*` |
| `--ms-gutter-mobile` | Legacy narrow gutter alias | unset | — |
| `--ms-gutter-desktop` | Legacy wide gutter alias | unset | — |
| `--ms-space-mobile` | Legacy narrow section padding alias | unset | — |
| `--ms-space-desktop` | Legacy wide section padding alias | unset | — |
| `--ms-compact-space` | Compact and minimal hero padding | 32px → 48px | `--aw-compact-hero-padding-*` |
| `--ms-section-gap` | Heading block → content | 24px → 32px | `--aw-section-gap-*` |
| `--ms-heading-gap` | Title → intro | 12px | — |
| `--ms-gap` | Inside stacks and cards | 16px | — |
| `--ms-card-gap` | Between cards and columns | 24px | — |
| `--ms-actions-space` | Extra space above buttons | 8px | — |
| `--ms-reading-width` | Reading width sections (narrow max width) | 720px | `--aw-reading-width` / 48rem |
| `--ms-radius` | Cards, media, embeds | 12px | `--aw-radius-md` |
| `--ms-border-width` | Border thickness on cards, buttons, dividers | 1px | — |
| `--ms-card-padding` | Card padding | 24px | — |
| `--ms-band-padding` | Contained CTA band and overlay padding | 40px | — |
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
| `--ms-article-body-size` | Blog body text size | the site's body size | — |
| `--ms-article-leading` | Blog body line height | 1.7 | — |
| `--ms-article-measure` | Blog body line length | 65ch | — |
| `--ms-article-h1` | Blog post title | 1.9 → 2.5 × body size | — |
| `--ms-article-h2` | Blog section heading | 1.5 → 1.75 × body size | — |
| `--ms-article-h3` | Blog sub-heading | 1.25 → 1.35 × body size | — |
| `--ms-article-h4` | Blog minor heading | 1.1 × body size | — |
| `--ms-article-h2-space` | Space above a blog section heading (in its own size) | 1.75em | — |
| `--ms-article-h3-space` | Space above a blog sub-heading (in its own size) | 1.25em | — |
| `--ms-duration-fast` | Fast transition duration (chips, icon colours) | 150ms | — |
| `--ms-duration-base` | Base transition duration (buttons, cards, links) | 200ms | — |
| `--ms-duration-slow` | Slow transition duration (card image zoom) | 400ms | — |
| `--ms-duration-press` | Active/pressed transition duration | 80ms | — |
| `--ms-ease` | Transition easing curve | `cubic-bezier(0.22, 1, 0.36, 1)` | — |
| `--ms-lift-button` | Button hover vertical lift (`@media (hover: hover)`) | `-1px` | — |
| `--ms-lift-card` | Card hover vertical lift (`@media (hover: hover)`) | `-4px` | — |
| `--ms-zoom-image` | Clipped card/gallery image hover scale | `1.03` | — |
| `--ms-reveal-distance` | Scroll reveal vertical offset | `16px` | — |
| `--ms-reveal-duration` | Scroll reveal duration | `600ms` | — |
| `--ms-reveal-stagger` | Scroll reveal stagger delay per item | `100ms` | — |

Blog post bodies read the `--ms-article-*` tokens for text, headings and line length, so the page's `--ms-h2`,
`--ms-h3` and `--ms-measure` never reach an article. Set the article tokens to change how posts read.

`npm run check:css` fails if this table and `massic.css` drift apart.
