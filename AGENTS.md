# Agent instructions

Read [README.md](./README.md) and [CONTRIBUTING.md](./CONTRIBUTING.md) first. `PLAN.md`, when present, is the internal plan and is not in Git.

```
npm test            # fixtures, catalog ↔ Studio ↔ layouts, render every section through the integration
npm run check:css   # token table in TOKENS.md ↔ massic.css ↔ presets
npm run build       # tsc → dist (core, sanity, integration, cli)
```

- No site colours, fonts or sizes in `src/`. Every visual value is an `--ms-*` token with a neutral fallback,
  resolved once on `.ms-block` as `--_ms-*`. New tokens go in the TOKENS.md table.
- All library CSS stays inside `@layer components`.
- Layout and mode come from `src/core/catalog.ts`; add a mode before adding a layout.
- `.astro` files and `src/astro/**/*.ts` ship as source. Anything Node loads directly (core, sanity, integration,
  cli) must compile with `tsconfig.build.json`.
- Keep schema field names stable within a major version.
