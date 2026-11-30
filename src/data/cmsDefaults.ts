import {
  CINEMA_VIDEO_URL,
  CONCIERGE_ADD_ONS,
  FLAGSHIP_BRANDS,
  GUEST_TESTIMONIALS,
  RAASA_LOGO_URL,
  STAYS_CATALOG,
} from './stays';
import { CmsPlugin, SiteCmsState } from '../types/cms';

const viteEnv =
  typeof import.meta !== 'undefined' &&
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ? (import.meta as unknown as { env: Record<string, string | undefined> }).env
    : undefined;

export const DEFAULT_CMS_PLUGINS: CmsPlugin[] = [
  {
    id: 'whatsapp-concierge',
    name: 'WhatsApp Direct Concierge',
    version: '2.4.0',
    author: 'Raasa Plugins',
    category: 'Concierge',
    description:
      'Adds a floating WhatsApp direct-booking button across all pages for instant estate enquiries.',
    enabled: false,
    settings: {
      phoneNumber: '+91 98450 43043',
      buttonLabel: 'WhatsApp Concierge',
      prefillMessage: 'Hello Raasa Stays, I would like to enquire about a stay in Bengaluru.',
    },
  },
  {
    id: 'announcement-bar',
    name: 'Seasonal Announcement Ribbon',
    version: '1.8.2',
    author: 'Raasa Plugins',
    category: 'Marketing',
    description:
      'Displays a sharp editorial top ribbon above the navigation bar for seasonal offers or estate notices.',
    enabled: false,
    settings: {
      kicker: 'Bengaluru Season',
      message: 'Complimentary orchard breakfast & late Sunday checkout on direct 3-night bookings.',
      ctaLabel: 'Explore Residences',
      tone: 'gold',
    },
  },
  {
    id: 'seo-meta-manager',
    name: 'SEO & OpenGraph Meta Sync',
    version: '3.1.0',
    author: 'Raasa Plugins',
    category: 'SEO & Analytics',
    description:
      'Controls the live page title and meta description tags for Google search and social sharing.',
    enabled: true,
    settings: {
      metaTitle: 'Raasa Stays — Experience the Extraordinary',
      metaDescription:
        'Parent hospitality house for Hasiru Farm Stay and Zest 43—luxury farm sanctuaries and architectural pool villas in Bengaluru.',
    },
  },
  {
    id: 'custom-spotlight-band',
    name: 'Custom Editorial Promo Band',
    version: '1.2.0',
    author: 'Raasa Plugins',
    category: 'Custom Block',
    description:
      'Inserts a full-width private events, corporate offsite, or seasonal retreat block on the storefront.',
    enabled: false,
    settings: {
      kicker: 'Private Gatherings · Bengaluru',
      heading: 'Host intimate architectural retreats across Hasiru & Zest 43.',
      body: 'Full-estate buyouts include dedicated Karnataka culinary service, heated lap pool access, and private chauffeur coordination.',
      ctaLabel: 'Browse Buyout Suites',
      targetSection: 'collections',
      placement: 'above-footer',
    },
  },
  {
    id: 'instagram-showcase',
    name: 'Instagram & Journal Follow Strip',
    version: '1.1.0',
    author: 'Raasa Plugins',
    category: 'Marketing',
    description:
      'Adds a clean architectural Instagram & Estate Journal strip inviting guests to follow property dispatches.',
    enabled: false,
    settings: {
      handle: '@raasastays',
      headline: 'Follow seasonal harvests, orchard mornings & architectural sketches.',
      instagramUrl: 'https://instagram.com',
      buttonLabel: 'Follow @raasastays',
    },
  },
  {
    id: 'custom-css-theme',
    name: 'Live Custom CSS & Accent Injector',
    version: '1.0.0',
    author: 'Raasa Plugins',
    category: 'Site Control',
    description:
      'Injects custom CSS rules safely into the live document head for instant typography or color overrides.',
    enabled: false,
    settings: {
      customCss: '/* Example: body { letter-spacing: 0.01em; } */',
    },
  },
  {
    id: 'analytics-pixel',
    name: 'GA4 & Meta Pixel Tag Manager',
    version: '1.5.0',
    author: 'Raasa Plugins',
    category: 'SEO & Analytics',
    description:
      'Stores Google Analytics 4 and Meta Pixel IDs cleanly for booking funnel tracking on Netlify.',
    enabled: false,
    settings: {
      ga4MeasurementId: '',
      metaPixelId: '',
    },
  },
  {
    id: 'maintenance-shield',
    name: 'Maintenance & Private Preview Gate',
    version: '1.0.4',
    author: 'Raasa Plugins',
    category: 'Site Control',
    description:
      'Puts public visitors on a refined Coming Soon screen while keeping Admin Panel access open.',
    enabled: false,
    settings: {
      headline: 'Raasa Stays is preparing new seasonal sanctuaries.',
      message:
        'Our Bengaluru guest support desk remains available at contact@raasastays.com and booking inquiries at reservations@raasastays.com while updates are finalized.',
    },
  },
];

