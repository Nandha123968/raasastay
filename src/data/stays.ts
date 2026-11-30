import {
  AddOnOption,
  GalleryItem,
  GuestTestimonial,
  Reservation,
  Stay,
} from '../types/stay';

export const STAY_CATEGORIES = ['All', 'Hasiru Farm Stay', 'Zest 43'] as const;

export const GALLERY_CATEGORIES = [
  'All',
  'Hasiru Farm Stay',
  'Zest 43',
  'Architecture & Pools',
] as const;

export const CINEMA_VIDEO_URL =
  'https://res.cloudinary.com/zcvc3fdh/video/upload/vc_h264,w_1440,q_auto:best,e_sharpen:40,e_saturation:14,f_mp4/v1795926502/lv_0_20261128225210.mp4';

export const CINEMA_VIDEO_FALLBACK_URL =
  'https://res.cloudinary.com/zcvc3fdh/video/upload/v1795926502/lv_0_20261128225210.mp4';

export const HASIRU_LOGO_URL =
  '/assets/aistudio/WhatsApp_Image_2026-11-27_at_10.58.33_PM__1__c3076e3c.jpeg';

export const RAASA_LOGO_URL =
  '/assets/aistudio/WhatsApp_Image_2026-11-27_at_10.58.33_PM_4a28627d.jpeg';

export interface FlagshipBrand {
  id: Exclude<(typeof STAY_CATEGORIES)[number], 'All'>;
  name: string;
  subtitle: string;
  location: string;
  headline: string;
  story: string;
  highlights: string[];
  startingRateINR: number;
  heroImage: string;
  logoUrl?: string;
  primaryStayId: string;
}

export const FLAGSHIP_BRANDS: FlagshipBrand[] = [
  {
    id: 'Hasiru Farm Stay',
    name: 'Hasiru Farm Stay',
    subtitle: 'Agrarian Sanctuary · South Bengaluru',
    location: 'Kanakapura Green Belt, Bengaluru',
    headline: 'Slow mornings across mango orchards, timber decks, and misty stone pools.',
    story:
      'Set on lush working farmland along the Kanakapura–Nandi green belt, Hasiru Farm Stay invites guests to step away from Bengaluru traffic into private timber pavilions, organic orchard trails, and farm-to-table South Indian breakfasts.',
    highlights: [
      '14-acre organic orchard & pond',
      'Private basalt plunge pools',
      'Farm-to-table Karnataka kitchen',
    ],
    startingRateINR: 24000,
    heroImage: '/src/assets/images/villa_wayanad_treehouse_1795799951179.jpg',
    logoUrl: HASIRU_LOGO_URL,
    primaryStayId: 'hasiru-timber-pavilion',
  },
  {
    id: 'Zest 43',
    name: 'Zest 43',
    subtitle: 'Urban Architectural Residence · Central Bengaluru',
    location: 'Indiranagar & Sadashivanagar, Bengaluru',
    headline: 'Sculpted concrete, sunlit double-height lounges, and private lap pools in the city.',
    story:
      'Designed for discerning travellers, founders, and weekend staycations inside Bengaluru, Zest 43 blends board-formed architectural concrete, custom teak joinery, and quiet courtyard pools minutes from Indiranagar dining.',
    highlights: [
      '15-metre private courtyard lap pool',
      'Double-height travertine living hall',
      'Dedicated chauffeur & butler care',
    ],
    startingRateINR: 22000,
    heroImage: '/src/assets/images/villa_alibaug_pavilion_1795799949493.jpg',
    primaryStayId: 'zest43-courtyard-villa',
  },
];

export const CONCIERGE_ADD_ONS: AddOnOption[] = [
  {
    id: 'private-chef',
    title: 'Private Estate Chef',
    description: 'Regional farm-to-table tasting menus prepared fresh in your residence.',
    priceINR: 8500,
    billing: 'per-night',
  },
  {
    id: 'chauffeur-transfer',
    title: 'Bengaluru & KIA Chauffeur',
    description: 'Round-trip private luxury SUV pickup from city or Kempegowda Airport.',
    priceINR: 5500,
    billing: 'per-stay',
  },
  {
    id: 'wellness-ritual',
    title: 'In-Villa Botanical Wellness Ritual',
    description: 'Two 75-minute restorative therapies on your private garden deck.',
    priceINR: 9500,
    billing: 'per-stay',
  },
];

