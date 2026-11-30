import { FlagshipBrand } from '../data/stays';
import { AddOnOption, GalleryItem, GuestTestimonial, Stay } from './stay';

export type AdminTabId =
  | 'dashboard'
  | 'hero-cinema'
  | 'flagships'
  | 'stays'
  | 'gallery'
  | 'about'
  | 'reviews'
  | 'reservations'
  | 'seo'
  | 'plugins'
  | 'settings';

export type PluginCategory =
  | 'Concierge'
  | 'Marketing'
  | 'SEO & Analytics'
  | 'Site Control'
  | 'Custom Block';

export type PluginPlacement = 'below-hero' | 'below-flagships' | 'above-footer';

export interface CmsPlugin {
  id: string;
  name: string;
  version: string;
  author: string;
  category: PluginCategory;
  description: string;
  enabled: boolean;
  isCustom?: boolean;
  settings: Record<string, string>;
}

export interface AboutMilestone {
  value: string;
  label: string;
}

export interface AboutStandard {
  index: string;
  title: string;
  description: string;
  metric: string;
}

export interface SiteBrandSettings {
  siteTitle: string;
  tagline: string;
  logoUrl: string;
  websiteUrl: string;
  reservationsEmail?: string;
  contactEmail: string;
  bookingsEmail?: string;
  supportEmail?: string;
  adminEmail?: string;
  footerDescription: string;
  copyrightText: string;
}

export interface HeroContent {
  headline: string;
  subheadline: string;
  backgroundImageUrl: string;
  quickDestinations: string[];
}

export interface CinemaContent {
  chapterLabel: string;
  locationLabel: string;
  headline: string;
  ctaLabel: string;
  videoUrl: string;
  posterUrl: string;
  visualPreset: 'vivid' | 'natural' | 'cinematic';
}

export interface SiteSectionHeadings {
  flagshipsChapter: string;
  flagshipsHeading: string;
  collectionsChapter: string;
  collectionsHeading: string;
  galleryChapter: string;
  galleryHeading: string;
  reviewsChapter: string;
  reviewsHeading: string;
}

export interface AboutContent {
  chapterLabel: string;
  headline: string;
  description: string;
  milestones: AboutMilestone[];
  standards: AboutStandard[];
}

export interface SiteSeoMetadata {
  metaTitle: string;
  metaDescription: string;
  keywords: string;
  canonicalUrl: string;
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  ogType: 'website' | 'article' | 'business.business';
  twitterCard: 'summary_large_image' | 'summary';
  robotsDirective: 'index, follow' | 'noindex, follow' | 'noindex, nofollow';
}

export interface CloudinaryMediaSettings {
  cloudName: string;
  uploadPreset: string;
  folder: string;
  autoOptimize: boolean;
}

export interface SiteCmsState {
  brand: SiteBrandSettings;
  hero: HeroContent;
  cinema: CinemaContent;
  sections: SiteSectionHeadings;
  seo: SiteSeoMetadata;
  media: CloudinaryMediaSettings;
  flagships: FlagshipBrand[];
  stays: Stay[];
  addOns: AddOnOption[];
  about: AboutContent;
  testimonials: GuestTestimonial[];
  plugins: CmsPlugin[];
  updatedAt: string;
}

export interface CmsBackupBundle {
  version: number;
  exportedAt: string;
  cms: SiteCmsState;
  gallery?: GalleryItem[];
}
