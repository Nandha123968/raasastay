import crypto from 'node:crypto';
import { INITIAL_CMS_STATE } from '../src/data/cmsDefaults.ts';
import type { AddOnOption, Stay, StayQuote } from '../src/types/stay.ts';

const SERVICE_AND_GST_RATE = 0.12;
export const MAX_BOOKING_NIGHTS = 90;

export interface PricingCatalog {
  stays: Stay[];
  addOns: AddOnOption[];
}

export interface ValidatedBookingInput {
  id?: unknown;
  stayId: unknown;
  checkIn: unknown;
  checkOut: unknown;
  guests: unknown;
  guestName: unknown;
  guestEmail: unknown;
  guestPhone?: unknown;
  authProvider?: unknown;
  selectedAddOns?: unknown;
  paymentTxnId?: unknown;
  clientQuote?: unknown;
  enforceFutureCheckIn?: boolean;
  referenceTodayIso?: string;
}

export interface AuthoritativeBookingResult {
  ok: true;
  stay: Stay;
  checkIn: string;
  checkOut: string;
  nights: number;
  guests: number;
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  authProvider: 'google' | 'email';
  selectedAddOns: string[];
  paymentTxnId: string;
  quote: StayQuote;
}

export interface BookingValidationFailure {
  ok: false;
  code:
    | 'INVALID_PAYLOAD'
    | 'INVALID_STAY'
    | 'INVALID_DATES'
    | 'PAST_CHECK_IN'
    | 'EXCEEDS_MAX_NIGHTS'
    | 'INVALID_GUESTS'
    | 'INVALID_GUEST_DETAILS'
    | 'INVALID_ADD_ONS'
    | 'PRICE_TAMPERED';
  error: string;
  authoritativeQuote?: StayQuote;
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

export function parseStrictIsoDate(raw: unknown): Date | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;

  const parsed = new Date(`${trimmed}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return null;
  // Reject calendar rollovers such as 2026-02-31 -> 2026-03-03
  if (parsed.toISOString().slice(0, 10) !== trimmed) return null;
  return parsed;
}

export function calculateAuthoritativeNights(checkIn: string, checkOut: string): number | null {
  const start = parseStrictIsoDate(checkIn);
  const end = parseStrictIsoDate(checkOut);
  if (!start || !end) return null;
  return Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
}

export function computeAuthoritativeStayQuote(
  stay: Pick<Stay, 'nightlyRateINR'>,
  nights: number,
  selectedAddOnIds: string[],
  addOnsCatalog: AddOnOption[]
): StayQuote {
  const safeNights = Math.max(1, Math.round(nights));
  const nightlyRate = Math.max(0, Math.round(stay.nightlyRateINR));
  const baseAmount = nightlyRate * safeNights;

  const uniqueIds = Array.from(new Set(selectedAddOnIds));
  const addOnsAmount = uniqueIds.reduce((sum, id) => {
    const addOn = addOnsCatalog.find((item) => item.id === id);
    if (!addOn) return sum;
    const price = Math.max(0, Math.round(addOn.priceINR));
    return sum + (addOn.billing === 'per-night' ? price * safeNights : price);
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

export function sanitizeServerPhone(val: unknown): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[^\d+\-\s()]/g, '').trim().slice(0, 32);
}

export function generateServerConfirmationCode(existingCodes?: Set<string>): string {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const code = `RS-${crypto.randomInt(100000, 999999)}`;
    if (!existingCodes || !existingCodes.has(code)) {
      return code;
    }
  }
  return `RS-${Date.now().toString().slice(-6)}`;
}

export function generateServerReservationId(): string {
  return `res-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
}

export function getDefaultPricingCatalog(): PricingCatalog {
  return {
    stays: INITIAL_CMS_STATE.stays,
    addOns: INITIAL_CMS_STATE.addOns,
  };
}

/**
 * Validates all booking inputs and strictly recalculates room tariff, nights,
 * add-ons, and 12% hospitality GST on the server. Any tampered frontend quote
 * is rejected with `PRICE_TAMPERED`.
 */
export function validateAndPriceBooking(
  input: ValidatedBookingInput,
  catalog: PricingCatalog = getDefaultPricingCatalog()
): AuthoritativeBookingResult | BookingValidationFailure {
  if (!input || typeof input !== 'object') {
    return {
      ok: false,
      code: 'INVALID_PAYLOAD',
      error: 'Invalid reservation payload.',
    };
  }

  const stayId = typeof input.stayId === 'string' ? input.stayId.trim() : '';
  const stay = catalog.stays.find((s) => s.id === stayId);
  if (!stay || !Number.isFinite(stay.nightlyRateINR) || stay.nightlyRateINR <= 0) {
    return {
      ok: false,
      code: 'INVALID_STAY',
      error: 'Selected residence could not be verified in the official Raasa Stays catalog.',
    };
  }

  const checkIn = typeof input.checkIn === 'string' ? input.checkIn.trim() : '';
  const checkOut = typeof input.checkOut === 'string' ? input.checkOut.trim() : '';
  const nights = calculateAuthoritativeNights(checkIn, checkOut);

  if (nights === null || nights < 1) {
    return {
      ok: false,
      code: 'INVALID_DATES',
      error: 'Check-out date must be at least 1 night after check-in.',
    };
  }

  if (nights > MAX_BOOKING_NIGHTS) {
    return {
      ok: false,
      code: 'EXCEEDS_MAX_NIGHTS',
      error: `Online reservations are limited to ${MAX_BOOKING_NIGHTS} nights. Please contact bookings@raasastays.com for extended stays.`,
    };
  }

  if (input.enforceFutureCheckIn !== false) {
    const todayIso = input.referenceTodayIso || getTodayIsoIST();
    if (checkIn < todayIso) {
      return {
        ok: false,
        code: 'PAST_CHECK_IN',
        error: 'Check-in date cannot be in the past. Please choose an upcoming arrival date.',
      };
    }
  }

  const rawGuests = Number(input.guests);
  const guests = Number.isFinite(rawGuests) ? Math.round(rawGuests) : NaN;
  const maxGuests = Math.max(1, Math.min(30, Math.round(stay.maxGuests)));
  if (!Number.isInteger(guests) || guests < 1 || guests > maxGuests) {
    return {
      ok: false,
      code: 'INVALID_GUESTS',
      error: `Guest count for ${stay.title} must be between 1 and ${maxGuests}.`,
    };
  }

  const guestName = typeof input.guestName === 'string' ? input.guestName.trim().slice(0, 120) : '';
  const guestEmail =
    typeof input.guestEmail === 'string' ? input.guestEmail.trim().toLowerCase().slice(0, 160) : '';
  if (guestName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guestEmail)) {
    return {
      ok: false,
      code: 'INVALID_GUEST_DETAILS',
      error: 'Please enter a valid primary guest name and confirmation email address.',
    };
  }