export const STAYS_CATALOG: Stay[] = [
  {
    id: 'hasiru-timber-pavilion',
    title: 'Hasiru Main Timber Pavilion',
    location: 'Kanakapura Green Belt, Bengaluru',
    region: 'South Bengaluru',
    category: 'Hasiru Farm Stay',
    brandLogoUrl: HASIRU_LOGO_URL,
    architect: 'Atelier Malnad',
    nightlyRateINR: 28500,
    rating: 4.97,
    reviewCount: 68,
    maxGuests: 6,
    bedrooms: 3,
    bathrooms: 3,
    areaSqFt: 3600,
    tagline: 'Signature Hasiru Farm Stay estate pavilion surrounded by orchards and basalt pool',
    description:
      'The flagship residence of Hasiru Farm Stay pairs reclaimed Burmese teak framing with floor-to-ceiling storm glass overlooking misty farmland. Step directly from the veranda to a curved basalt plunge pool and orchard walking trail.',
    images: [
      {
        url: '/src/assets/images/villa_coorg_mist_1795799948284.jpg',
        caption: 'Twilight glow across the Hasiru Farm Stay timber pavilion and basalt pool',
      },
      {
        url: '/src/assets/images/villa_interior_living_1795799950206.jpg',
        caption: 'Warm sunlit living salon opening to the veranda',
      },
      {
        url: '/src/assets/images/villa_interior_suite_1795799950301.jpg',
        caption: 'Limewashed primary bedroom suite with linen bedding',
      },
    ],
    amenities: [
      'Private basalt plunge pool',
      '14-acre organic mango & coffee walk',
      'Farm-fresh Karnataka breakfast included',
      'Wood-burning hearth',
      'Outdoor rain shower',
      'Dedicated farm caretaker',
    ],
    host: {
      name: 'Rohan & Kavya Gowda',
      role: 'Hasiru Farm Stay Stewards',
      sinceYear: 2021,
      responseTime: 'Within 15 mins',
    },
    coordinates: {
      xPercent: 31,
      yPercent: 78,
      regionLabel: 'Kanakapura Belt',
    },
    featuredLabel: 'Flagship Estate',
  },
  {
    id: 'zest43-courtyard-villa',
    title: 'Zest 43 Courtyard Pool Villa',
    location: 'Indiranagar 100ft Belt, Bengaluru',
    region: 'Central Bengaluru',
    category: 'Zest 43',
    architect: 'Khosla & Partners',
    nightlyRateINR: 36000,
    rating: 4.95,
    reviewCount: 54,
    maxGuests: 8,
    bedrooms: 4,
    bathrooms: 4,
    areaSqFt: 5100,
    tagline: 'Board-formed concrete and Burma oak urban villa with 15-metre private lap pool',
    description:
      'Zest 43’s premier Bengaluru residence shields a tranquil 15-metre lap pool behind tall palms and board-formed concrete walls. Perfect for intimate celebrations, executive retreats, and serene weekend stays in the heart of the city.',
    images: [
      {
        url: '/src/assets/images/villa_alibaug_pavilion_1795799949493.jpg',
        caption: 'Zest 43 private limestone courtyard and 15-metre lap pool',
      },
      {
        url: '/src/assets/images/villa_interior_living_1795799950206.jpg',
        caption: 'Double-height designer living hall with custom oak joinery',
      },
      {
        url: '/src/assets/images/villa_interior_suite_1795799950301.jpg',
        caption: 'Minimalist linen master suite overlooking the courtyard',
      },
    ],
    amenities: [
      '15-metre heated lap pool',
      'Outdoor dining pergola',
      '4 en-suite designer bedrooms',
      'Gigabit dual-fiber Wi-Fi',
      'Private gated valet parking',
      '24/7 concierge butler',
    ],
    host: {
      name: 'Kabir & Meera Shetty',
      role: 'Zest 43 Curators',
      sinceYear: 2022,
      responseTime: 'Within 10 mins',
    },
    coordinates: {
      xPercent: 58,
      yPercent: 48,
      regionLabel: 'Indiranagar',
    },
    featuredLabel: 'Urban Flagship',
  },
  {
    id: 'hasiru-canopy-deck',
    title: 'Hasiru Canopy Plunge Villa',
    location: 'Bannerghatta Foothills, Bengaluru',
    region: 'South Bengaluru',
    category: 'Hasiru Farm Stay',
    brandLogoUrl: HASIRU_LOGO_URL,
    architect: 'Bambooworks Studio',
    nightlyRateINR: 31500,
    rating: 4.98,
    reviewCount: 41,
    maxGuests: 2,
    bedrooms: 1,
    bathrooms: 1,
    areaSqFt: 2200,
    tagline: 'Elevated timber and bamboo couples retreat overlooking Hasiru’s lily pond',
    description:
      'Elevated among mature rain trees on the quieter edge of Hasiru Farm Stay, this woven-bamboo sanctuary features an infinity-edge mosaic plunge pool and private sun loungers bathed in morning sunbeams.',
    images: [
      {
        url: '/src/assets/images/villa_wayanad_treehouse_1795799951179.jpg',
        caption: 'Elevated timber canopy deck and mosaic plunge pool at sunrise',
      },
      {
        url: '/src/assets/images/villa_interior_suite_1795799950301.jpg',
        caption: 'Organic linen bedroom framed by canopy greenery',
      },
      {
        url: '/src/assets/images/villa_coorg_mist_1795799948284.jpg',
        caption: 'Evening mist across the Hasiru farm valley',
      },
    ],
    amenities: [
      'Cantilevered mosaic plunge pool',
      'Guided dawn birding trail',
      'Hand-woven bamboo ceiling',
      'Deep soaking copper tub',
      'Complimentary farm breakfast',
      'Zero single-use plastics',
    ],
    host: {
      name: 'Rohan & Kavya Gowda',
      role: 'Hasiru Farm Stay Stewards',
      sinceYear: 2021,
      responseTime: 'Within 15 mins',
    },
    coordinates: {
      xPercent: 49,
      yPercent: 84,
      regionLabel: 'Bannerghatta Belt',
    },
  },
  {
    id: 'zest43-double-height-loft',
    title: 'Zest 43 Travertine Residence',
    location: 'Sadashivanagar, Bengaluru',
    region: 'North Bengaluru',
    category: 'Zest 43',
    architect: 'Studio Travertine',
    nightlyRateINR: 26000,
    rating: 4.94,
    reviewCount: 49,
    maxGuests: 4,
    bedrooms: 2,
    bathrooms: 2,
    areaSqFt: 3200,
    tagline: 'Sunlit double-height travertine salon opening onto a secluded palm terrace',
    description:
      'Tucked along tree-lined avenues in Sadashivanagar, this Zest 43 residence offers 18-foot sliding glass doors, bespoke sculptural teak furniture, and quiet terrace dining under string-lit palms.',
    images: [
      {
        url: '/src/assets/images/villa_interior_living_1795799950206.jpg',
        caption: 'Double-height travertine salon with sculptural teak table',
      },
      {
        url: '/src/assets/images/villa_interior_suite_1795799950301.jpg',
        caption: 'Quiet plastered primary bedroom suite',
      },
      {
        url: '/src/assets/images/villa_alibaug_pavilion_1795799949493.jpg',
        caption: 'Outdoor garden lounge deck',
      },
    ],
    amenities: [
      'Double-height travertine salon',
      'Private garden terrace',
      'Espresso & pour-over bar',
      'Sonos architectural audio',
      'Private workspace alcove',
      'Daily housekeeping',
    ],
    host: {
      name: 'Kabir & Meera Shetty',
      role: 'Zest 43 Curators',
      sinceYear: 2022,
      responseTime: 'Within 10 mins',
    },
    coordinates: {
      xPercent: 34,
      yPercent: 34,
      regionLabel: 'Sadashivanagar',
    },
  },
  {
    id: 'hasiru-ridge-glasshouse',
    title: 'Hasiru Ridge Glasshouse',
    location: 'Nandi Foothills, Bengaluru',
    region: 'North Bengaluru',
    category: 'Hasiru Farm Stay',
    brandLogoUrl: HASIRU_LOGO_URL,
    architect: 'Studio Deccan',
    nightlyRateINR: 24000,
    rating: 4.96,
    reviewCount: 74,
    maxGuests: 4,
    bedrooms: 2,
    bathrooms: 2,
    areaSqFt: 2800,
    tagline: 'Cedar and steel glasshouse overlooking misty hillside terraces near Nandi',
    description:
      'Hasiru’s northern hillside extension sits 45 minutes from Kempegowda Airport. Watch morning valley fog roll past your curved cedar deck while an indoor stone chimney hearth keeps the glass living room warm.',
    images: [
      {
        url: '/src/assets/images/villa_nilgiris_glasshouse_1795799948916.jpg',
        caption: 'Curved cedar deck overlooking misty hills near Bengaluru',
      },
      {
        url: '/src/assets/images/villa_interior_living_1795799950206.jpg',
        caption: 'Sunlit glass living room with hearth',
      },
      {
        url: '/src/assets/images/villa_interior_suite_1795799950301.jpg',
        caption: 'Upper-level quiet bedroom suite',
      },
    ],
    amenities: [
      'Curved cantilevered viewing deck',
      'Stone wood-burning fireplace',
      'Single-estate coffee & tea bar',
      'Heated bathroom floors',
      'Curated vinyl collection',
      'EV charging bay',
    ],
    host: {
      name: 'Ananya & Siddharth Rao',
      role: 'Hasiru North Hosts',
      sinceYear: 2021,
      responseTime: 'Within 15 mins',
    },
    coordinates: {
      xPercent: 48,
      yPercent: 18,
      regionLabel: 'Nandi Foothills',
    },
  },
  {
    id: 'zest43-garden-suite',
    title: 'Zest 43 Sandstone Suite',
    location: 'Whitefield Sanctuary, Bengaluru',
    region: 'East Bengaluru',
    category: 'Zest 43',
    architect: 'Marwar Craft Collective',
    nightlyRateINR: 22000,
    rating: 4.93,
    reviewCount: 37,
    maxGuests: 4,
    bedrooms: 2,
    bathrooms: 2,
    areaSqFt: 2950,
    tagline: 'Arched sandstone courtyard suite with private reflection waterbody',
    description:
      'An intimate heritage-inspired wing within Zest 43’s Whitefield estate, blending carved sandstone colonnades with tranquil reflection water courts and brass lanterns lit every dusk.',
    images: [
      {
        url: '/src/assets/images/villa_udaipur_palace_1795799948887.jpg',
        caption: 'Sandstone courtyard colonnade with quiet reflection pool',
      },
      {
        url: '/src/assets/images/villa_interior_suite_1795799950301.jpg',
        caption: 'Serene lime-plastered guest suite',
      },
      {
        url: '/src/assets/images/villa_interior_living_1795799950206.jpg',
        caption: 'Private dining salon',
      },
    ],
    amenities: [
      'Private courtyard reflection pool',
      'Evening brass lantern ritual',
      'Custom block-printed linens',
      'Dedicated suite host',
      'High-speed workspace Wi-Fi',
      'Chauffeur bay access',
    ],
    host: {
      name: 'Kabir & Meera Shetty',
      role: 'Zest 43 Curators',
      sinceYear: 2022,
      responseTime: 'Within 10 mins',
    },
    coordinates: {
      xPercent: 78,
      yPercent: 52,
      regionLabel: 'Whitefield',
    },
  },
];

