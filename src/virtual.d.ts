declare module 'virtual:massic/options' {
  const options: import('./astro/types').RenderOptions;
  export default options;
}

declare module 'virtual:massic/guide-layout' {
  const Layout: import('astro/runtime/server/index.js').AstroComponentFactory | undefined;
  export default Layout;
}
