# Contributing

## Add a section

1. Add the entry to `src/core/catalog.ts`: title, `[layout, mode]`, fields, config. A new mode goes in
   `layoutModes` and its layout; a genuinely new shape gets a new layout in `src/astro/layouts/` registered in
   `src/astro/render.ts` (and a default width in `defaultWidths` if it should not fill the container).
2. Studio schemas and the converter are generated from the catalog.
3. Add an instance to `src/fixtures/all-sections.json`, then `npm test` and `npm run check:css`. Release as a minor.

## Develop

### Release automation

Use conventional commits on `main` (`fix:`, `feat:`, or a breaking-change footer). Release Please opens
a release PR and enables squash auto-merge. Require the package CI checks on `main` before enabling
auto-merge. Install a dedicated GitHub App on this repository and enrolled client repositories with Contents,
Issues and Pull Requests read/write access. Set its ID in `RELEASE_APP_ID` and its private key in
`RELEASE_APP_PRIVATE_KEY` in GitHub Actions. Set the npm trusted publisher for this repository to
workflow `release.yml` and environment `npm`. After publishing, `release.yml` automatically triggers
`rollout.yml` to roll out the new version across `rollout-clients.json` (`canary` first, then `production`).
For a failed npm publish, rerun the workflow on `main` with the existing release tag.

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
3. **Convert.** Markdown in rich fields becomes Portable Text, links pass `safeHref`, media becomes Sanity references
   (placeholders become warnings), keys and draft ids are deterministic, and the draft is stamped with a content hash
   so re-imports detect editor changes. Short text fields stay strings and keep their inline Markdown.
4. **Render.** `MassicSection` looks the `_type` up, picks the layout and mode, sets width/alignment and wraps it in
   the site container. 13 layouts are built from 8 primitives (`Panel`, `Title`, `RichText`, `Inline`, `Card`,
   `Actions`, `Link`, `Media`). `Inline` renders a short field's inline Markdown (bold, italic, code, links, breaks).
   The hero renders the page's only `h1`; section titles are `h2`, item titles `h3`.
   Accordions are native `<details>`; tabs and the filterable grid add a small inline script and degrade to all
   panels visible.