export const GALLERY_ITEMS: GalleryItem[] = [
  {
    id: 'gal-hasiru-pavilion',
    title: 'Twilight Timber Pavilion',
    caption: 'Warm Burmese teak framing above the Kanakapura orchard canopy.',
    house: 'Hasiru Farm Stay',
    location: 'Kanakapura Green Belt',
    category: 'Hasiru Farm Stay',
    imageUrl: '/src/assets/images/villa_coorg_mist_1795799948284.jpg',
    span: 'wide',
  },
  {
    id: 'gal-zest43-pool',
    title: '15m Limestone Courtyard Pool',
    caption: 'Board-formed architectural concrete enclosing a serene city lap pool.',
    house: 'Zest 43',
    location: 'Indiranagar 100ft Belt',
    category: 'Architecture & Pools',
    imageUrl: '/src/assets/images/villa_alibaug_pavilion_1795799949493.jpg',
    span: 'standard',
  },
  {
    id: 'gal-hasiru-canopy',
    title: 'Sunrise Plunge Deck',
    caption: 'Elevated bamboo verandah and stone mosaic pool at golden hour.',
    house: 'Hasiru Farm Stay',
    location: 'Bannerghatta Foothills',
    category: 'Architecture & Pools',
    imageUrl: '/src/assets/images/villa_wayanad_treehouse_1795799951179.jpg',
    span: 'standard',
  },
  {
    id: 'gal-zest43-salon',
    title: 'Double-Height Travertine Salon',
    caption: 'Eighteen-foot sunlit glass doors and sculpted teak joinery.',
    house: 'Zest 43',
    location: 'Sadashivanagar',
    category: 'Zest 43',
    imageUrl: '/src/assets/images/villa_interior_living_1795799950206.jpg',
    span: 'wide',
  },
  {
    id: 'gal-hasiru-glasshouse',
    title: 'Nandi Ridge Cedar Terrace',
    caption: 'Curved timber balcony suspended over morning valley mist.',
    house: 'Hasiru Farm Stay',
    location: 'Nandi Foothills',
    category: 'Hasiru Farm Stay',
    imageUrl: '/src/assets/images/villa_nilgiris_glasshouse_1795799948916.jpg',
    span: 'standard',
  },
  {
    id: 'gal-zest43-sandstone',
    title: 'Sandstone Reflection Court',
    caption: 'Hand-carved colonnades mirrored across evening water courts.',
    house: 'Zest 43',
    location: 'Whitefield Sanctuary',
    category: 'Zest 43',
    imageUrl: '/src/assets/images/villa_udaipur_palace_1795799948887.jpg',
    span: 'standard',
  },
  {
    id: 'gal-suite-linen',
    title: 'Limewashed Primary Suite',
    caption: 'Handloom organic cotton bedding and muted natural plaster walls.',
    house: 'Hasiru Farm Stay',
    location: 'Kanakapura Green Belt',
    category: 'Architecture & Pools',
    imageUrl: '/src/assets/images/villa_interior_suite_1795799950301.jpg',
    span: 'standard',
  },
  {
    id: 'gal-zest43-cliffside',
    title: 'Architectural Courtyard Dusk',
    caption: 'Quiet evening lighting across stone terraces and manicured palms.',
    house: 'Zest 43',
    location: 'Indiranagar',
    category: 'Zest 43',
    imageUrl: '/src/assets/images/hero_cliffside_villa_1795799947651.jpg',
    span: 'standard',
  },
];

