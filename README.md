# @massic/sections

Publishes Massic page JSON to Sanity and renders it on an Astro site, styled by the site's own tokens.
Nothing in a Massic export controls styling. Published pages never call Massic.

Requires Astro 5+ (tested on 7), Sanity Studio v3/v4 and Node 22.12+.

## Install

```bash
npm i @massic/sections                 # site
npm i @massic/sections --prefix studio # if the Studio is a separate package
npx massic init                        # shows the changes; add --write to apply
npx massic doctor                      # checks the setup; exits 1 on errors
```

`init --write` does the wiring:

- **Astro:** adds `massic({ layout: './src/layouts/PageLayout.astro' })` to `astro.config`. Massic pages are then
  served at their own path inside the site layout. You don't need a page file, query or sitemap list for them.
- **Studio:** wraps the schema as `types: withMassicSchema(schemaTypes)`. That adds the sections, a `sitePage`
  document for Massic pages, and hero + SEO fields on `blogPost`.
- **Config:** creates `src/massic.config.ts` (Sanity project and dataset), documents `SANITY_API_WRITE_TOKEN` in
  `.env.example`, and adds a `check:massic` script.

Paths the site already serves are protected automatically. `massic publish` refuses them.

### What init can't do for you

`init` and `doctor` list these only if your site still needs them:

1. **Blog posts:** blog templates differ per site, so add the Massic hero and body to yours.

   ```ts
   // blog post query
   import { massicBlogFields } from '@massic/sections/core';
   const query = `*[_type == "blogPost" && slug.current == $slug][0]{ ..., ${massicBlogFields} }`;
   ```

   ```astro
   ---
   import { MassicBody, MassicSection } from '@massic/sections/astro';
   const hero = post.massicHero?.[0];
   ---
   {hero ? <MassicSection section={hero} headingLevel={1} article /> : <SiteBlogHero />}
   <MassicBody blocks={post.body} fallback={SitePortableText} article />
   ```

   `MassicBody` renders Massic sections and passes the site's own blocks to `fallback`.

2. **Sitemap:** if you build it by hand, add the Massic pages.

   ```ts
   import { getMassicPagePaths } from '@massic/sections/astro';
   const massicPages = await getMassicPagePaths(); // [{ path, lastmod }]
   ```

3. **Custom Studio sidebar:** if `structure.ts` lists documents by hand, add
   `S.documentTypeListItem('sitePage').title('Massic pages')`.

Open `/massic-guide/` on the dev server to see every section in your site's styles, with a setup check.

## Connect Massic Web V2 publishing

Enable API publishing in the Astro integration and Studio. An Astro server adapter serves the capability endpoint and checks
Sanity on request. Set the workspace to the name used in `sanity.config.ts`. Use the `standard` schema profile for new sites.

```ts
// astro.config.ts
massic({
  layout: './src/layouts/PageLayout.astro',
  publishing: { workspace: 'default' },
});
```

```ts
// sanity.config.ts
import { withMassicSchema } from '@massic/sections/sanity';
import { massicPublishingPlugin } from '@massic/sections/sanity/publishing';

// Add to the existing Sanity configuration.
plugins: [/* existing plugins */, massicPublishingPlugin()],
schema: { types: withMassicSchema(schemaTypes, { publishing: true }) },
```

Deploy the website and the Studio schema to the same Sanity project and dataset, then connect that destination in Massic
Web Channels and enable Web V2 publishing for it. Verify the site with `GET /api/massic-publishing`. Sites with standard routes get managed pages,
draft isolation, revision verification, and URL redirects through the injected Astro route.

### Enable Optimize for native pages

For new client templates, define the eligible URLs once in a module shared by Astro and Studio. Keep each original
`.astro` template outside `src/pages` and register it under its existing URL. A native template should render the whole
original page, including its layout. Other pages keep their existing routes.

```ts
// native-pages.ts
export const nativePages = { '/services/repair/': './src/templates/RepairPage.astro' };

// astro.config.ts (import nativePages from the shared module)
massic({ layout: './src/layouts/PageLayout.astro', publishing: { workspace: 'default' }, nativePages });

// sanity.config.ts (import the same nativePages)
schema: { types: withMassicSchema(schemaTypes, { publishing: true, nativePagePaths: Object.keys(nativePages) }) },
```

The wrapper renders the original template until a valid published replacement exists. It serves the replacement at the
same URL, reports its revision and can return the original page after a restore. Registered routes are served by the
Astro server even when publishing is disabled. Keep these routes out of ISR or other HTML caches that can hide a new
revision. Leave any independent `isReservedPath` protections in place for routes the site must never replace.

After deploying the site and Studio, check `/api/massic-publishing/?path=/services/repair/`. An eligible native page
reports `native: true` and `replaceable: true`. For a custom `sitePage` schema, use
`createMassicSitePagePathValidator({ nativePagePaths: Object.keys(nativePages), isReservedPath })` from
`@massic/sections/sanity` in the path field's `Rule.custom()` before any site-specific duplicate checks.

