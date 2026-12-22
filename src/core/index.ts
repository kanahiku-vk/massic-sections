// Runtime-neutral exports. The converter (`./convert.ts`) needs Node and is imported directly by the CLI.
export {
  catalog,
  isMassicSection,
  registryVersion,
  sectionIdForType,
  sectionIds,
  sectionType,
  v3Catalog,
  v3Section,
} from './catalog.ts';
export type { MapLocation } from './convert.ts';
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
export {
  MS_COLOR_SCALE_NAMES,
  MS_LAYOUT_NAMES,
  MS_MOTION_NAMES,
  MS_SEMANTIC_COLOR_NAMES,
  MS_SHADES,
  MS_TYPOGRAPHY_NAMES,
  MS_VARIABLE_NAMES,
  msVariablesToCss,
  msVariablesToStyle,
  type MsShade,
  type MsVariableName,
  type MsVariables,
} from './tokens.ts';
