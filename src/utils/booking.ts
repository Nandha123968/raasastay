import {
  AddOnOption,
  GalleryCategory,
  GalleryItem,
  GuestTestimonial,
  SearchFilters,
  Stay,
  StayQuote,
} from '../types/stay';

const SERVICE_AND_GST_RATE = 0.12;
export const MAX_BOOKING_NIGHTS = 90;

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Math.round(amount));
}

export function parseStrictIsoDateString(dateStr: string): Date | null {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const trimmed = dateStr.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  const parsed = new Date(`${trimmed}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return null;
  if (parsed.toISOString().slice(0, 10) !== trimmed) return null;
  return parsed;
}

export function getTodayIsoIST(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const year = parts.find((p) => p.type === 'year')?.value || '2026';
  const month = parts.find((p) => p.type === 'month')?.value || '01';
  const day = parts.find((p) => p.type === 'day')?.value || '01';
  return `${year}-${month}-${day}`;
}

export function addDaysToIsoDate(isoDate: string, days: number): string {
  const base = parseStrictIsoDateString(isoDate) ?? parseStrictIsoDateString(getTodayIsoIST());
  if (!base) return isoDate;
  const next = new Date(base.getTime() + Math.round(days) * 86_400_000);
  return next.toISOString().slice(0, 10);
}

export function normalizeCheckInOutDates(
  nextCheckIn: string,
  currentCheckOut: string
): { checkIn: string; checkOut: string } {
  const parsedIn = parseStrictIsoDateString(nextCheckIn);
  const parsedOut = parseStrictIsoDateString(currentCheckOut);
  if (!parsedIn) {
    return { checkIn: nextCheckIn, checkOut: currentCheckOut };
  }
  if (!parsedOut || parsedOut.getTime() <= parsedIn.getTime()) {
    return {
      checkIn: nextCheckIn,
      checkOut: addDaysToIsoDate(nextCheckIn, 1),
    };
  }
  return { checkIn: nextCheckIn, checkOut: currentCheckOut };
}

export function calculateNights(checkIn: string, checkOut: string): number {
  const start = parseStrictIsoDateString(checkIn);
  const end = parseStrictIsoDateString(checkOut);
  if (!start || !end) {
    return 0;
  }
  const diffDays = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  return diffDays > 0 ? diffDays : 0;
}

export function calculateStayQuote(
  nightlyRateINR: number,
  nights: number,
  selectedAddOnIds: string[],
  addOnsCatalog: AddOnOption[]
): StayQuote {
  const safeNights = Math.max(1, Math.round(nights));
  const safeRate = Math.max(0, Math.round(nightlyRateINR));
  const baseAmount = safeRate * safeNights;

  const uniqueAddOnIds = Array.from(new Set(selectedAddOnIds));
  const addOnsAmount = uniqueAddOnIds.reduce((sum, id) => {
    const addOn = addOnsCatalog.find((item) => item.id === id);
    if (!addOn) return sum;
    const cost = addOn.billing === 'per-night' ? addOn.priceINR * safeNights : addOn.priceINR;
    return sum + cost;
  }, 0);

  const subtotal = baseAmount + addOnsAmount;
  const serviceAndGstAmount = Math.round(subtotal * SERVICE_AND_GST_RATE);
  const totalAmount = subtotal + serviceAndGstAmount;

  return {
    nights: safeNights,
    baseAmount,
    addOnsAmount,
    serviceAndGstAmount,
    totalAmount,
  };
}

export function filterAndSortStays(
  stays: Stay[],
  filters: SearchFilters,
  savedIds: string[]
): Stay[] {
  const normalizedQuery = filters.query.trim().toLowerCase();

  const filtered = stays.filter((stay) => {
    if (filters.savedOnly && !savedIds.includes(stay.id)) {
      return false;
    }
    if (filters.category !== 'All' && stay.category !== filters.category) {
      return false;
    }
    if (filters.guests > 0 && stay.maxGuests < filters.guests) {
      return false;
    }
    if (normalizedQuery) {
      const searchable = [
        stay.title,
        stay.location,
        stay.region,
        stay.category,
        stay.architect,
        stay.tagline,
      ]
        .join(' ')
        .toLowerCase();
      if (!searchable.includes(normalizedQuery)) {
        return false;
      }
    }
    return true;
  });

  const sorted = [...filtered];
  switch (filters.sortBy) {
    case 'price-asc':
      sorted.sort((a, b) => a.nightlyRateINR - b.nightlyRateINR);
      break;
    case 'price-desc':
      sorted.sort((a, b) => b.nightlyRateINR - a.nightlyRateINR);
      break;
    case 'rating-desc':
      sorted.sort((a, b) => b.rating - a.rating);
      break;
    case 'curated':
    default:
      break;
  }

  return sorted;
}

export interface BookingFormInput {
  checkIn: string;
  checkOut: string;
  guests: number;
  guestName: string;
  guestEmail: string;
}

export interface BookingValidationOptions {
  minCheckInDate?: string;
  maxNights?: number;
}

export interface BookingValidationResult {
  valid: boolean;
  errors: Partial<Record<keyof BookingFormInput | 'dates', string>>;
}

export function validateBookingForm(
  input: BookingFormInput,
  maxGuests: number,
  options?: BookingValidationOptions
): BookingValidationResult {
  const errors: BookingValidationResult['errors'] = {};

  const parsedIn = parseStrictIsoDateString(input.checkIn);
  const parsedOut = parseStrictIsoDateString(input.checkOut);
  const nights = calculateNights(input.checkIn, input.checkOut);
  const maxNights = options?.maxNights ?? MAX_BOOKING_NIGHTS;

  if (!parsedIn || !parsedOut) {
    errors.dates = 'Please select valid check-in and check-out dates.';
  } else if (options?.minCheckInDate && input.checkIn < options.minCheckInDate) {
    errors.dates = 'Check-in date cannot be in the past.';
  } else if (nights <= 0) {
    errors.dates = 'Check-out date must be at least 1 night after check-in.';
  } else if (nights > maxNights) {
    errors.dates = `Online reservations are limited to ${maxNights} nights maximum.`;
  }

  if (!Number.isFinite(input.guests) || input.guests < 1 || input.guests > maxGuests) {
    errors.guests = `Guest count must be between 1 and ${maxGuests}.`;
  }

  if (!input.guestName.trim() || input.guestName.trim().length < 2) {
    errors.guestName = 'Please enter the primary guest name.';
  }

  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailPattern.test(input.guestEmail.trim())) {
    errors.guestEmail = 'Please enter a valid email address for confirmation.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function generateConfirmationCode(): string {
  const digits = Math.floor(100000 + Math.random() * 900000);
  return `RS-${digits}`;
}

export function filterGalleryItems(
  items: GalleryItem[],
  category: GalleryCategory
): GalleryItem[] {
  if (category === 'All') {
    return items;
  }
  return items.filter(
    (item) => item.category === category || item.house === category
  );
}

export function computeReviewSummary(testimonials: GuestTestimonial[]): {
  averageRating: number;
  totalReviews: number;
} {
  if (testimonials.length === 0) {
    return { averageRating: 0, totalReviews: 0 };
  }
  const sum = testimonials.reduce((acc, item) => acc + item.rating, 0);
  return {
    averageRating: Number((sum / testimonials.length).toFixed(2)),
    totalReviews: testimonials.length,
  };
}

export function formatFilenameToTitle(filename: string): string {
  const withoutExt = filename.replace(/\.[^/.]+$/, '');
  const cleaned = withoutExt.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Raasa Stays View';
  return cleaned.replace(/\b\w/g, (char) => char.toUpperCase());
}

export function validateGalleryDrafts(
  drafts: Array<{ title: string; location: string; caption: string; imageUrl: string }>
): { valid: boolean; error?: string } {
  if (drafts.length === 0) {
    return {
      valid: false,
      error: 'Please select at least one photograph to add to the gallery.',
    };
  }
  for (let i = 0; i < drafts.length; i += 1) {
    const draft = drafts[i];
    if (!draft.imageUrl || !draft.imageUrl.trim()) {
      return {
        valid: false,
        error: `Photo #${i + 1} could not be read. Please remove it and try again.`,
      };
    }
    if (!draft.title || draft.title.trim().length < 2) {
      return {
        valid: false,
        error: `Please provide a short title (at least 2 characters) for Photo #${i + 1}.`,
      };
    }
  }
  return { valid: true };
}

export function applyGalleryUploads(
  currentItems: GalleryItem[],
  uploads: GalleryItem[],
  options: { replaceStock: boolean; replaceTargetId?: string | null }
): GalleryItem[] {
  if (uploads.length === 0) {
    return currentItems;
  }

  const normalizedUploads: GalleryItem[] = uploads.map((item) => ({
    ...item,
    isCustom: true,
  }));

  if (options.replaceTargetId) {
    const targetIdx = currentItems.findIndex((item) => item.id === options.replaceTargetId);
    if (targetIdx !== -1) {
      const updated = [...currentItems];
      updated.splice(targetIdx, 1, ...normalizedUploads);
      return updated;
    }
  }

  if (options.replaceStock) {
    const existingCustom = currentItems.filter((item) => item.isCustom);
    return [...existingCustom, ...normalizedUploads];
  }

  return [...normalizedUploads, ...currentItems];
}

export function removeGalleryItem(items: GalleryItem[], itemId: string): GalleryItem[] {
  return items.filter((item) => item.id !== itemId);
}