  const rawAddOns = Array.isArray(input.selectedAddOns) ? input.selectedAddOns : [];
  if (rawAddOns.length > 20) {
    return {
      ok: false,
      code: 'INVALID_ADD_ONS',
      error: 'Too many add-on selections supplied.',
    };
  }

  const catalogAddOnIds = new Set(catalog.addOns.map((a) => a.id));
  const selectedAddOns: string[] = [];
  for (const item of rawAddOns) {
    if (typeof item !== 'string') {
      return {
        ok: false,
        code: 'INVALID_ADD_ONS',
        error: 'Invalid concierge add-on selection.',
      };
    }
    const cleanId = item.trim();
    if (!cleanId) continue;
    if (!catalogAddOnIds.has(cleanId)) {
      return {
        ok: false,
        code: 'INVALID_ADD_ONS',
        error: `Unrecognized concierge add-on "${cleanId}".`,
      };
    }
    if (!selectedAddOns.includes(cleanId)) {
      selectedAddOns.push(cleanId);
    }
  }

  const authoritativeQuote = computeAuthoritativeStayQuote(
    stay,
    nights,
    selectedAddOns,
    catalog.addOns
  );

  // If the client sent a quote object, strictly verify it matches server calculation
  // so price tampering via Inspect Element / network interception is rejected outright.
  if (input.clientQuote !== undefined && input.clientQuote !== null) {
    if (typeof input.clientQuote !== 'object') {
      return {
        ok: false,
        code: 'PRICE_TAMPERED',
        error: 'Malformed tariff quote payload.',
        authoritativeQuote,
      };
    }
    const cq = input.clientQuote as Record<string, unknown>;
    const clientNights = Number(cq.nights);
    const clientBase = Number(cq.baseAmount);
    const clientAddOns = Number(cq.addOnsAmount);
    const clientGst = Number(cq.serviceAndGstAmount);
    const clientTotal = Number(cq.totalAmount);

    const quoteMatches =
      clientNights === authoritativeQuote.nights &&
      clientBase === authoritativeQuote.baseAmount &&
      clientAddOns === authoritativeQuote.addOnsAmount &&
      clientGst === authoritativeQuote.serviceAndGstAmount &&
      clientTotal === authoritativeQuote.totalAmount;

    if (!quoteMatches) {
      return {
        ok: false,
        code: 'PRICE_TAMPERED',
        error:
          'Reservation tariff did not match authoritative server pricing. Please review the updated total and confirm again.',
        authoritativeQuote,
      };
    }
  }

  const paymentTxnId =
    typeof input.paymentTxnId === 'string'
      ? input.paymentTxnId.replace(/[^a-zA-Z0-9_:@.-]/g, '').trim().slice(0, 64)
      : '';

  return {
    ok: true,
    stay,
    checkIn,
    checkOut,
    nights,
    guests,
    guestName,
    guestEmail,
    guestPhone: sanitizeServerPhone(input.guestPhone),
    authProvider: input.authProvider === 'google' ? 'google' : 'email',
    selectedAddOns,
    paymentTxnId,
    quote: authoritativeQuote,
  };
}
