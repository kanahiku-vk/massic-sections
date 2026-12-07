// What a blog post's hero shows beyond its title: publication date, author, reading time and excerpt.
// Used by the default blog hero and passed to a site's `components/blog/BlogHero.astro`.
import type { MassicPageData } from './content.ts';

export interface BlogMeta {
  /** ISO timestamp from the post, when it has a valid one. */
  date?: string;
  /** The date as readers see it, e.g. "Dec 3, 2026". Dates are shown in UTC so they never shift a day. */
  dateLabel?: string;
  author?: string;
  excerpt?: string;
  /** Whole minutes at about 200 words a minute, at least 1. */
  minutes: number;
}

const WORDS_PER_MINUTE = 200;

/** Words in the post's rich text, counted from its spans. Headings and list items are counted through their spans too. */
export function readingMinutes(blocks: readonly unknown[]): number {
  let words = 0;
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
    } else if (value && typeof value === 'object') {
      const record = value as Record<string, unknown>;
      if (record._type === 'span' && typeof record.text === 'string') {
        words += record.text.split(/\s+/).filter(Boolean).length;
      } else {
        for (const item of Object.values(record)) visit(item);
      }
    }
  };
  visit(blocks);
  return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
}

export function blogMeta(page: MassicPageData): BlogMeta {
  const time = typeof page.publishDate === 'string' ? Date.parse(page.publishDate) : Number.NaN;
  const valid = Number.isFinite(time);
  const author = typeof page.author === 'string' ? page.author.trim() : '';
  const excerpt = typeof page.excerpt === 'string' ? page.excerpt.trim() : '';
  return {
    date: valid ? new Date(time).toISOString() : undefined,
    dateLabel: valid
      ? new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(time))
      : undefined,
    author: author || undefined,
    excerpt: excerpt || undefined,
    minutes: readingMinutes(page.sections ?? []),
  };
}
