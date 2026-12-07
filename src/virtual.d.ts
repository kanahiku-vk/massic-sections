declare module 'virtual:massic/options' {
  const options: import('./astro/types').RenderOptions;
  export default options;
}

declare module 'virtual:massic/config' {
  const config: import('./core/config').MassicConfig;
  export default config;
  /** Whether the site has its own `src/pages/404.astro`. */
  export const hasNotFoundPage: boolean;
}

declare module 'virtual:massic/layout' {
  const Layout: import('astro/runtime/server/index.js').AstroComponentFactory | undefined;
  export default Layout;
}

declare module 'virtual:massic/blog-sidebar' {
  const BlogSidebar: import('astro/runtime/server/index.js').AstroComponentFactory | undefined;
  export default BlogSidebar;
}

declare module 'virtual:massic/blog-hero' {
  const BlogHero: import('astro/runtime/server/index.js').AstroComponentFactory | undefined;
  export default BlogHero;
}

declare module 'virtual:massic/publishing' {
  const publishing: import('./astro/publishing').MassicPublishingSettings | null;
  export default publishing;
  export const rendererVersion: string;
  export const nativePagePaths: readonly string[];
}

declare module 'virtual:massic/native-pages' {
  const pages: ReadonlyMap<string, () => Promise<import('astro/runtime/server/index.js').AstroComponentFactory>>;
  export default pages;
}