export const PLUGIN_LIBRARY_TEMPLATES: {
  templateId: string;
  name: string;
  category: CmsPlugin['category'];
  description: string;
  kicker: string;
  heading: string;
  body: string;
  ctaLabel: string;
  targetSection: string;
  placement: 'below-hero' | 'below-flagships' | 'above-footer';
}[] = [
  {
    templateId: 'direct-perks-strip',
    name: 'Direct Booking Perks Banner',
    category: 'Marketing',
    description: 'Highlights direct-reservation privileges like airport transfers & orchard breakfast.',
    kicker: 'Book Direct · Best Rate Guarantee',
    heading: 'Reserve directly with Raasa Stays for bespoke estate privileges.',
    body: 'Direct bookings include flexible check-in, artisan filter coffee service, and curated Bengaluru local guides.',
    ctaLabel: 'Explore Residences',
    targetSection: 'collections',
    placement: 'below-hero',
  },
  {
    templateId: 'corporate-offsite-block',
    name: 'Founder & Leadership Offsite Block',
    category: 'Custom Block',
    description: 'Dedicated showcase module for executive retreats and private team buyouts.',
    kicker: 'Leadership Retreats · Bengaluru',
    heading: 'Private boardrooms beneath mango canopies & courtyard pools.',
    body: 'Host up to 16 guests across Hasiru Farm Stay and Zest 43 with high-speed fibre, farm-to-table dining, and private transfers.',
    ctaLabel: 'View Buyout Stays',
    targetSection: 'collections',
    placement: 'below-flagships',
  },
  {
    templateId: 'monsoon-package-block',
    name: 'Weekend Sanctuary Package',
    category: 'Custom Block',
    description: 'Promotes curated 2-night weekend escapes with private chef dinner.',
    kicker: 'Curated Weekend Package',
    heading: 'Two nights of quiet timber living with a Karnataka tasting dinner.',
    body: 'Available Thursday to Sunday at Hasiru Farm Stay with private bonfire and morning orchard trail.',
    ctaLabel: 'Browse Residences',
    targetSection: 'collections',
    placement: 'above-footer',
  },
];

