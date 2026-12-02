import { defaultDocuments } from './config.ts';

/** GROQ fields to add to a blog post query so Massic posts get their hero and generated meta tags. */
export const massicBlogFields = `seoTitle, seoDescription, "${defaultDocuments.hero}": ${defaultDocuments.hero}[]{...}`;
