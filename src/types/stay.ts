export type StayCategory = 'All' | 'Hasiru Farm Stay' | 'Zest 43';

export type GalleryCategory =
  | 'All'
  | 'Hasiru Farm Stay'
  | 'Zest 43'
  | 'Architecture & Pools';

export type SortOption = 'curated' | 'price-asc' | 'price-desc' | 'rating-desc';

export type ViewMode = 'grid' | 'map';

export interface StayHost {
  name: string;
  role: string;
  sinceYear: number;
  responseTime: string;
}

export interface StayCoordinates {
  xPercent: number;
  yPercent: number;
  regionLabel: string;
}

export interface Stay {
  id: string;
  title: string;
  location: string;
  region: string;
  category: Exclude<StayCategory, 'All'>;
  brandLogoUrl?: string;
  architect: string;
  nightlyRateINR: number;
  rating: number;
  reviewCount: number;
  maxGuests: number;
  bedrooms: number;
  bathrooms: number;
  areaSqFt: number;
  tagline: string;
  description: string;
  images: {
    url: string;
    caption: string;
  }[];
  amenities: string[];
  host: StayHost;
  coordinates: StayCoordinates;
  featuredLabel?: string;
}

export interface AddOnOption {
  id: string;
  title: string;
  description: string;
  priceINR: number;
  billing: 'per-stay' | 'per-night';
}

export interface SearchFilters {
  query: string;
  category: StayCategory;
  guests: number;
  savedOnly: boolean;
  sortBy: SortOption;
}

export interface StayQuote {
  nights: number;
  baseAmount: number;
  addOnsAmount: number;
  serviceAndGstAmount: number;
  totalAmount: number;
}

export type GuestRole = 'guest' | 'host' | 'admin';
export type GovIdStatus = 'unverified' | 'pending' | 'verified';
export type ReservationStatus = 'confirmed' | 'completed' | 'cancelled';

export interface GuestAccount {
  id: string;
  fullName: string;
  email: string;
  phone?: string;
  whatsappNumber?: string;
  avatarUrl?: string;
  role?: GuestRole;
  govIdStatus?: GovIdStatus;
  wishlistStayIds?: string[];
  authProvider: 'google' | 'email';
  createdAt: string;
  lastLoginAt: string;
  totalBookings?: number;
}

export interface Reservation {
  id: string;
  confirmationCode: string;
  stayId: string;
  stayTitle: string;
  stayLocation: string;
  stayImage: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  guestName: string;
  guestEmail: string;
  guestPhone?: string;
  authProvider?: 'google' | 'email';
  paymentTxnId?: string;
  status?: ReservationStatus;
  selectedAddOns: string[];
  quote: StayQuote;
  createdAt: string;
}

export interface GalleryItem {
  id: string;
  title: string;
  caption: string;
  house: Exclude<StayCategory, 'All'>;
  location: string;
  category: Exclude<GalleryCategory, 'All'>;
  imageUrl: string;
  span: 'wide' | 'tall' | 'standard';
  isCustom?: boolean;
}

export interface GuestTestimonial {
  id: string;
  guestName: string;
  guestRole: string;
  city: string;
  house: Exclude<StayCategory, 'All'>;
  residenceTitle: string;
  stayDate: string;
  rating: number;
  headline: string;
  quote: string;
}
