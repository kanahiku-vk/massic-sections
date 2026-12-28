// Infer section registry v3. Variants share field definitions, never registry IDs.
import type { Field, Fields } from './catalog.ts';
const string: Field = { kind: 'string' },
  text: Field = { kind: 'text' },
  number: Field = { kind: 'number' },
  boolean: Field = { kind: 'boolean' },
  image: Field = { kind: 'image' },
  video: Field = { kind: 'video' },
  button: Field = { kind: 'button' },
  pageLink: Field = { kind: 'pageLink' };
const req = (field: Field): Field => ({ ...field, required: true });
const site = (field: Field): Field => ({ ...field, readOnly: true });
const choice = (...values: string[]): Field => ({ kind: 'choice', values });
const group = (fields: Fields): Field => ({ kind: 'group', fields });
const items = (fields: Fields, min: number, max?: number): Field => ({ kind: 'items', fields, min, max });
// Variants keep the original list limits and saved fields without changing their siblings.
function withItemFields(base: Fields, fields: Fields, name = 'items'): Fields {
  const field = base[name];
  if (field?.kind !== 'items') throw new Error(`Expected an object list for ${name}`);
  return { ...base, [name]: { ...field, fields: { ...field.fields, ...fields } } };
}
const list = (of: 'string' | 'number' | 'image' | 'button', min: number, max: number): Field => ({
  kind: 'list',
  of,
  min,
  max,
});
function layout(title: string, fields: Fields) {
  return { title, fields, config: {} as Fields };
}
const heroMediaShowcaseFields: Fields = {
  eyebrow: string,
  heading: req(string),
  body: text,
  cta_refs: req(list('button', 1, 2)),
  media: req(list('image', 1, 6)),
};
const headerCompactFields: Fields = {
  eyebrow: string,
  heading: req(string),
  body: text,
  cta_refs: list('button', 0, 2),
  breadcrumb: site(items({ label: site(req(string)), link_ref: site(req(pageLink)) }, 0, 4)),
};
const headerEditorialFields: Fields = {
  breadcrumb: site(items({ label: site(req(string)), link_ref: site(req(pageLink)) }, 0, 3)),
  heading: req(string),
  author_name: site(string),
  author_image_ref: site(image),
  date: site(string),
  read_time: site(string),
  image_ref: image,
};
const headerImageFields: Fields = {
  eyebrow: string,
  heading: req(string),
  body: text,
  cta_refs: list('button', 0, 2),
  image_ref: req(image),
};
const textArticleSidebarFields: Fields = {
  body: req(text),
  authors: items({ name: req(string), role: string, image_ref: image }, 0, 4),
  newsletter_text: string,
  form_ref: choice('newsletter_form'),
};
const textTwoColumnFields: Fields = {
  heading: string,
  items: req(items({ icon: string, heading: req(string), body: req(text), cta_refs: list('button', 0, 2) }, 2, 2)),
};
const splitFeatureListFields: Fields = {
  eyebrow: string,
  heading: req(string),
  body: text,
  cta_refs: list('button', 0, 2),
  items: req(items({ icon: string, title: req(string), description: text }, 3, 6)),
  image_ref: image,
};
const splitImageTextFields: Fields = {
  eyebrow: string,
  heading: req(string),
  body: text,
  cta_refs: list('button', 0, 2),
  image_ref: req(image),
  extras: items({ icon: string, title: string, text: string }, 0, 4),
};
const gridCardsFields: Fields = {
  heading: string,
  body: text,
  items: req(items({ title: req(string), description: req(text), link_ref: pageLink }, 3, 8)),
  chips_title: string,
  chips: items({ label: req(string), link_ref: req(pageLink) }, 0, 6),
  view_all_ref: pageLink,
};
const gridFeatureRowsFields: Fields = {
  eyebrow: string,
  heading: req(string),
  body: text,
  cta_refs: list('button', 0, 1),
  items: req(items({ image_ref: image, title: req(string), description: text, link_ref: req(pageLink) }, 2, 5)),
  media_ref: req(image),
};
const projectRowsFields = {
  ...withItemFields(gridFeatureRowsFields, { tags: list('string', 0, 6) }),
  media_ref: image,
  view_all_ref: pageLink,
};
const gridIconCardsFields: Fields = {
  heading: string,
  items: req(
    items({ icon: req(string), title: req(string), description: req(text), cta_refs: list('button', 0, 2) }, 2, 6)
  ),
};
const iconFeaturesFields = { ...gridIconCardsFields, eyebrow: string, body: text, cta_refs: list('button', 0, 2) };
const gridImageCardsFields: Fields = {
  heading: string,
  items: req(items({ image_ref: req(image), title: req(string), description: req(text), link_ref: pageLink }, 2, 6)),
};
const gridLinkTilesFields: Fields = {
  eyebrow: string,
  heading: req(string),
  body: text,
  items: req(items({ label: req(string), link_ref: req(pageLink), image_ref: image }, 4, 15)),
  cta_refs: list('button', 0, 1),
};
const gridProductCardsFields: Fields = {
  eyebrow: string,
  heading: req(string),
  body: text,
  items: req(
    items(
      { image_ref: image, category: string, name: req(string), price: string, description: text, link_ref: pageLink },
      3,
      12
    )
  ),
  filter_tabs: list('string', 0, 6),
  cta_refs: list('button', 0, 1),
};
const bentoFeaturesFields: Fields = {
  eyebrow: string,
  heading: string,
  body: text,
  items: req(
    items(
      {
        title: req(string),
        emphasis: boolean,
        description: req(text),
        eyebrow: string,
        icon: string,
        image_ref: image,
        cta_refs: list('button', 0, 2),
      },
      3,
      6
    )
  ),
};
const bentoMediaFields: Fields = {
  eyebrow: string,
  heading: req(string),
  body: text,
  items: req(
    items(
      { kind: req(choice('image', 'text')), image_ref: image, icon: string, title: string, description: text },
      4,
      6
    )
  ),
};
const listNumberedFields: Fields = {
  items: req(items({ title: req(string), description: req(text) }, 2, 8)),
  heading: string,
};
const peopleProfileGridFields: Fields = {
  eyebrow: string,
  heading: req(string),
  body: text,
  cta_refs: list('button', 0, 1),
  items: req(
    items({ image_ref: req(image), name: req(string), role: req(string), bio: text, link_ref: pageLink }, 2, 8)
  ),
};
const teamSocialFields = withItemFields(peopleProfileGridFields, {
  social_links: items({ platform: string, link_ref: pageLink }, 0, 6),
});
const teamHiringFields = { ...teamSocialFields, hiring_heading: string, hiring_body: text };
const processStepsFields: Fields = {
  eyebrow: string,
  heading: req(string),
  body: text,
  items: req(items({ title: req(string), description: req(text) }, 3, 6)),
  note: string,
  cta_refs: list('button', 0, 2),
  image_ref: image,
};
const processVerticalTimelineFields: Fields = {
  eyebrow: string,
  heading: req(string),
  body: text,
  cta_refs: list('button', 0, 2),
  items: req(items({ label: req(string), title: req(string), description: req(text), icon: string }, 3, 6)),
};
const proofKpiStripFields: Fields = {
  eyebrow: string,
  heading: req(string),
  body: text,
  items: req(items({ value: req(string), label: req(string) }, 3, 4)),
  cta_refs: list('button', 0, 2),
};
const proofLogoWallFields: Fields = {
  heading: string,
  items: req(items({ logo_ref: req(image), name: req(string), description: text }, 4, 12)),
};
const proofRatingCardsFields: Fields = {
  heading: string,
  body: text,
  items: req(
    items(
      { platform: req(string), rating: req(number), review_count: number, description: text, link_ref: pageLink },
      2,
      4
    )
  ),
  cta_refs: list('button', 0, 1),
};
const proofStatCardsFields: Fields = {
  eyebrow: string,
  heading: req(string),
  body: text,
  cta_refs: list('button', 0, 2),
  items: req(items({ value: req(string), title: req(string), description: req(text) }, 2, 4)),
};
const testimonialCardsFields: Fields = {
  eyebrow: string,
  heading: req(string),
  body: text,
  items: req(
    items(
      { quote: req(text), name: req(string), role: string, rating: number, image_ref: image, logo_ref: image },
      2,
      6
    )
  ),
};
const testimonialCarouselFields: Fields = {
  heading: string,
  items: req(items({ quote: req(text), name: req(string), role: string, image_ref: image, logo_ref: image }, 2, 8)),
};
const testimonialCaseStudyFields: Fields = {
  eyebrow: string,
  heading: req(string),
  body: text,
  image_ref: req(image),
  quote: text,
  quote_name: text,
  stats: items({ value: req(string), label: req(string) }, 0, 3),
  link_ref: pageLink,
};
const testimonialFeaturedFields: Fields = {
  quote: req(text),
  name: req(string),
  role: string,
  image_ref: image,
  logo_ref: image,
  rating: number,
};
const mediaBeforeAfterFields: Fields = {
  eyebrow: string,
  heading: req(string),
  body: text,
  items: req(items({ before_image_ref: req(image), after_image_ref: req(image), caption: string }, 1, 4)),
  points: items({ title: req(string), description: text }, 0, 3),
};
const mediaCarouselFields: Fields = {
  heading: string,
  body: text,
  items: req(items({ image_ref: req(image), label: string }, 3, 12)),
};
const mediaGalleryFields: Fields = {
  heading: string,
  body: text,
  items: req(items({ image_ref: req(image), caption: string }, 3, 12)),
};
const mediaVideoFields: Fields = {
  eyebrow: string,
  heading: req(string),
  body: text,
  cta_refs: list('button', 0, 1),
  video_ref: req(video),
  poster_ref: image,
};
const pricingCardsFields: Fields = {
  eyebrow: string,
  heading: req(string),
  body: text,
  items: req(
    items(
      {
        icon: string,
        name: req(string),
        price: req(string),
        price_note: string,
        inclusions: req(list('string', 1, 6)),
        cta_refs: req(list('button', 1, 1)),
        featured: boolean,
      },
      2,
      4
    )
  ),
};
const interactionAccordionFields: Fields = {
  eyebrow: string,
  heading: req(string),
  body: text,
  items: req(items({ question: req(string), answer: req(text) }, 3, 10)),
  footer_heading: string,
  footer_body: text,
  cta_refs: list('button', 0, 1),
};
const interactionTabsFields: Fields = {
  eyebrow: string,
  heading: req(string),
  body: text,
  items: req(items({ icon: string, title: req(string), description: req(text), image_ref: req(image) }, 2, 5)),
  cta_refs: list('button', 0, 2),
};
const navigationCategoryListFields: Fields = {
  eyebrow: string,
  heading: req(string),
  body: text,
  groups: req(
    items(
      {
        label: string,
        items: req(items({ icon: string, title: req(string), description: text, link_ref: req(pageLink) }, 2, 8)),
      },
      2,
      4
    )
  ),
};
const navigationFeaturedLinksFields: Fields = {
  eyebrow: string,
  heading: req(string),
  body: text,
  items: req(items({ label: string, title: req(string), image_ref: image, link_ref: req(pageLink) }, 3, 6)),
};
const postMetadata = { author_name: site(string), author_image_ref: site(image), date: site(string) };
const filterableCardFields: Fields = {
  image_ref: req(image),
  category: req(string),
  title: req(string),
  description: req(text),
  link_ref: req(pageLink),
  ...postMetadata,
};
const blogPostFields = { ...filterableCardFields, read_time: site(string) };
const navigationFilterableGridFields: Fields = {
  eyebrow: string,
  heading: req(string),
  body: text,
  filters: req(list('string', 2, 8)),
  items: req(items(blogPostFields, 2, 12)),
};
const navigationRelatedCardsFields: Fields = {
  eyebrow: string,
  heading: req(string),
  body: text,
  items: req(
    items({ image_ref: image, icon: string, title: req(string), description: text, link_ref: req(pageLink) }, 2, 4)
  ),
  view_all_ref: pageLink,
};
const blogCardsFields = withItemFields(navigationRelatedCardsFields, { category: string, read_time: site(string) });
const blogAuthorCardsFields = withItemFields(blogCardsFields, postMetadata);
const locationCardsFields: Fields = {
  eyebrow: string,
  heading: req(string),
  body: text,
  items: req(
    items(
      {
        image_ref: image,
        label: string,
        name: req(string),
        address: req(string),
        phone: string,
        hours: items({ day: req(string), time: req(string) }, 0, 3),
        link_ref: req(pageLink),
        cta_refs: list('button', 0, 2),
      },
      1,
      12
    )
  ),
};
const locationContactDetailsFields: Fields = {
  eyebrow: string,
  heading: req(string),
  body: text,
  items: req(items({ icon: string, label: req(string), text: req(string), link_ref: pageLink }, 3, 4)),
};
const locationCoverageFields: Fields = {
  eyebrow: string,
  heading: req(string),
  body: text,
  items: req(items({ label: req(string), link_ref: pageLink }, 2, 20)),
  view_all_ref: pageLink,
  map_ref: choice('service_area_map'),
};
const conversionCtaBandFields: Fields = {
  heading: req(string),
  body: text,
  cta_refs: req(list('button', 1, 2)),
  image_ref: image,
};
const conversionFormModalFields: Fields = {
  heading: req(string),
  body: text,
  form_ref: req(choice('contact_form', 'quote_form', 'booking_form', 'newsletter_form', 'event_registration_form')),
};
const conversionLeadFormFields: Fields = {
  eyebrow: string,
  heading: req(string),
  body: text,
  form_ref: req(choice('contact_form', 'quote_form', 'booking_form', 'newsletter_form', 'event_registration_form')),
  map_ref: choice('location_map'),
  details: items({ label: req(string), text: req(string) }, 0, 4),
};
const conversionMultiStepFormFields: Fields = {
  form_ref: req(choice('contact_form', 'quote_form', 'booking_form', 'newsletter_form', 'event_registration_form')),
  // Old artifacts provided copy-only steps here. Named forms own their real steps.
  steps: items({ heading: req(string), body: text }, 2, 5),
  image_ref: image,
};
const conversionSplitCtaFields: Fields = {
  heading: req(string),
  body: text,
  cta_refs: req(list('button', 1, 2)),
  image_ref: req(image),
};
const careersAccordionFields: Fields = {
  eyebrow: string,
  heading: req(string),
  body: text,
  groups: req(
    items(
      {
        title: req(string),
        jobs: req(
          items(
            { title: req(string), location: req(string), description: req(text), apply_link_ref: req(pageLink) },
            1,
            6
          )
        ),
      },
      1,
      5
    )
  ),
};
const careersJobCardsFields: Fields = {
  eyebrow: string,
  heading: req(string),
  body: text,
  groups: req(
    items(
      {
        title: req(string),
        description: text,
        jobs: req(
          items(
            {
              title: req(string),
              description: req(text),
              location: req(string),
              contract_type: string,
              apply_link_ref: req(pageLink),
            },
            1,
            6
          )
        ),
      },
      1,
      5
    )
  ),
};
const eventCardsFields: Fields = {
  eyebrow: string,
  heading: req(string),
  body: text,
  items: req(
    items(
      {
        image_ref: image,
        category: string,
        date: req(string),
        location: string,
        title: req(string),
        description: text,
        link_ref: req(pageLink),
      },
      2,
      6
    )
  ),
  view_all_ref: pageLink,
};
const eventFeaturedListFields: Fields = {
  eyebrow: string,
  heading: req(string),
  body: text,
  featured: req(
    items(
      {
        image_ref: image,
        category: string,
        status: string,
        date: req(string),
        location: string,
        title: req(string),
        description: text,
        link_ref: req(pageLink),
      },
      1,
      1
    )
  ),
  filters: list('string', 0, 6),
  items: req(
    items(
      {
        image_ref: image,
        category: string,
        status: string,
        date: req(string),
        location: string,
        title: req(string),
        description: text,
        link_ref: req(pageLink),
      },
      1,
      20
    )
  ),
};
const eventHeaderFields: Fields = {
  back_link_ref: pageLink,
  heading: req(string),
  body: text,
  date: req(string),
  spots_note: string,
  starts_at: req(string),
  form_ref: req(choice('event_registration_form', 'newsletter_form')),
  image_ref: image,
};
const eventListFields: Fields = {
  eyebrow: string,
  heading: req(string),
  body: text,
  filters: list('string', 0, 6),
  items: req(
    items(
      {
        image_ref: image,
        category: string,
        date: req(string),
        location: string,
        title: req(string),
        description: text,
        link_ref: req(pageLink),
        status: string,
      },
      1,
      20
    )
  ),
};
export const v3Catalog = {
  // hero
  'hero.centered': layout('Centered Hero', {
    eyebrow: string,
    heading: req(string),
    body: text,
    cta_refs: req(list('button', 1, 2)),
    image_ref: req(image),
  }),
  'hero.features': layout('Hero with Feature Row', {
    eyebrow: string,
    heading: req(string),
    body: text,
    subheading: string,
    cta_refs: req(list('button', 1, 2)),
    image_ref: image,
    features: req(items({ icon: string, text: req(string) }, 3, 4)),
  }),
  'hero.form': layout('Hero with Form', {
    eyebrow: string,
    heading: req(string),
    body: text,
    phone_cta_ref: button,
    review: items({ quote: req(text), name: req(string), rating: number }, 0, 1),
    trust_items: list('string', 0, 3),
    form_ref: req(choice('contact_form', 'quote_form', 'booking_form', 'newsletter_form', 'event_registration_form')),
    image_ref: image,
  }),
  'hero.full_media': layout('Full-Media Hero', {
    eyebrow: string,
    heading: req(string),
    body: text,
    cta_refs: req(list('button', 1, 2)),
    media_ref: req(image),
  }),
  'hero.listing_detail': layout('Listing Detail Top', {
    breadcrumb: site(items({ label: site(req(string)), link_ref: site(req(pageLink)) }, 0, 4)),
    images: req(list('image', 1, 5)),
    tags: list('string', 0, 3),
    heading: req(string),
    body: text,
    cta_refs: list('button', 0, 3),
    chips_title: string,
    chips: list('string', 0, 10),
    info_title: string,
    info_rows: req(items({ icon: string, label: req(string), text: req(string), link_ref: pageLink }, 1, 6)),
    map_ref: choice('location_map'),
  }),
  'hero.media_showcase': layout('Media Showcase Hero', heroMediaShowcaseFields),
  'hero.centered_text_image_rows_below': layout('Hero / Centered text, image rows below', heroMediaShowcaseFields),
  'hero.image_top_split_text_below': layout('Hero / Image top, split text below', heroMediaShowcaseFields),
  'hero.large_centered_heading_media_below': layout(
    'Hero / Large centered heading, media below',
    heroMediaShowcaseFields
  ),
  'hero.minimal': layout('Minimal Hero', {
    eyebrow: string,
    heading: req(string),
    body: text,
    subheading: string,
    cta_refs: list('button', 0, 2),
  }),
  'hero.search': layout('Hero with Search', {
    quick_links: items({ icon: req(string), label: req(string), link_ref: req(pageLink) }, 0, 6),
    eyebrow: string,
    heading: req(string),
    body: text,
    search_placeholder: req(string),
    show_location_filter: boolean,
  }),
  'hero.split': layout('Split Hero', heroMediaShowcaseFields),
  'hero.full_bleed_image_left_text_right': layout('Hero / Full-bleed image left, text right', heroMediaShowcaseFields),
  'hero.inset_image_left_text_right': layout('Hero / Inset image left, text right', heroMediaShowcaseFields),
  'hero.text_left_image_grid_right': layout('Hero / Text left, image grid right', heroMediaShowcaseFields),
  'hero.text_left_image_slider_right': layout('Hero / Text left, image slider right', heroMediaShowcaseFields),
  'hero.text_left_inset_image_right': layout('Hero / Text left, inset image right', heroMediaShowcaseFields),
  'hero.stats': layout('Hero with Stats', {
    eyebrow: string,
    heading: req(string),
    body: text,
    cta_refs: req(list('button', 1, 2)),
    image_ref: image,
    stats: req(items({ value: req(string), label: req(string) }, 3, 4)),
  }),

  // header
  'header.compact': layout('Compact Page Header', headerCompactFields),
  'header.centered_text_and_buttons': layout('Header / Centered, text and buttons', headerCompactFields),
  'header.dark_breadcrumb_split_subheading': layout('Header / Dark, breadcrumb, split subheading', headerCompactFields),
  'header.directory_breadcrumb_and_heading_bar': layout('Directory / Breadcrumb and heading bar', headerCompactFields),
  'header.heading_left_text_right': layout('Header / Heading left, text right', headerCompactFields),
  'header.editorial': layout('Editorial Header', headerEditorialFields),
  'header.blog_post_header_centered_title_no_image': layout(
    'Blog Post Header / Centered title, no image',
    headerEditorialFields
  ),
  'header.blog_post_header_centered_title_on_background_image': layout(
    'Blog Post Header / Centered title on background image',
    headerEditorialFields
  ),
  'header.blog_post_header_title_wide_image_author_row': layout('Blog Post Header / Title, wide image, author row', {
    ...headerEditorialFields,
    category: string,
  }),
  'header.image': layout('Image Page Header', headerImageFields),
  'header.centered_text_on_background_image': layout('Header / Centered text on background image', headerImageFields),
  'header.dark_large_heading_slider_dots': layout('Header / Dark large heading, slider dots', {
    ...headerImageFields,
    subheading: string,
  }),

  // text
  'text.article_sidebar': layout('Article with Sidebar', textArticleSidebarFields),
  'text.content_article_newsletter_sidebar_right': layout(
    'Content / Article, newsletter sidebar right',
    textArticleSidebarFields
  ),
  'text.content_contributors_sidebar_left_article': layout(
    'Content / Contributors sidebar left, article',
    textArticleSidebarFields
  ),
  'text.editorial_wide': layout('Editorial Feature', {
    eyebrow: string,
    heading: req(string),
    body_left: req(text),
    body_right: text,
    link_ref: pageLink,
  }),
  'text.highlight': layout('Highlight / Callout', { heading: string, text: req(string), attribution: string }),
  'text.rich': layout('Rich Text', { body: req({ kind: 'rich' }), heading: string }),
  'text.two_column': layout('Two-Column Text', textTwoColumnFields),
  'text.features_split_heading_2_subheadings': layout('Features / Split heading, 2 subheadings', {
    ...textTwoColumnFields,
    eyebrow: string,
    body: text,
  }),

  // split
  'split.feature_list': layout('Feature List Split', splitFeatureListFields),
  'split.features_bullet_list_left_image_right': layout(
    'Features / Bullet list left, image right',
    splitFeatureListFields
  ),
  'split.features_image_left_bullet_list_right': layout(
    'Features / Image left, bullet list right',
    splitFeatureListFields
  ),
  'split.image_text': layout('Image + Text', splitImageTextFields),
  'split.features_2_icon_features_buttons_image_right': layout(
    'Features / 2 icon features, buttons, image right',
    splitImageTextFields
  ),
  'split.features_2_icon_features_image_right': layout('Features / 2 icon features, image right', splitImageTextFields),
  'split.features_2_subheadings_button_image_right': layout(
    'Features / 2 subheadings, button, image right',
    splitImageTextFields
  ),
  'split.features_2x2_icon_features_image_right': layout('Features / 2x2 icon features, image right', {
    ...withItemFields(splitImageTextFields, { cta_refs: list('button', 0, 1) }, 'extras'),
    heading: string,
  }),
  'split.features_icon_text_left_image_right': layout('Features / Icon, text left, image right', splitImageTextFields),
  'split.features_text_logo_row_image_right': layout('Features / Text, logo row, image right', splitImageTextFields),
  'split.features_text_with_2_stats_image_right': layout(
    'Features / Text with 2 stats, image right',
    splitImageTextFields
  ),
  'split.text_text': layout('Dual-Content Split', {
    items: req(items({ heading: req(string), body: req(text) }, 2, 2)),
  }),
  'split.video_text': layout('Video + Text', {
    eyebrow: string,
    heading: req(string),
    body: text,
    cta_refs: list('button', 0, 2),
    video_ref: req(video),
    poster_ref: image,
  }),

  // grid
  'grid.cards': layout('Text Card Grid', gridCardsFields),
  'grid.features_5_text_cards_row': layout('Features / 5 text cards row', gridCardsFields),
  'grid.features_8_text_cards_view_all': layout('Features / 8 text cards, view all', gridCardsFields),
  'grid.feature_rows': layout('Feature Rows', gridFeatureRowsFields),
  'grid.portfolio_project_rows_image_left': layout('Portfolio / Project rows, image left', projectRowsFields),
  'grid.portfolio_project_rows_image_right': layout('Portfolio / Project rows, image right', projectRowsFields),
  'grid.icon_cards': layout('Icon Card Grid', gridIconCardsFields),
  'grid.features_image_left_6_icon_items': layout('Features / Image left, 6 icon items', {
    ...gridIconCardsFields,
    eyebrow: string,
    image_ref: image,
    caption: string,
  }),
  'grid.features_split_heading_2_icon_features': layout(
    'Features / Split heading, 2 icon features',
    iconFeaturesFields
  ),
  'grid.features_text_left_2x2_icon_features': layout('Features / Text left, 2x2 icon features', iconFeaturesFields),
  'grid.image_cards': layout('Image Card Grid', gridImageCardsFields),
  'grid.features_2_image_cards_with_buttons': layout('Features / 2 image cards with buttons', {
    ...withItemFields(gridImageCardsFields, { eyebrow: string, cta_refs: list('button', 0, 2) }),
    eyebrow: string,
    body: text,
  }),
  'grid.features_2_image_columns_no_heading': layout('Features / 2 image columns, no heading', gridImageCardsFields),
  'grid.gallery_2_column_image_cards': layout('Gallery / 2-column image cards', gridImageCardsFields),
  'grid.link_tiles': layout('Link Tile Grid', gridLinkTilesFields),
  'grid.directory_2_column_linked_item_list': layout(
    'Directory / 2-column linked item list',
    withItemFields(gridLinkTilesFields, { description: text })
  ),
  'grid.features_6_dark_tiles_view_all': layout('Features / 6 dark tiles, view all', {
    ...withItemFields(gridLinkTilesFields, { category: string }),
    view_all_ref: pageLink,
  }),
  'grid.product_cards': layout('Product Cards', gridProductCardsFields),
  'grid.features_filter_tabs_6_product_cards': layout(
    'Features / Filter tabs, 6 product cards',
    gridProductCardsFields
  ),
  'grid.scrolling': layout('Scrolling Card Grid', {
    heading: string,
    body: text,
    view_all_ref: pageLink,
    items: req(
      items(
        {
          image_ref: req(image),
          category: string,
          meta: string,
          title: req(string),
          description: text,
          link_ref: req(pageLink),
        },
        3,
        12
      )
    ),
  }),

  // bento
  'bento.features': layout('Feature Bento', bentoFeaturesFields),
  'bento.features_card_grid_4_small_1_large': layout('Features / Card grid, 4 small, 1 large', bentoFeaturesFields),
  'bento.media': layout('Media Bento', bentoMediaFields),
  'bento.features_dark_large_image_4_image_tiles': layout(
    'Features / Dark, large image, 4 image tiles',
    bentoMediaFields
  ),

  // list
  'list.checklist': layout('Checklist', {
    eyebrow: string,
    heading: req(string),
    body: text,
    items: req(list('string', 3, 10)),
    notice: string,
    cta_refs: list('button', 0, 1),
  }),
  'list.detailed': layout('Detailed List', {
    eyebrow: string,
    heading: req(string),
    body: text,
    items: req(items({ icon: string, title: req(string), description: req(text) }, 3, 6)),
  }),
  'list.included_excluded': layout('Included / Excluded List', {
    included_heading: req(string),
    included: req(list('string', 2, 8)),
    excluded_heading: req(string),
    excluded: req(list('string', 1, 8)),
    note: string,
  }),
  'list.numbered': layout('Numbered List', listNumberedFields),
  'list.features_feature_item_numbered_list': layout('Features / Feature item, numbered list', listNumberedFields),
  'list.portfolio_image_left_numbered_project_list': layout(
    'Portfolio / Image left, numbered project list',
    listNumberedFields
  ),

  // people
  'people.featured': layout('Featured Person', {
    image_ref: req(image),
    name: req(string),
    role: req(string),
    bio: req(text),
    credentials: list('string', 0, 3),
    cta_refs: list('button', 0, 1),
  }),
  'people.profile_grid': layout('Profile Grid', { ...peopleProfileGridFields, view_all_ref: pageLink }),
  'people.team_3_photo_cards_dark_promo_card': layout('Team / 3 photo cards, dark promo card', {
    ...peopleProfileGridFields,
    promo_eyebrow: string,
    promo_heading: string,
    view_all_ref: pageLink,
  }),
  'people.team_4_column_photo_grid': layout('Team / 4-column photo grid', teamSocialFields),
  'people.team_8_avatar_members_hiring_cta': layout('Team / 8 avatar members, hiring CTA', teamHiringFields),
  'people.team_avatar_slider_hiring_cta': layout('Team / Avatar slider, hiring CTA', teamHiringFields),
  'people.team_dark_3_photo_cards_feature_card': layout('Team / Dark, 3 photo cards, feature card', {
    ...peopleProfileGridFields,
    feature_heading: string,
    feature_body: text,
    feature_image_ref: image,
  }),
  'people.team_photo_card_slider_hiring_cta': layout('Team / Photo card slider, hiring CTA', teamHiringFields),
  'people.team_text_left_2x2_avatar_grid': layout('Team / Text left, 2x2 avatar grid', teamSocialFields),
  'people.profile_list': layout('Profile List', {
    eyebrow: string,
    heading: req(string),
    body: text,
    cta_refs: list('button', 0, 1),
    items: req(
      items(
        {
          image_ref: image,
          name: req(string),
          role: req(string),
          bio: text,
          social_links: items({ platform: req(string), link_ref: req(pageLink) }, 0, 6),
        },
        2,
        6
      )
    ),
  }),

  // process
  'process.horizontal': layout('Horizontal Process', {
    eyebrow: string,
    heading: req(string),
    body: text,
    cta_refs: list('button', 0, 2),
    items: req(items({ label: req(string), description: req(text) }, 3, 6)),
  }),
  'process.illustrated': layout('Illustrated Process', {
    eyebrow: string,
    heading: req(string),
    body: text,
    items: req(items({ image_ref: req(image), title: req(string), description: req(text) }, 3, 4)),
  }),
  'process.steps': layout('Numbered Steps', processStepsFields),
  'process.timeline_heading_and_image_left_steps_right': layout(
    'Timeline / Heading and image left, steps right',
    processStepsFields
  ),
  'process.vertical_timeline': layout('Vertical Timeline', processVerticalTimelineFields),
  'process.features_text_left_icon_timeline_right': layout(
    'Features / Text left, icon timeline right',
    processVerticalTimelineFields
  ),
  'process.timeline_centered_alternating_timeline': layout(
    'Timeline / Centered alternating timeline',
    processVerticalTimelineFields
  ),
  'process.timeline_heading_above_vertical_timeline': layout(
    'Timeline / Heading above, vertical timeline',
    processVerticalTimelineFields
  ),

  // data
  'data.chart': layout('Data Visualization', {
    eyebrow: string,
    heading: req(string),
    body: text,
    chart_title: req(string),
    labels: req(list('string', 2, 8)),
    series: req(items({ name: req(string), values: req(list('number', 2, 8)) }, 1, 3)),
    source: req(string),
  }),
  'data.comparison_table': layout('Comparison Table', {
    eyebrow: string,
    heading: req(string),
    body: text,
    columns: req(items({ name: req(string), description: text, icon: string }, 2, 4)),
    rows: req(items({ label: req(string), values: req(list('string', 2, 4)) }, 2, 8)),
    cta_refs: list('button', 0, 2),
  }),
  'data.option_cards': layout('Comparison Cards', {
    eyebrow: string,
    heading: req(string),
    body: text,
    items: req(
      items(
        {
          icon: string,
          name: req(string),
          description: text,
          values: items({ label: req(string), value: req(string) }, 0, 5),
          features: items({ text: req(string), included: req(boolean) }, 0, 6),
        },
        2,
        3
      )
    ),
  }),
  'data.pros_cons': layout('Pros and Cons', {
    pros_heading: req(string),
    pros: req(list('string', 2, 6)),
    cons_heading: req(string),
    cons: req(list('string', 2, 6)),
    note: string,
  }),
  'data.specifications': layout('Specifications Table', {
    eyebrow: string,
    heading: req(string),
    body: text,
    items: req(items({ label: req(string), value: req(string) }, 3, 12)),
  }),

  // proof
  'proof.before_after': layout('Before / After', {
    eyebrow: string,
    heading: req(string),
    body: text,
    items: req(
      items(
        { before: req(string), after: req(string), caption: string, before_image_ref: image, after_image_ref: image },
        1,
        4
      )
    ),
  }),
  'proof.credential_grid': layout('Credentials / Awards Grid', {
    eyebrow: string,
    heading: req(string),
    body: text,
    items: req(items({ icon: string, logo_ref: image, label: string, title: req(string), description: text }, 3, 6)),
  }),
  'proof.kpi_strip': layout('KPI Strip', proofKpiStripFields),
  'proof.stats_split_heading_3_stats_row': layout('Stats / Split heading, 3 stats row', proofKpiStripFields),
  'proof.stats_text_left_2x2_stats': layout('Stats / Text left, 2x2 stats', proofKpiStripFields),
  'proof.logo_wall': layout('Logo Wall', proofLogoWallFields),
  'proof.logo_6_logo_cards_with_text': layout('Logo / 6 logo cards with text', {
    ...proofLogoWallFields,
    eyebrow: string,
    body: text,
    view_all_ref: pageLink,
  }),
  'proof.logo_single_row_logo_strip': layout('Logo / Single-row logo strip', proofLogoWallFields),
  'proof.logo_text_left_logo_grid_right': layout('Logo / Text left, logo grid right', {
    ...proofLogoWallFields,
    body: text,
    cta_refs: list('button', 0, 2),
  }),
  'proof.rating_cards': layout('Rating Cards', proofRatingCardsFields),
  'proof.stats_dark_rating_strip_4_items': layout(
    'Stats / Dark rating strip, 4 items',
    withItemFields(proofRatingCardsFields, { logo_ref: image })
  ),
  'proof.results_highlight': layout('Results Highlight', {
    eyebrow: string,
    value: req(string),
    title: req(string),
    description: text,
  }),
  'proof.stat_cards': layout('Stat Cards with Intro', proofStatCardsFields),
  'proof.features_split_heading_2_stats': layout('Features / Split heading, 2 stats', proofStatCardsFields),
  'proof.stats_2x2_large_stat_tiles_buttons': layout(
    'Stats / 2x2 large stat tiles, buttons',
    withItemFields(proofStatCardsFields, { category: string })
  ),
  'proof.stats_text_left_2_stacked_stats': layout('Stats / Text left, 2 stacked stats', proofStatCardsFields),
  'proof.stats_text_left_2_stat_cards': layout('Stats / Text left, 2 stat cards', proofStatCardsFields),
  'proof.trust_bar': layout('Trust Bar', { items: req(list('string', 3, 4)) }),

  // testimonial
  'testimonial.cards': layout('Testimonial Cards', testimonialCardsFields),
  'testimonial.3_centered_quotes_with_logos': layout(
    'Testimonial / 3 centered quotes with logos',
    testimonialCardsFields
  ),
  'testimonial.3_quotes_logos_below': layout('Testimonial / 3 quotes, logos below', testimonialCardsFields),
  'testimonial.4_short_quote_cards': layout('Testimonial / 4 short quote cards', testimonialCardsFields),
  'testimonial.masonry_grid_6_cards': layout('Testimonial / Masonry grid, 6 cards', testimonialCardsFields),
  'testimonial.rating_cards_3_quote_cards': layout('Testimonial / Rating cards, 3 quote cards', {
    ...testimonialCardsFields,
    rating_cards: items({ rating: number, name: string, category: string, cta_refs: list('button', 0, 1) }, 1, 4),
    view_all_ref: pageLink,
  }),
  'testimonial.text_left_stacked_cards_right': layout('Testimonial / Text left, stacked cards right', {
    ...testimonialCardsFields,
    cta_refs: list('button', 0, 2),
  }),
  'testimonial.carousel': layout('Review Carousel', testimonialCarouselFields),
  'testimonial.text_left_card_slider_right': layout('Testimonial / Text left, card slider right', {
    ...withItemFields(testimonialCarouselFields, { rating: number }),
    body: text,
  }),
  'testimonial.case_study': layout('Case Study Highlight', { ...testimonialCaseStudyFields, caption: string }),
  'testimonial.case_study_card_slider': layout('Testimonial / Case study card slider', {
    ...testimonialCaseStudyFields,
    image_ref: image,
    items: items(
      { logo_ref: image, quote: text, image_ref: image, name: string, role: string, link_ref: pageLink },
      2,
      8
    ),
  }),
  'testimonial.featured': layout('Featured Testimonial', testimonialFeaturedFields),
  'testimonial.dark_heading_left_quote_right': layout('Testimonial / Dark, heading left, quote right', {
    ...testimonialFeaturedFields,
    eyebrow: string,
    heading: string,
    body: text,
    cta_refs: list('button', 0, 1),
  }),
  'testimonial.featured_quote_quote_list': layout('Testimonial / Featured quote, quote list', {
    ...testimonialFeaturedFields,
    eyebrow: string,
    heading: string,
    items: items({ quote: text, name: string, role: string }, 1, 6),
  }),

  // media
  'media.before_after': layout(
    'Before / After Media',
    withItemFields(mediaBeforeAfterFields, {
      before_eyebrow: string,
      before_caption: string,
      after_eyebrow: string,
      after_caption: string,
    })
  ),
  'media.portfolio_4_image_pair_project_cards': layout('Portfolio / 4 image-pair project cards', {
    ...withItemFields(mediaBeforeAfterFields, { category: string, heading: string, body: text }),
    view_all_ref: pageLink,
  }),
  'media.carousel': layout('Media Carousel', mediaCarouselFields),
  'media.gallery_text_left_large_image_slider': layout('Gallery / Text left, large image slider', mediaCarouselFields),
  'media.gallery': layout('Image Gallery', mediaGalleryFields),
  'media.gallery_3_images_in_a_row': layout('Gallery / 3 images in a row', mediaGalleryFields),
  'media.gallery_6_images_3_columns': layout('Gallery / 6 images, 3 columns', mediaGalleryFields),
  'media.social_feed': layout('Social Feed', {
    profile_ref: req(pageLink),
    button_label: string,
    image_ref: image,
    name: string,
    username: string,
    posts_count: number,
    followers_count: number,
    following_count: number,
    posts: items({ image_ref: image, link_ref: pageLink }, 0, 6),
  }),
  'media.video': layout('Featured Video', mediaVideoFields),
  'media.features_dark_media_2_captions': layout('Features / Dark media, 2 captions', {
    ...mediaVideoFields,
    heading: string,
    captions: items({ heading: string, body: text }, 2, 2),
  }),

  // pricing
  'pricing.cards': layout('Pricing Cards', pricingCardsFields),
  'pricing.3_plans_monthly_yearly_toggle': layout(
    'Pricing / 3 plans, monthly-yearly toggle',
    withItemFields(pricingCardsFields, { yearly_price: string, description: text })
  ),
  'pricing.4_plan_cards': layout('Pricing / 4 plan cards', pricingCardsFields),
  'pricing.comparison': layout('Pricing Comparison', {
    eyebrow: string,
    heading: req(string),
    body: text,
    plans: req(
      items(
        {
          name: req(string),
          price: req(string),
          price_note: string,
          description: text,
          cta_refs: req(list('button', 1, 1)),
        },
        2,
        3
      )
    ),
    groups: req(
      items(
        { title: req(string), rows: req(items({ label: req(string), values: req(list('string', 2, 3)) }, 1, 6)) },
        1,
        3
      )
    ),
  }),
  'pricing.featured': layout('Featured Package', {
    eyebrow: string,
    heading: req(string),
    body: text,
    features: req(items({ icon: string, title: req(string), description: text }, 2, 4)),
    plan_name: req(string),
    plan_description: text,
    price: req(string),
    inclusions: req(list('string', 2, 10)),
    cta_refs: req(list('button', 1, 1)),
  }),
  'pricing.simple_list': layout('Simple Price List', {
    eyebrow: string,
    heading: req(string),
    body: text,
    items: req(items({ name: req(string), description: text, price: req(string) }, 3, 15)),
  }),

  // interaction
  'interaction.accordion': layout('Accordion', interactionAccordionFields),
  'interaction.faq_heading_left_accordion_right': layout(
    'FAQ / Heading left, accordion right',
    interactionAccordionFields
  ),
  'interaction.faq_left_heading_accordion_below': layout(
    'FAQ / Left heading, accordion below',
    interactionAccordionFields
  ),
  'interaction.expandable': layout('Expandable Details', {
    eyebrow: string,
    heading: req(string),
    body: text,
    items: req(items({ title: req(string), body: req(text) }, 3, 12)),
    cta_refs: list('button', 0, 1),
    view_all_ref: pageLink,
  }),
  'interaction.tabs': layout('Tabs', interactionTabsFields),
  'interaction.timeline_date_tabs_content_and_image': layout(
    'Timeline / Date tabs, content and image',
    withItemFields(interactionTabsFields, { date: string })
  ),

  // navigation
  'navigation.category_list': layout('Categorized Links', navigationCategoryListFields),
  'navigation.directory_card_grid_link_columns': layout('Directory / Card grid, link columns', {
    ...navigationCategoryListFields,
    cards: items({ image_ref: image, title: string, description: text, link_ref: pageLink }, 1, 6),
  }),
  'navigation.featured_links': layout('Featured Navigation', navigationFeaturedLinksFields),
  'navigation.directory_heading_left_link_list_right': layout(
    'Directory / Heading left, link list right',
    withItemFields(navigationFeaturedLinksFields, { description: text })
  ),
  'navigation.features_image_left_linked_list_right': layout('Features / Image left, linked list right', {
    ...withItemFields(navigationFeaturedLinksFields, { description: text }),
    image_ref: image,
  }),
  'navigation.featured_list': layout('Featured Post with List', {
    eyebrow: string,
    heading: req(string),
    body: text,
    featured_heading: string,
    latest_heading: string,
    featured: req(group(blogPostFields)),
    items: req(items(blogPostFields, 3, 3)),
    latest: req(items(blogPostFields, 2, 6)),
  }),
  'navigation.filterable_grid': layout('Filterable Collection', navigationFilterableGridFields),
  'navigation.blog_featured_post_filter_tabs_grid': layout('Blog / Featured post, filter tabs, grid', {
    ...navigationFilterableGridFields,
    featured: group({
      image_ref: image,
      category: string,
      title: string,
      description: text,
      link_ref: pageLink,
      ...postMetadata,
      read_time: site(string),
    }),
  }),
  'navigation.blog_filter_tabs_3_column_grid_read_more': layout(
    'Blog / Filter tabs, 3-column grid, read more',
    navigationFilterableGridFields
  ),
  'navigation.directory_filter_sidebar_card_grid': layout('Directory / Filter sidebar, card grid', {
    ...navigationFilterableGridFields,
    filters: list('string', 0, 8),
    items: req(items({ ...filterableCardFields, tag: string, eyebrow: string }, 2, 12)),
    cta_refs: list('button', 0, 1),
    toggles: items({ label: string }, 0, 4),
    filter_groups: items({ label: string, items: items({ label: string, count: number }, 0) }, 0, 6),
    toolbar_heading: string,
    toolbar_links: items({ label: string, link_ref: pageLink }, 0, 4),
  }),
  'navigation.related_cards': layout('Related Content Cards', navigationRelatedCardsFields),
  'navigation.blog_2_posts_with_author_view_all': layout('Blog / 2 posts with author, view all', blogAuthorCardsFields),
  'navigation.blog_3_bordered_post_cards': layout('Blog / 3 bordered post cards', blogCardsFields),
  'navigation.blog_3_posts_read_more_view_all': layout('Blog / 3 posts, read more, view all', blogCardsFields),
  'navigation.blog_3_posts_with_author_view_all': layout('Blog / 3 posts with author, view all', blogAuthorCardsFields),
  'navigation.blog_heading_left_post_list_right': layout('Blog / Heading left, post list right', blogCardsFields),

  // location
  'location.cards': layout('Location Cards', locationCardsFields),
  'location.contact_2_dark_location_cards': layout(
    'Contact / 2 dark location cards',
    withItemFields(locationCardsFields, { description: text })
  ),
  'location.contact_4_location_cards_view_all': layout('Contact / 4 location cards, view all', {
    ...locationCardsFields,
    view_all_ref: pageLink,
  }),
  'location.contact_details': layout(
    'Location Contact Panel',
    withItemFields(locationContactDetailsFields, { description: text })
  ),
  'location.directory_contact_card_image_right': layout('Directory / Contact card, image right', {
    ...locationContactDetailsFields,
    image_ref: image,
    view_all_ref: pageLink,
  }),
  'location.coverage': layout('Service Area Coverage', withItemFields(locationCoverageFields, { count: number })),
  'location.directory_chip_list_image_right': layout('Directory / Chip list, image right', {
    ...locationCoverageFields,
    image_ref: image,
  }),
  'location.directory_location_chip_grid': layout('Directory / Location chip grid', locationCoverageFields),
  'location.features_dark_heading_left_tag_chips': layout('Features / Dark, heading left, tag chips', {
    ...locationCoverageFields,
    cta_refs: list('button', 0, 1),
  }),
  'location.map_details': layout('Map + Location Details', {
    eyebrow: string,
    heading: req(string),
    body: text,
    address: text,
    phone: string,
    hours: req(items({ day: req(string), time: req(string) }, 1, 8)),
    cta_refs: req(list('button', 1, 2)),
    map_ref: req(choice('location_map')),
  }),

  // conversion
  'conversion.booking_embed': layout('Booking / External Embed', {
    eyebrow: string,
    heading: req(string),
    body: text,
    embed_ref: req(choice('booking_tool')),
    cta_refs: list('button', 0, 1),
  }),
  'conversion.contact_options': layout('Contact Options', {
    eyebrow: string,
    heading: req(string),
    body: text,
    items: req(
      items(
        { icon: req(string), title: req(string), description: text, label: req(string), link_ref: req(pageLink) },
        2,
        4
      )
    ),
  }),
  'conversion.cta_band': layout('CTA Band', conversionCtaBandFields),
  'conversion.cta_banner_card_contact_details': layout('CTA / Banner card, contact details', {
    ...conversionCtaBandFields,
    contact_name: string,
    phone: string,
    email: string,
    address: text,
  }),
  'conversion.cta_centered_text_and_buttons': layout('CTA / Centered text and buttons', conversionCtaBandFields),
  'conversion.cta_centered_text_on_background_image': layout(
    'CTA / Centered text on background image',
    conversionCtaBandFields
  ),
  'conversion.cta_left_text_on_background_image': layout(
    'CTA / Left text on background image',
    conversionCtaBandFields
  ),
  'conversion.cta_split_text_on_background_image': layout(
    'CTA / Split text on background image',
    conversionCtaBandFields
  ),
  'conversion.form_modal': layout('Form Pop-up', conversionFormModalFields),
  'conversion.contact_modal_centered_modal_full_form': layout(
    'Contact Modal / Centered modal, full form',
    conversionFormModalFields
  ),
  'conversion.contact_modal_side_panel_full_form': layout(
    'Contact Modal / Side panel, full form',
    conversionFormModalFields
  ),
  'conversion.contact_modal_side_panel_short_form': layout(
    'Contact Modal / Side panel, short form',
    conversionFormModalFields
  ),
  'conversion.lead_form': layout('Lead Form', conversionLeadFormFields),
  'conversion.contact_details_left_full_form_right': layout(
    'Contact / Details left, full form right',
    conversionLeadFormFields
  ),
  'conversion.contact_details_left_short_form_right': layout(
    'Contact / Details left, short form right',
    conversionLeadFormFields
  ),
  'conversion.contact_full_form_details_column_right': layout(
    'Contact / Full form, details column right',
    withItemFields(conversionLeadFormFields, { description: text, link_ref: pageLink }, 'details')
  ),
  'conversion.contact_full_form_single_column': layout('Contact / Full form, single column', conversionLeadFormFields),
  'conversion.contact_map_left_short_form_right': layout(
    'Contact / Map left, short form right',
    conversionLeadFormFields
  ),
  'conversion.multi_step_form': layout('Multi-step Form', conversionMultiStepFormFields),
  'conversion.multi_form_dark_header_card_tabbed_form': layout('Multi Form / Dark header card, tabbed form', {
    ...conversionMultiStepFormFields,
    heading: string,
    subheading: string,
    body: text,
  }),
  'conversion.multi_form_form_left_image_right_numbered_steps': layout(
    'Multi Form / Form left, image right, numbered steps',
    conversionMultiStepFormFields
  ),
  'conversion.multi_form_form_left_image_right_progress_bar': layout(
    'Multi Form / Form left, image right, progress bar',
    conversionMultiStepFormFields
  ),
  'conversion.multi_form_modal_form_progress_bar': layout(
    'Multi Form / Modal form, progress bar',
    conversionMultiStepFormFields
  ),
  'conversion.multi_form_modal_survey_steps': layout('Multi Form / Modal survey steps', conversionMultiStepFormFields),
  'conversion.split_cta': layout('Split CTA', conversionSplitCtaFields),
  'conversion.cta_image_and_text_card': layout('CTA / Image and text card', {
    ...conversionSplitCtaFields,
    eyebrow: string,
  }),
  'conversion.cta_text_left_full_bleed_image_right': layout(
    'CTA / Text left, full-bleed image right',
    conversionSplitCtaFields
  ),

  // careers
  'careers.accordion': layout('Jobs by Department', careersAccordionFields),
  'careers.career_department_accordion_wide_column': layout(
    'Career / Department accordion, wide column',
    careersAccordionFields
  ),
  'careers.job_cards': layout('Job Cards', careersJobCardsFields),
  'careers.career_2_column_job_card_grid': layout('Career / 2-column job card grid', careersJobCardsFields),
  'careers.career_heading_left_stacked_job_cards': layout(
    'Career / Heading left, stacked job cards',
    careersJobCardsFields
  ),

  // event
  'event.cards': layout('Event Cards', eventCardsFields),
  'event.3_cards_with_date_badge_centered': layout('Event / 3 cards with date badge, centered', eventCardsFields),
  'event.3_date_badge_cards_view_all': layout('Event / 3 date-badge cards, view all', eventCardsFields),
  'event.event_card_slider': layout('Event / Event card slider', eventCardsFields),
  'event.text_left_4_dark_cards': layout('Event / Text left, 4 dark cards', {
    ...withItemFields(eventCardsFields, { date: string, link_ref: pageLink }),
    subheading: string,
  }),
  'event.featured_list': layout('Featured Event with List', eventFeaturedListFields),
  'event.event_header_featured_event_side_list': layout(
    'Event Header / Featured event, side list',
    eventFeaturedListFields
  ),
  'event.event_header_featured_webinar_webinar_list': layout(
    'Event Header / Featured webinar, webinar list',
    withItemFields(withItemFields(eventFeaturedListFields, { duration: string }), { duration: string }, 'featured')
  ),
  'event.header': layout('Event Page Top', eventHeaderFields),
  'event.event_item_header_centered_countdown_and_signup': layout(
    'Event Item Header / Centered countdown and signup',
    eventHeaderFields
  ),
  'event.event_item_header_details_left_registration_form': layout(
    'Event Item Header / Details left, registration form',
    { ...eventHeaderFields, starts_at: string, location: string, speakers: string }
  ),
  'event.event_item_header_signup_left_countdown_right': layout(
    'Event Item Header / Signup left, countdown right',
    eventHeaderFields
  ),
  'event.list': layout('Event List', eventListFields),
  'event.filter_tabs_bordered_date_rows': layout('Event / Filter tabs, bordered date rows', eventListFields),
  'event.filter_tabs_webinar_list': layout(
    'Event / Filter tabs, webinar list',
    withItemFields(eventListFields, { duration: string })
  ),
  'event.schedule': layout('Event Schedule', {
    eyebrow: string,
    heading: req(string),
    body: text,
    days: req(
      items(
        {
          title: req(string),
          sessions: req(
            items(
              {
                time: req(string),
                title: req(string),
                tags: list('string', 0, 3),
                speaker: string,
                location: string,
                link_ref: pageLink,
              },
              1,
              10
            )
          ),
        },
        1,
        5
      )
    ),
  }),
};
