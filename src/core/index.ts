// Runtime-neutral exports. The converter (`./convert.ts`) needs Node and is imported directly by the CLI.
export { catalog, isMassicSection, registryVersion, sectionIdForType, sectionIds, sectionType } from './catalog.ts';
export type { LayoutName, SectionId } from './catalog.ts';
export { defineMassicConfig, defaultDocuments } from './config.ts';
export type {
  DocumentNames,
  MassicConfig,
  MassicConfigInput,
  SectionAlign,
  SectionBand,
  SectionWidth,
  SiteClasses,
} from './config.ts';
export { proposedPublishingPath, publishingTarget } from './contract.ts';
export type { MassicArtifact, MassicAssemblySection, PublishingTarget } from './contract.ts';
export {
  assignHeadingIds,
  collectHeadings,
  headingIdMap,
  sectionHeading,
  sectionHeadings,
  sectionWordCount,
  type Heading,
  type HeadingWithId,
} from './headings.ts';
export { massicBlogFields } from './queries.ts';
export {
  PublishingEligibility,
  type BlockReason,
  type EligibilityRules,
  type PathEligibility,
  type RouteKind,
  type SiteRoute,
} from './eligibility.ts';
export {
  normalizePublishingPath,
  publishingEndpoint,
  publishingProtocol,
  publishingRouteId,
  publishingStateHeader,
} from './publishing.ts';
export { object, pagePath, records, safeHref, text, webUrl, type Data, type Section } from './links.ts';
