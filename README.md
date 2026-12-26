# @massic/sections

Publishes Massic page JSON to Sanity and renders it on an Astro site, styled by the site's own tokens.
Nothing in a Massic export controls styling. Published pages never call Massic.

Requires Astro 5+ (tested on 7), Sanity Studio v6.27+ or v7 and Node 22.12+.

## Install

```bash
npm i @massic/sections
npx massic init            # makes the changes, installs the Studio dependency, then runs the checks
npx massic init --dry-run  # shows the diff without writing anything
```

`init` reads the site first, plans every edit in memory, checks that each edited file still parses, and writes them
together. If any write fails, every file is put back. Running it again changes nothing. Edits are minimal text changes,
so your formatting and comments stay as they are:

- **Astro:** adds `massic({ layout, publishing: { workspace } })` to `astro.config`. Publishing is on for the whole
  site; there is no per-page setup. `astro.config` is the only Astro file edited. ISR settings, routes and pages stay.
- **Studio:** `types: withMassicSchema(schemaTypes, { publishing: true })`, `massicPublishingPlugin()`, and a
  "Massic pages" entry when `structure.ts` lists documents by hand. A separate Studio package gets the same
  `@massic/sections` version as the site, so both use one section catalog.
- **Config:** creates `src/massic.config.ts` using the Sanity project and dataset the site already reads, documents the
  env vars in `.env.example`, and adds a `check:massic` script.

`init` asks when it cannot tell, for example two layouts used equally or several Studios. Without a terminal, or with
`--yes`, it exits with code 2 and names the flag to pass (`--layout`, `--studio`, `--workspace`). Exit code 3 means it
found something it will not change on its own. The message names the file and the fix.

| Flag | |
| --- | --- |
| `--dry-run` | print the diff, write nothing |
| `--layout <file>` | layout component Massic pages render in |
| `--studio <dir>` / `--workspace <name>` | which Studio and workspace Massic publishes into |
| `--preset astrowind\|none` | theme preset (detected from the site's tokens) |
| `--edge-middleware off\|keep` | the Vercel adapter's `edgeMiddleware` must be off for publishing |
| `--yes` | take the recommended answers, never prompt |
| `--skip-install` | do not install the Studio dependency |

### Upgrading from earlier publishing setups

`init` migrates what earlier versions and the publishing pilot needed:

- `nativePages`: each template is moved back to its route under `src/pages` (relative imports are re-pointed), and the
  option and its ISR `exclude` entries are removed.
- `catchAll`, `replacementPaths` and a `process.env.MASSIC_*` switch around `publishing` (including the matching
  `isr: !flag && …`) are removed. Every page is replaceable now.
- Hand-written `src/pages/api/massic-publishing.ts` and `src/pages/[...massicPath].astro` are deleted, together with the
  helpers only they imported. The site profile they reported is kept.
- A Studio `massic-publishing` module (route type, publication fields, guarded publish action) is replaced by the
  package plugin and `publishing: true`.

Route files that call `resolveMassicPageRequest` keep working.

## How publishing works

The integration adds Astro middleware and an internal render route. On each page request it looks up the Sanity route
claim for that exact URL. A valid published page renders in the site layout, with the same URL and status 200, the
site's canonical, `X-Massic-Revision` and `Cache-Control: no-store`. Without a claim the site's own response is
returned unchanged. That also happens when the claim is invalid or Sanity is unreachable. Every response is tagged
`X-Massic-Publishing: published | original | legacy` so checks can see the URL went through the runtime.

This covers new URLs, the homepage, server-rendered pages, Sanity-backed pages, catch-all routes and prerendered
pages. Massic never serves API routes, `/_*` paths, the Studio, redirects, `/404` and `/500`, paths matched by the
site's endpoints, URLs served by HTML files in `public/`, or anything `isReservedPath` returns. Keep `isReservedPath`
for URLs Massic must never publish: site pages no longer need it to avoid collisions. Published URLs are added to the site's `sitemap.xml` (or
`sitemap-0.xml`), and URLs moved by Massic are removed from it.

On Vercel (`@astrojs/vercel` 8–11) the build step rewrites `.vercel/output/config.json` so published pages are never
hidden by a cache. Page routes are routed to the request-time function instead of ISR, and prerendered pages go to
the function with their built HTML bundled as the fallback. Unmatched URLs reach the function, so a new page can return
200. API routes, assets and images keep the adapter's routing. The result is recorded in
`.vercel/output/massic-routing.json`. On other adapters, request-time routes are publishable and prerendered pages
are not.