### Use custom route handlers

- If a native page needs its own Astro route handler, keep the route file, add its exact URL to
  `publishing.replacementPaths`, and use the resolver there. Set `publishing.catchAll: true` for a site's own root
  catch-all and pass `{ fallback: true }` to support earlier Massic pages too.

  ```astro
  ---
  import { MassicPage, resolveMassicPageRequest } from '@massic/sections/astro';

  const { page, redirect } = await resolveMassicPageRequest(Astro.url.pathname);
  if (redirect) return redirect;
  if (page?._rev) Astro.response.headers.set('X-Massic-Revision', page._rev);
  ---
  {page ? <MassicPage page={page} /> : <NativePage />}
  ```

- To publish to an existing blog, set `publishing.blogRoute` to its Astro route pattern, such as `/blog/[slug]`. Resolve
  `getMassicPublication(Astro.url.pathname)` before loading the post. Return `massicRedirectResponse(result.redirect)`
  for a move. When it returns `blogDocumentId`, query that exact document ID, and set `X-Massic-Revision` to the rendered
  post's `_rev`. Apply `massicLegacyDocumentFilter` to the fallback slug query and use the Massic hero and body rendering
  above.
- For a custom sitemap, include `getMassicPagePaths()` and `getMassicNativePagePaths()`, and remove paths returned by
  `getMassicMovedPaths()`, comparing without a trailing slash. Astro route discovery protects the site's other pages,
  endpoints and redirects.

## Publish a page or post

```bash
npx massic check   export.json --page /services/drain-cleaning/
npx massic publish export.json --page /services/drain-cleaning/ --dataset test --dry-run   # no token needed
npx massic publish export.json --page /services/drain-cleaning/ --dataset test
npx massic publish export.json --blog drain-cleaning-guide --dataset test
```

`publish` writes a **draft**. An editor reviews it and clicks Publish in Studio. It needs an **Editor** token in
`SANITY_API_WRITE_TOKEN`: keep it in 1Password or your shell, never in Git or Vercel. Re-publishing refuses if
someone edited the document in Studio; review the edits, then re-run with `--force`.

The site reads published content with `SANITY_PROJECT_ID`, `SANITY_DATASET` and an optional Viewer token in
`SANITY_API_TOKEN`, used on the server only.

## Options

```ts
massic({
  layout: './src/layouts/PageLayout.astro', // site layout for Massic pages and the guide; receives `metadata`
  pages: true, // serve Massic pages (default: true when `layout` is set)
  preset: 'astrowind', // 'astrowind' (default) | 'none'
  form: './src/components/MassicForm.astro', // contact-form sections; receives `section`
  guide: 'dev', // 'dev' (default) | true | false
});
```

If the site has its own root catch-all route (`src/pages/[...slug].astro`), Massic doesn't add its page route.
Call `getMassicPage(path)` from that route and render `<MassicPage page={page} />`.

Site-level choices live in `src/massic.config.ts`. All `render` keys are optional:

```ts
export default defineMassicConfig({
  sanity: { projectId: env.SANITY_PROJECT_ID ?? '', dataset: env.SANITY_DATASET || 'production' },
  isReservedPath: (path) => false, // extra paths to protect beyond the site's own routes
  render: {
    classes: {
      button: 'btn-primary', // the site's button classes
      buttonSecondary: 'btn-secondary',
      bandButton: 'btn-inverse', // buttons inside the call-to-action band, when the site has a dark-band style
      bandButtonSecondary: 'btn-ghost',
    },
    formFallback: { label: 'Request an estimate', href: '/contact/' }, // form sections without a form component
    band: 'full', // call-to-action band: 'contained' panel (default) or 'full' width like the site's own closer
    aligns: { 'contact:cta': 'center' }, // per-layout alignment; everything else follows the site (start)
  },
});
```

Sections start-align at the site's content edge unless an editor, `aligns` or `align` says otherwise. Match what
the site's own pages do: most left-align everything and center only a closing call to action.

## Theming

Sections read `--ms-*` tokens. The `astrowind` preset maps them from the template's `--aw-*` tokens and uses the
site's `btn-primary` / `btn-secondary` classes, so most sites need no CSS. To change one value:

```css
:root {
  --ms-heading-weight: 300;
}
```

Map spacing to the gap between the site's content sections (not its hero), and the `--ms-cta-*` tokens to its
closing call-to-action band. Open `/massic-guide/` in dev: its setup check flags unreadable button labels, sections
that miss the header edge and padding beyond the section spacing.

Full token list, widths and alignment: [TOKENS.md](./TOKENS.md).

## Updates and eject

Semver: minor releases add sections or tokens with defaults; major releases rename or remove things
([CHANGELOG](./CHANGELOG.md)). A site keeps working on its pinned version. `npx massic eject --write` copies the
source into `src/massic-sections/` and drops the dependency.

Working on the package itself: [CONTRIBUTING.md](./CONTRIBUTING.md).