export const GUEST_TESTIMONIALS: GuestTestimonial[] = [
  {
    id: 'rev-1',
    guestName: 'Vikramaditya & Rhea Nair',
    guestRole: 'Architectural Founders',
    city: 'Indiranagar, Bengaluru',
    house: 'Hasiru Farm Stay',
    residenceTitle: 'Hasiru Main Timber Pavilion',
    stayDate: 'November 2026',
    rating: 5,
    headline: 'Felt worlds away from Bengaluru in under an hour.',
    quote:
      'We booked three nights at Hasiru Farm Stay to unplug after a studio deadline. Waking up to mist across the mango orchard, warm filter coffee on the timber deck, and our private basalt plunge pool made it feel like a Malnad estate without leaving the city.',
  },
  {
    id: 'rev-2',
    guestName: 'Anirudh Deshmukh',
    guestRole: 'Partner, Venture Advisory',
    city: 'Mumbai',
    house: 'Zest 43',
    residenceTitle: 'Zest 43 Courtyard Pool Villa',
    stayDate: 'October 2026',
    rating: 5,
    headline: 'Far more serene than any five-star business hotel in Bengaluru.',
    quote:
      'Hosted our leadership offsite at Zest 43 in Indiranagar. The 15-metre lap pool, acoustic privacy in the double-height living hall, and seamless butler dinner service completely elevated how our team gathered in Bengaluru.',
  },
  {
    id: 'rev-3',
    guestName: 'Nandini & Karthik Subramanian',
    guestRole: 'Design Directors',
    city: 'Chennai',
    house: 'Hasiru Farm Stay',
    residenceTitle: 'Hasiru Canopy Plunge Villa',
    stayDate: 'September 2026',
    rating: 5,
    headline: 'Every detail — from lime plaster to farm breakfast — is deeply intentional.',
    quote:
      'As architects, we rarely find rentals that honour material honesty. The bamboo canopy ceiling, deep copper soaking tub, and morning birding trail at Hasiru left us genuinely inspired.',
  },
  {
    id: 'rev-4',
    guestName: 'Dr. Shreya Kulkarni',
    guestRole: 'Consultant Physician',
    city: 'Sadashivanagar, Bengaluru',
    house: 'Zest 43',
    residenceTitle: 'Zest 43 Travertine Residence',
    stayDate: 'August 2026',
    rating: 5,
    headline: 'A quiet urban sanctuary for our family anniversary dinner.',
    quote:
      'Having the private estate chef set up a candlelit Karnataka tasting menu beneath the palms at Zest 43 was effortless. Check-in took two minutes and the concierge handled every request ahead of time.',
  },
  {
    id: 'rev-5',
    guestName: 'Siddharth & Maya Menon',
    guestRole: 'Product Leaders',
    city: 'Koramangala, Bengaluru',
    house: 'Hasiru Farm Stay',
    residenceTitle: 'Hasiru Ridge Glasshouse',
    stayDate: 'July 2026',
    rating: 5,
    headline: 'Fireplace warmth while monsoon mist rolled across the Nandi ridge.',
    quote:
      'The glasshouse deck felt suspended in clouds every dawn. Having fast dual-fiber Wi-Fi alongside a wood-burning stone hearth meant we could finish Friday calls and step straight into weekend stillness.',
  },
  {
    id: 'rev-6',
    guestName: 'Raghavendra Hegde',
    guestRole: 'Film Cinematographer',
    city: 'Hyderabad',
    house: 'Zest 43',
    residenceTitle: 'Zest 43 Sandstone Suite',
    stayDate: 'June 2026',
    rating: 4.9,
    headline: 'Light across the sandstone colonnade is pure cinema.',
    quote:
      'Stayed for a week while shooting in East Bengaluru. Returning each evening to brass lanterns reflecting across the courtyard water court felt restorative and deeply grounded.',
  },
];

export const INITIAL_SAMPLE_RESERVATIONS: Reservation[] = [
  {
    id: 'res-sample-1',
    confirmationCode: 'RS-8492',
    stayId: 'hasiru-timber-pavilion',
    stayTitle: 'Hasiru Main Timber Pavilion',
    stayLocation: 'Kanakapura Green Belt, Bengaluru',
    stayImage: '/src/assets/images/villa_coorg_mist_1795799948284.jpg',
    checkIn: '2026-12-18',
    checkOut: '2026-12-21',
    guests: 2,
    guestName: 'Arjun Menon',
    guestEmail: 'arjun.menon@example.com',
    selectedAddOns: ['chauffeur-transfer'],
    quote: {
      nights: 3,
      baseAmount: 85500,
      addOnsAmount: 5500,
      serviceAndGstAmount: 10920,
      totalAmount: 101920,
    },
    createdAt: '2026-11-25T10:30:00.000Z',
  },
];