A published blog post uses the site's own blog sidebar when `src/components/blog/BlogSidebar.astro` exists (see
[Blog posts](#blog-posts)).

## Connect Massic Web V2 publishing

1. Deploy the Studio schema (`cd studio && npx sanity schema deploy`, or `sanity deploy`).
2. Set `SANITY_PROJECT_ID` and `SANITY_DATASET` (plus a Viewer `SANITY_API_TOKEN` for a private dataset) in the
   deployment, then deploy the site.
3. Connect the site in Massic Web Channels. Massic reads `GET /api/massic-publishing`. For up to 100 URLs it uses
   `POST /api/massic-publishing` with `{ "paths": [...] }`. Each response gives the site's catalog and, per URL,
   whether it is publishable, what blocks it and how to fix that, the route kind, and whether a publish replaces,
   updates or creates a page.
4. Check the deployment:

   ```bash
   npx massic doctor --site https://www.example.com
   npx massic doctor --site https://preview-url.vercel.app --bypass "$VERCEL_AUTOMATION_BYPASS_SECRET"
   ```

   `doctor --site` reads the sitemap (or the homepage links when the sitemap is empty), asks the endpoint about every
   URL, and fetches each one. It reports blocked URLs with the fix, non-200 responses, `noindex` pages, canonicals
   that point elsewhere, and pages that skip the publishing runtime (still cached). It also checks that unknown URLs
   return 404 and the internal render route is closed.

### Custom route handlers

- For a custom sitemap, include `getMassicPublishedPaths()` and remove `getMassicMovedPaths()`, comparing without a
  trailing slash.

### Website elements

Massic Web V2 saves the reviewed form, map, or embed configuration with the Sanity section. Live pages use that
snapshot; editing or deleting the Profile element does not change an already published page. Update both the site
package and the deployed Studio schema before publishing pages that use these elements.

- Maps use a saved keyless Google Maps embed URL, or the saved location name and address. They do not use a Massic
  key. The site's existing `location_map` consent resolver still controls whether the iframe loads.
- Forms use the saved fields and steps in the selected layout. A form's saved Submission path (such as
  `/api/leads`) is published with the snapshot and takes precedence over the site default. For forms without
  a path, set `render.managedFormAction` in `src/massic.config.ts` to a same-origin path such as `env.MASSIC_FORM_ACTION`.
  The site owns validation, spam protection, lead storage and notifications. Keep credentials server-side.
  The publishing capabilities distinguish saved per-form paths from forms that require a site default.
  The renderer posts JSON `{ name, fields }`, where `name` is the saved form name and `fields` is keyed by field ID.
  Single values are strings, a standalone checkbox is a boolean, and checkbox groups are arrays of choice values.
  Unavailable linked fields are omitted. Return a 2xx response only after accepting the lead; a redirect or failure
  keeps the form open so the visitor can retry.
- Embeds render inline only when the site approves that hostname with `render.embedProviders`; otherwise the section
  shows a link to the saved HTTPS destination. The site's CSP still applies.

### Blog posts

A URL of the form `/blog/<slug>/` publishes a blog post and every other URL publishes a page. Massic proposes
`/blog/<slug>/` for a new editorial page, and an optimized page keeps the kind of its existing URL.

A published Massic blog post renders inside the site layout with the site's own blog sidebar, with no template
changes. It is a `blogPost` document, so a blog index that lists every `blogPost` shows it with the site's own posts. The integration uses `src/components/blog/BlogSidebar.astro` when it exists and renders it twice:
`<BlogSidebar toc={toc} />` beside the article from 64rem, and `<BlogSidebar variant="inline" toc={toc} />` at the
top of the article. `toc` is `{ id, title }[]` from the section headings, and each heading carries its `id`. The
sidebar shows and hides each variant at its own breakpoints. Without that file, the post renders full width.

The post header is the library's blog hero: the date, author and reading time, the title, and the excerpt. A site can
replace it with `src/components/blog/BlogHero.astro`, which receives `page` (the post data), `meta` (`date`,
`dateLabel`, `author`, `excerpt`, `minutes`) and `hero` (the Massic hero section when the post has one). Restart the dev
server after adding this file, because the integration checks for it at startup. Article text is sized from the
`--ms-article-*` tokens (see [TOKENS.md](TOKENS.md)), so a site sets only the body size to scale the whole article.

