/** Adds Massic's new pages to a site's own `<urlset>` sitemap and drops URLs that moved. Index sitemaps are untouched. */
export class MassicSitemap {
  static readonly urlBlock = /<url>[\s\S]*?<\/url>\s*/g;
  static readonly loc = /<loc>\s*([^<]+?)\s*<\/loc>/;

  readonly #xml: string;
  readonly #fallbackOrigin: string;
  readonly #trailingSlash: 'always' | 'never';

  constructor(xml: string, fallbackOrigin: string, trailingSlash: 'always' | 'never') {
    this.#xml = xml;
    this.#fallbackOrigin = fallbackOrigin;
    this.#trailingSlash = trailingSlash;
  }

  static bare(path: string) {
    return path.replace(/\/$/, '') || '/';
  }

  static escape(value: string) {
    return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  static unescape(value: string) {
    return value
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, '&');
  }

  /** `published` and `moved` are bare paths (no trailing slash). */
  update(published: readonly string[], moved: readonly string[]): string {
    if (!/<urlset[\s>]/.test(this.#xml) || !this.#xml.includes('</urlset>')) return this.#xml;
    const listed = new Set<string>();
    let origin: string | undefined;
    const movedPaths = new Set(moved);
    const kept = this.#xml.replace(MassicSitemap.urlBlock, (block) => {
      const loc = MassicSitemap.loc.exec(block)?.[1];
      if (!loc) return block;
      try {
        const url = new URL(MassicSitemap.unescape(loc));
        origin ??= url.origin;
        const path = MassicSitemap.bare(url.pathname);
        if (movedPaths.has(path)) return '';
        listed.add(path);
      } catch {
        // Keep entries this class cannot read.
      }
      return block;
    });
    const base = origin ?? this.#fallbackOrigin;
    const additions = published
      .filter((path) => !listed.has(path) && !movedPaths.has(path))
      .map((path) => {
        const publicPath = path === '/' || this.#trailingSlash === 'never' ? path : `${path}/`;
        return `  <url>\n    <loc>${MassicSitemap.escape(new URL(publicPath, base).href)}</loc>\n  </url>\n`;
      });
    if (!additions.length) return kept;
    const end = kept.lastIndexOf('</urlset>');
    return `${kept.slice(0, end)}${additions.join('')}${kept.slice(end)}`;
  }
}