export const INITIAL_CMS_STATE: SiteCmsState = {
  brand: {
    siteTitle: 'Raasa Stays',
    tagline: 'Experience the Extraordinary',
    logoUrl: RAASA_LOGO_URL,
    websiteUrl: 'www.raasastays.com',
    reservationsEmail: 'reservations@raasastays.com',
    contactEmail: 'contact@raasastays.com',
    bookingsEmail: 'bookings@raasastays.com',
    supportEmail: 'contact@raasastays.com',
    adminEmail: 'reservations@raasastays.com',
    footerDescription:
      'Parent Hospitality House for Hasiru Farm Stay and Zest 43—curating private estate sanctuaries across Bengaluru’s green belt and quiet urban neighbourhoods.',
    copyrightText: 'Raasa Stays Hospitality Pvt. Ltd.',
  },
  hero: {
    headline: 'Hasiru Farm Stay & Zest 43 under one house of craft.',
    subheadline:
      'Discover two distinct Bengaluru experiences by Raasa Stays—acreage farm sanctuaries on the green belt and architectural pool villas in the city.',
    backgroundImageUrl: '/src/assets/images/villa_coorg_mist_1795799948284.jpg',
    quickDestinations: [
      'Hasiru Farm Stay',
      'Zest 43',
      'Indiranagar',
      'Sadashivanagar',
      'Kanakapura',
      'Nandi Foothills',
    ],
  },
  cinema: {
    chapterLabel: 'Chapter 02 · Hasiru & Raasa Film',
    locationLabel: 'Bengaluru · Kanakapura Green Belt & Indiranagar',
    headline: 'Where private orchard stillness meets sculpted city living.',
    ctaLabel: 'Explore Our Two Houses',
    videoUrl: CINEMA_VIDEO_URL,
    posterUrl: '/src/assets/images/villa_coorg_mist_1795799948284.jpg',
    visualPreset: 'vivid',
  },
  sections: {
    flagshipsChapter: 'Chapter 03 · Under Raasa Stays',
    flagshipsHeading: 'Hasiru Farm Stay & Zest 43',
    collectionsChapter: 'Chapter 04 · Bengaluru Residences & Suites',
    collectionsHeading: 'Reserve Your Stay',
    galleryChapter: 'Chapter 05 · Architectural Gallery',
    galleryHeading: 'Spaces Crafted in Timber, Stone & Light',
    reviewsChapter: 'Chapter 07 · Guest Voices',
    reviewsHeading: 'Reflections from Our Guests',
  },
  seo: {
    metaTitle: 'Raasa Stays — Experience the Extraordinary',
    metaDescription:
      'Parent hospitality house for Hasiru Farm Stay and Zest 43—luxury farm sanctuaries and architectural pool villas in Bengaluru.',
    keywords:
      'Raasa Stays, Hasiru Farm Stay, Zest 43, Bengaluru luxury villas, farm stay Kanakapura, Indiranagar pool villa',
    canonicalUrl: 'https://www.raasastays.com',
    ogTitle: 'Raasa Stays — Experience the Extraordinary',
    ogDescription:
      'Parent hospitality house for Hasiru Farm Stay and Zest 43—luxury farm sanctuaries and architectural pool villas in Bengaluru.',
    ogImage: '/src/assets/images/villa_coorg_mist_1795799948284.jpg',
    ogType: 'website',
    twitterCard: 'summary_large_image',
    robotsDirective: 'index, follow',
  },
  media: {
    cloudName: viteEnv?.VITE_CLOUDINARY_CLOUD_NAME?.trim() || 'bixpkcvs',
    uploadPreset: viteEnv?.VITE_CLOUDINARY_UPLOAD_PRESET?.trim() || '',
    folder: 'raasa-stays',
    autoOptimize: true,
  },
  flagships: FLAGSHIP_BRANDS,
  stays: STAYS_CATALOG,
  addOns: CONCIERGE_ADD_ONS,
  about: {
    chapterLabel: 'Chapter 06 · About Raasa Stays',
    headline: 'A Bengaluru house of hospitality built around architecture and quiet detail.',
    description:
      'Founded in Bengaluru, Raasa Stays brings two complementary worlds together under one curated roof: the agrarian orchard calm of Hasiru Farm Stay along the Kanakapura–Nandi green belt, and the sculpted urban pool villas of Zest 43 in Indiranagar and Sadashivanagar.',
    milestones: [
      { value: '14 Acres', label: 'Organic Green Belt at Hasiru' },
      { value: '15 Metres', label: 'Heated Lap Pool at Zest 43' },
      { value: '323+', label: 'Hosted Bengaluru Stays' },
      { value: '24 / 7', label: 'Private Butler & Caretaker' },
    ],
    standards: [
      {
        index: '01.',
        title: 'Architectural Provenance',
        description:
          'Every residence under Hasiru Farm Stay and Zest 43 is selected for spatial light, local stone and timber craft, and unhurried privacy across Bengaluru.',
        metric: '2 Flagship Houses',
      },
      {
        index: '02.',
        title: 'Dedicated Estate Hosts',
        description:
          'On-site caretakers, regional home cooks, and Bengaluru chauffeur coordinators prepare your residence prior to arrival.',
        metric: '15 Min Avg Response',
      },
      {
        index: '03.',
        title: 'Transparent INR Pricing',
        description:
          'Itemized nightly tariffs, optional estate services, and all statutory taxes are displayed upfront with zero hidden platform markups.',
        metric: '4.96 Guest Rating',
      },
    ],
  },
  testimonials: GUEST_TESTIMONIALS,
  plugins: DEFAULT_CMS_PLUGINS,
  updatedAt: '2026-11-29T00:00:00.000Z',
};