Open `/massic-guide/` on the dev server to see every section in your site's styles, with a setup check.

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
  publishing: {
    workspace: 'default', // Studio workspace name from sanity.config
    profile: 'standard', // schema profile Massic maps fields with
    studioPath: '/studio', // an embedded Studio route (detected)
    legacyPages: true, // serve unclaimed Massic pages from before 0.6 where the site has nothing
  },
});
```

With publishing off and its own root catch-all route (`src/pages/[...slug].astro`), Massic doesn't add its page route.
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

### Site-owned widgets and public maps

Add optional resolvers to `render` in `src/massic.config.ts`:

```ts
render: {
  widgetResolvers: {
    booking_tool: () => ({ label: 'Book an appointment', href: 'https://booking.example.com/visit' }),
    service_area_map: () => ({ label: 'View coverage', href: '/service-area/' }),
  },
  embedProviders: {
    'booking.example.com': (url) =>
      url.href === 'https://booking.example.com/visit' ? 'https://booking.example.com/embed/visit' : undefined,
  },
},
```

For legacy v3 selectors (`contact_form`, `quote_form`, `booking_form`, `newsletter_form`, `event_registration_form`),
booking and coverage, a resolver receives the section fields. Return a site-approved link, not HTML or a URL
copied from content. A matching `embedProviders` entry can also return an HTTPS iframe URL. Validate the exact
destination and construct the iframe URL on a trusted provider origin. Without a resolved link, forms use the
integration's `form` component or `formFallback`. Other layouts retain their copy and actions.

For `location_map`, pass `widgets: { [instanceId]: { location_map: { name, address, googlePlaceId } } }` to
conversion after public approval. Deploy the matching Studio schema before publishing. Only `address` is required.
Never include private or hidden locations, credentials, or GBP resource IDs. Only supply a verified Google Place ID.
Astro embeds the approved address from `mapLocation` automatically. No API key or location resolver is needed.
Generated copy alone cannot enable a pin. A `service_area_map` never uses this adapter.
The keyless `maps.google.com/maps?output=embed` format is not a documented Embed API contract and may show
the building rather than the business. Get directions uses the verified Place ID when available.

Allow `https://maps.google.com` and `https://www.google.com` in CSP `frame-src`. Remove old key-based
`location_map` resolvers when upgrading: their keys are ignored, but returning `undefined` still hides the iframe.
If consent is required, configure `widgetResolvers.location_map` to return `true` only after consent. Use
`location_map: () => false` for directions only on static sites without a consent gate. Lazy loading is not consent.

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

### Automatic client updates

Every `@massic/sections` release automatically opens a PR on each enrolled client repo, verifies both
Astro and Studio builds, auto-merges, confirms Vercel serves the new version, and deploys Sanity Studio.

#### Enroll a new client repo

1. **Scaffold the workflow** in the client repo and pin the exact version in both manifests:
   ```bash
   npx massic init --auto-updates
   ```
   Commit `.github/workflows/massic-updates.yml` (if needed, align both `package.json` files with
   `npm install --save-exact @massic/sections@VERSION`).
2. **Grant GitHub App access:** Open the **Massic Sections Release** GitHub App installation settings,
   add the repo under **Repository access**, and save.
3. **Enable auto-merge + required check** on the client repo:
   - **Settings → General → Pull Requests:** enable **Allow auto-merge**.
   - **Settings → Rules (or Branch protection on `main`):** require **`massic / Verify Massic update`**.
4. **Add 1 variable + 1 secret** in **Settings → Secrets and variables → Actions**:
   - **Variable** `MASSIC_SITE_URL`: production origin (e.g. `https://example.com`). Sanity project and
     dataset are auto-detected from `${MASSIC_SITE_URL}/api/massic-publishing`.
   - **Secret** `SANITY_AUTH_TOKEN`: project-scoped Sanity Deploy Studio token.
     - *How to get it:* [sanity.io/manage](https://www.sanity.io/manage) → select project → **API → Tokens → Add API token** → choose **Deploy Studio** (or **Editor** if Deploy Studio isn't listed) → copy token.
   - *(Optional variable)* `SANITY_STUDIO_HOSTNAME`: only set this if deploying to a different Studio
     hostname than `studioHost` in `studio/sanity.cli.ts` (for example, a staging/test fork).
5. **Allow the GitHub org/owner (one time per org):** If the repo lives in a new GitHub org/account not
   yet in `allowedOwners` in `rollout-clients.json`, add that org/username once. Every enrolled repo
   under an allowed owner is auto-discovered automatically — no per-repo registration needed.

To retry a Studio deploy after fixing a secret, click **Run workflow** on `Massic updates` (`main`).
To pause or roll back a client, add it to `exclude` in `rollout-clients.json` (or disable auto-merge),
restore the previous Vercel deployment, and redeploy Studio from that commit.

Semver: minor releases add sections or tokens with defaults; major releases rename or remove things
([CHANGELOG](./CHANGELOG.md)). A site keeps working on its pinned version. `npx massic eject --write` copies the
source into `src/massic-sections/` and drops the dependency.

Working on the package itself: [CONTRIBUTING.md](./CONTRIBUTING.md).
