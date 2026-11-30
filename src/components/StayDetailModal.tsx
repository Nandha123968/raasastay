import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  Lock,
  Mail,
  Minus,
  Plus,
  RefreshCw,
  ShieldCheck,
  Star,
  UserCheck,
  X,
} from 'lucide-react';
import { CONCIERGE_ADD_ONS } from '../data/stays';
import {
  BookingEmailStatus,
  downloadReservationVoucherPdf,
  fetchPublicSecurityConfig,
  resendReservationEmailOnServer,
} from '../lib/guestApi';
import { AddOnOption, GuestAccount, Reservation, Stay, StayQuote } from '../types/stay';
import {
  addDaysToIsoDate,
  calculateNights,
  calculateStayQuote,
  formatINR,
  generateConfirmationCode,
  getTodayIsoIST,
  MAX_BOOKING_NIGHTS,
  normalizeCheckInOutDates,
  validateBookingForm,
} from '../utils/booking';
import { useBodyScrollLock } from '../utils/scrollLock';
import { ResilientImage } from './ResilientImage';
import { GoogleLogo } from './GoogleLogo';

export interface ConfirmReservationOutcome {
  ok: boolean;
  reservation?: Reservation;
  emailStatus?: BookingEmailStatus | null;
  deduplicated?: boolean;
  error?: string;
  code?: string;
  authoritativeQuote?: StayQuote;
}

interface StayDetailModalProps {
  stay: Stay | null;
  addOns?: AddOnOption[];
  initialCheckIn: string;
  initialCheckOut: string;
  initialGuests: number;
  currentGuest?: GuestAccount | null;
  bearerToken?: string | null;
  onRequestGuestAuth?: (contextMessage: string) => void;
  onClose: () => void;
  onConfirmReservation: (
    reservation: Reservation,
    options?: { idempotencyKey?: string; turnstileToken?: string }
  ) => Promise<ConfirmReservationOutcome | BookingEmailStatus | null | void>;
  onViewTrips: () => void;
}

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          theme?: 'dark' | 'light';
          callback?: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
        }
      ) => string;
      remove?: (widgetId: string) => void;
    };
  }
}

export function StayDetailModal({
  stay,
  addOns = CONCIERGE_ADD_ONS,
  initialCheckIn,
  initialCheckOut,
  initialGuests,
  currentGuest = null,
  bearerToken = null,
  onRequestGuestAuth,
  onClose,
  onConfirmReservation,
  onViewTrips,
}: StayDetailModalProps) {
  useBodyScrollLock(Boolean(stay));

  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [checkIn, setCheckIn] = useState(initialCheckIn);
  const [checkOut, setCheckOut] = useState(initialCheckOut);
  const [guests, setGuests] = useState(initialGuests);
  const [selectedAddOns, setSelectedAddOns] = useState<string[]>([]);
  const [guestName, setGuestName] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmedReservation, setConfirmedReservation] = useState<Reservation | null>(null);
  const [emailStatus, setEmailStatus] = useState<BookingEmailStatus | null>(null);
  const [emailRetrying, setEmailRetrying] = useState(false);
  const [pdfDownloading, setPdfDownloading] = useState(false);

  // Synchronous mutex ref so rapid double-clicks within a single animation frame can never double-submit
  const submitLockRef = useRef(false);

  // Optional Cloudflare Turnstile widget state (active only when configured on server)
  const [turnstileSiteKey, setTurnstileSiteKey] = useState<string | null>(() => {
    const envKey = (
      import.meta as unknown as { env?: Record<string, string | undefined> }
    ).env?.VITE_TURNSTILE_SITE_KEY?.trim();
    return envKey || null;
  });
  const [turnstileRequired, setTurnstileRequired] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string>('');
  const turnstileContainerRef = useRef<HTMLDivElement>(null);

  const todayIso = useMemo(() => getTodayIsoIST(), []);

  useEffect(() => {
    if (!stay) return;
    let active = true;
    void fetchPublicSecurityConfig().then((cfg) => {
      if (!active) return;
      setTurnstileRequired(cfg.turnstileRequired);
      if (cfg.turnstileSiteKey) {
        setTurnstileSiteKey(cfg.turnstileSiteKey);
      }
    });
    return () => {
      active = false;
    };
  }, [stay]);

  useEffect(() => {
    if (!stay || !turnstileRequired || !turnstileSiteKey || confirmedReservation) return;
    let widgetId: string | null = null;
    let cancelled = false;

    const mountWidget = () => {
      if (cancelled || !turnstileContainerRef.current || !window.turnstile) return;
      turnstileContainerRef.current.innerHTML = '';
      widgetId = window.turnstile.render(turnstileContainerRef.current, {
        sitekey: turnstileSiteKey,
        theme: 'dark',
        callback: (tok: string) => setTurnstileToken(tok),
        'expired-callback': () => setTurnstileToken(''),
        'error-callback': () => setTurnstileToken(''),
      });
    };

    if (window.turnstile) {
      mountWidget();
    } else {
      const existingScript = document.querySelector<HTMLScriptElement>(
        'script[data-raasa-turnstile="1"]'
      );
      if (existingScript) {
        existingScript.addEventListener('load', mountWidget, { once: true });
      } else {
        const script = document.createElement('script');
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.async = true;
        script.defer = true;
        script.dataset.raasaTurnstile = '1';
        script.addEventListener('load', mountWidget, { once: true });
        document.head.appendChild(script);
      }
    }

    return () => {
      cancelled = true;
      if (widgetId && window.turnstile?.remove) {
        try {
          window.turnstile.remove(widgetId);
        } catch {
          // Ignore widget cleanup errors
        }
      }
    };
  }, [stay, turnstileRequired, turnstileSiteKey, confirmedReservation]);

  useEffect(() => {
    if (!stay) return;
    setActivePhotoIndex(0);
    const safeIn = initialCheckIn >= todayIso ? initialCheckIn : addDaysToIsoDate(todayIso, 1);
    const normalized = normalizeCheckInOutDates(safeIn, initialCheckOut);
    setCheckIn(normalized.checkIn);
    setCheckOut(normalized.checkOut);
    setGuests(Math.min(Math.max(1, initialGuests), stay.maxGuests));
    setSelectedAddOns([]);
    setFormErrors({});
    setSubmitError(null);
    setIsSubmitting(false);
    submitLockRef.current = false;
    setConfirmedReservation(null);
    setEmailStatus(null);
    setEmailRetrying(false);
    setTurnstileToken('');
  }, [stay, initialCheckIn, initialCheckOut, initialGuests, todayIso]);

  useEffect(() => {
    if (!currentGuest) return;
    setGuestName(currentGuest.fullName || '');
    setGuestEmail(currentGuest.email || '');
    if (currentGuest.phone) {
      setGuestPhone(currentGuest.phone);
    }
    setFormErrors({});
  }, [currentGuest, stay]);

  useEffect(() => {
    if (!stay) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitLockRef.current) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [stay, onClose]);

  // Deterministic per-intent idempotency key (changes only when booking parameters change)
  const idempotencyKey = useMemo(() => {
    if (!stay) return '';
    const sortedAddOns = [...selectedAddOns].sort().join(',');
    const raw = `${stay.id}:${checkIn}:${checkOut}:${guests}:${sortedAddOns}:${guestEmail
      .trim()
      .toLowerCase()}`;
    let hash = 2166136261;
    for (let i = 0; i < raw.length; i += 1) {
      hash ^= raw.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return `idem-${stay.id.slice(0, 24)}-${(hash >>> 0).toString(16)}`;
  }, [stay, checkIn, checkOut, guests, selectedAddOns, guestEmail]);

  if (!stay) return null;

  const nights = calculateNights(checkIn, checkOut);
  const minCheckOutIso = addDaysToIsoDate(checkIn || todayIso, 1);
  const liveDateWarning =
    checkIn && checkIn < todayIso
      ? 'Check-in date cannot be in the past.'
      : checkIn && checkOut && nights <= 0
      ? 'Check-out date must be at least 1 night after check-in.'
      : nights > MAX_BOOKING_NIGHTS
      ? `Online reservations are capped at ${MAX_BOOKING_NIGHTS} nights maximum.`
      : null;

  const effectiveNights = Math.max(1, nights);
  const quote = calculateStayQuote(
    stay.nightlyRateINR,
    effectiveNights,
    selectedAddOns,
    addOns
  );

  const handleCheckInChange = (nextCheckIn: string) => {
    const normalized = normalizeCheckInOutDates(nextCheckIn, checkOut);
    setCheckIn(normalized.checkIn);
    setCheckOut(normalized.checkOut);
    setFormErrors((prev) => {
      const next = { ...prev };
      delete next.dates;
      return next;
    });
    setSubmitError(null);
  };

  const handleCheckOutChange = (nextCheckOut: string) => {
    setCheckOut(nextCheckOut);
    setFormErrors((prev) => {
      const next = { ...prev };
      delete next.dates;
      return next;
    });
    setSubmitError(null);
  };

  const toggleAddOn = (id: string) => {
    setSelectedAddOns((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
    setSubmitError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || isSubmitting) {
      return;
    }

    if (!currentGuest && onRequestGuestAuth) {
      onRequestGuestAuth(
        `Sign in with your Google ID or Guest Account to reserve ${stay.title}. Your details will auto-fill right after.`
      );
      return;
    }

    const validation = validateBookingForm(
      { checkIn, checkOut, guests, guestName, guestEmail },
      stay.maxGuests,
      { minCheckInDate: todayIso, maxNights: MAX_BOOKING_NIGHTS }
    );

    if (!validation.valid) {
      setFormErrors(validation.errors as Record<string, string>);
      return;
    }

    if (turnstileRequired && !turnstileToken) {
      setSubmitError('Please complete the security verification widget below before confirming.');
      return;
    }

    submitLockRef.current = true;
    setIsSubmitting(true);
    setFormErrors({});
    setSubmitError(null);

    const draftReservation: Reservation = {
      id: `res-${Date.now()}`,
      confirmationCode: generateConfirmationCode(),
      stayId: stay.id,
      stayTitle: stay.title,
      stayLocation: stay.location,
      stayImage: stay.images[0].url,
      checkIn,
      checkOut,
      guests,
      guestName: guestName.trim(),
      guestEmail: guestEmail.trim().toLowerCase(),
      guestPhone: guestPhone.trim() || undefined,
      authProvider: currentGuest?.authProvider,
      selectedAddOns,
      quote,
      createdAt: new Date().toISOString(),
    };

    try {
      const rawOutcome = await Promise.resolve(
        onConfirmReservation(draftReservation, {
          idempotencyKey,
          turnstileToken: turnstileToken || undefined,
        })
      );

      if (rawOutcome && typeof rawOutcome === 'object' && 'ok' in rawOutcome) {
        if (!rawOutcome.ok) {
          setSubmitError(
            rawOutcome.error || 'Unable to verify reservation details. Please try again.'
          );
          return;
        }
        setConfirmedReservation(rawOutcome.reservation ?? draftReservation);
        setEmailStatus(rawOutcome.emailStatus ?? null);
      } else {
        setConfirmedReservation(draftReservation);
        setEmailStatus((rawOutcome as BookingEmailStatus | null | undefined) ?? null);
      }
    } catch {
      setSubmitError(
        'A network interruption occurred while confirming your stay. Please try again.'
      );
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleRetryEmail = async () => {
    if (!confirmedReservation || emailRetrying) return;
    if (!bearerToken) {
      setEmailStatus({
        sent: false,
        configured: true,
        recipient: confirmedReservation.guestEmail,
        message:
          'Download your official PDF voucher directly below, or contact bookings@raasastays.com for an email copy.',
      });
      return;
    }

    setEmailRetrying(true);
    try {
      const res = await resendReservationEmailOnServer(confirmedReservation.id, bearerToken);
      if (res.ok && res.emailStatus) {
        setEmailStatus(res.emailStatus);
      } else {
        setEmailStatus({
          sent: false,
          configured: true,
          recipient: confirmedReservation.guestEmail,
          message:
            res.error ||
            'Email server is temporarily busy. Your reservation is confirmed — please download your PDF voucher below.',
        });
      }
    } finally {
      setEmailRetrying(false);
    }
  };

  const emailFailedAfterAttempt = Boolean(
    emailStatus && emailStatus.configured && !emailStatus.sent
  );

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-50 overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-labelledby="stay-modal-title"
      >
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
          onClick={() => {
            if (!isSubmitting) onClose();
          }}
          className="fixed inset-0 bg-black/80 backdrop-blur-sm"
        />

        {/* Viewport-safe centering frame */}
        <div className="min-h-full flex items-center justify-center p-2 sm:p-5 lg:p-6">
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 10 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-[1140px] 2xl:max-w-[1260px] max-h-[94dvh] flex flex-col overflow-hidden bg-[#101412] text-[#F4F0E8] rounded-none border border-[#C6A156]/35 shadow-[0_32px_80px_-16px_rgba(0,0,0,0.85)]"
          >
            {/* Non-shrinking Modal Header */}
            <div className="shrink-0 z-20 flex items-center justify-between gap-4 px-4 sm:px-6 py-3.5 sm:py-4 bg-[#0C0F0E] border-b border-[#C6A156]/25">
              <div className="flex items-center gap-3 sm:gap-3.5 min-w-0">
                {stay.brandLogoUrl && (
                  <img
                    src={stay.brandLogoUrl}
                    alt={stay.category}
                    className="w-10 h-10 sm:w-11 sm:h-11 rounded-none object-cover border border-[#C6A156]/30 shrink-0"
                  />
                )}
                <div className="min-w-0">
                  <p className="text-[11px] sm:text-xs uppercase tracking-[0.14em] text-[#DFC07C] truncate">
                    {stay.category} · {stay.location} · {stay.architect}
                  </p>
                  <h2
                    id="stay-modal-title"
                    className="font-display text-xl sm:text-3xl font-semibold text-[#F4F0E8] truncate"
                  >
                    {stay.title}
                  </h2>
                </div>
              </div>

              <button
                type="button"
                disabled={isSubmitting}
                onClick={onClose}
                aria-label="Close residence details"
                className="w-10 h-10 rounded-none border border-[#C6A156]/35 bg-[#151A17] text-[#DFC07C] hover:bg-[#DFC07C] hover:text-[#0B0D0C] disabled:opacity-40 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
              >
                <X className="w-4.5 h-4.5" />
              </button>
            </div>

            {/* Scrollable Modal Body */}
            <div className="raasa-scroll flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
              {/* Left Column: Gallery & Architectural Details */}
              <div className="lg:col-span-7 space-y-6">
                <div className="aspect-[16/10] rounded-none overflow-hidden bg-[#151A17] border border-[#C6A156]/20">
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={stay.images[activePhotoIndex].url}
                      initial={{ opacity: 0.5 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0.5 }}
                      transition={{ duration: 0.22 }}
                      className="w-full h-full"
                    >
                      <ResilientImage
                        src={stay.images[activePhotoIndex].url}
                        alt={stay.images[activePhotoIndex].caption}
                        priority
                        className="w-full h-full object-cover"
                      />
                    </motion.div>
                  </AnimatePresence>
                </div>

                {/* Thumbnail Strip */}
                <div className="grid grid-cols-3 gap-3">
                  {stay.images.map((img, idx) => {
                    const isActive = idx === activePhotoIndex;
                    return (
                      <button
                        key={img.url + idx}
                        type="button"
                        onClick={() => setActivePhotoIndex(idx)}
                        aria-label={`View photo ${idx + 1}: ${img.caption}`}
                        className={`relative aspect-[4/3] rounded-none overflow-hidden cursor-pointer transition-all ${
                          isActive
                            ? 'ring-2 ring-[#DFC07C] ring-offset-2 ring-offset-[#101412]'
                            : 'opacity-70 hover:opacity-100'
                        }`}
                      >
                        <ResilientImage
                          src={img.url}
                          alt={img.caption}
                          className="w-full h-full object-cover"
                        />
                      </button>
                    );
                  })}
                </div>

                {/* Description & Specs */}
                <div className="pt-3 border-t border-white/10">
                  <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
                    <div className="text-sm text-[#B8B2A6] tabular-nums">
                      {stay.bedrooms} Bedrooms · {stay.bathrooms} Bathrooms · Up to{' '}
                      {stay.maxGuests} Guests · {stay.areaSqFt.toLocaleString('en-IN')} sq.ft
                    </div>
                    <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#F4F0E8] tabular-nums">
                      <Star className="w-4 h-4 fill-[#DFC07C] text-[#DFC07C]" />
                      {stay.rating.toFixed(2)} ({stay.reviewCount} verified reviews)
                    </div>
                  </div>

                  <p className="text-sm sm:text-base text-[#D4CEC2] leading-[1.75]">
                    {stay.description}
                  </p>
                </div>

                {/* Amenities */}
                <div className="pt-5 border-t border-white/10">
                  <h3 className="text-xs font-semibold uppercase tracking-[0.18em] text-[#DFC07C] mb-3.5">
                    Residence Inclusions
                  </h3>
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {stay.amenities.map((item) => (
                      <li
                        key={item}
                        className="flex items-center gap-2.5 text-sm text-[#D4CEC2]"
                      >
                        <Check className="w-4 h-4 text-[#DFC07C] shrink-0" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Estate Host */}
                <div className="pt-5 border-t border-white/10 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-[#F4F0E8]">
                      Hosted by {stay.host.name}
                    </p>
                    <p className="text-xs text-[#A8A296] mt-0.5">
                      {stay.host.role} · Member since {stay.host.sinceYear} · Replies{' '}
                      {stay.host.responseTime.toLowerCase()}
                    </p>
                  </div>
                  <ShieldCheck className="w-6 h-6 text-[#DFC07C] shrink-0" strokeWidth={1.5} />
                </div>
              </div>

              {/* Right Column: Contiguous Sticky Reservation Module */}
              <div className="lg:col-span-5 lg:sticky lg:top-0 bg-[#151A17] rounded-none border border-[#C6A156]/30 p-5 sm:p-6 shadow-xl">
                {confirmedReservation ? (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="space-y-5"
                  >
                    <div className="flex items-start gap-3">
                      <CheckCircle2 className="w-6 h-6 text-[#6EE7B7] shrink-0 mt-0.5" />
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#6EE7B7]">
                          Reservation Confirmed
                        </p>
                        <h3 className="font-display text-2xl font-semibold text-[#F4F0E8]">
                          Booking ID {confirmedReservation.confirmationCode}
                        </h3>
                      </div>
                    </div>

                    <p className="text-sm text-[#D4CEC2] leading-relaxed">
                      Your sanctuary stay at{' '}
                      <strong className="text-[#F4F0E8]">{confirmedReservation.stayTitle}</strong>{' '}
                      is confirmed for {confirmedReservation.guestName} (
                      {confirmedReservation.guestEmail}).
                    </p>

                    {/* Live Email + Clean SMTP Fallback Banner */}
                    <div
                      className={`p-3.5 border text-xs leading-relaxed flex flex-col gap-2.5 ${
                        emailStatus?.sent
                          ? 'bg-[#0D2317] border-[#34D399]/40 text-[#D1FAE5]'
                          : emailFailedAfterAttempt
                          ? 'bg-[#241B0D] border-[#DFC07C]/50 text-[#F4E6C8]'
                          : 'bg-[#101412] border-[#C6A156]/30 text-[#D4CEC2]'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        {emailFailedAfterAttempt ? (
                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#DFC07C]" />
                        ) : (
                          <Mail className="w-4 h-4 shrink-0 mt-0.5 text-[#DFC07C]" />
                        )}
                        <div>
                          {emailStatus?.sent ? (
                            <span>
                              <strong>Confirmation Email Sent:</strong> Your official PDF booking
                              voucher has been emailed to{' '}
                              <strong>{emailStatus.recipient}</strong>.
                            </span>
                          ) : emailFailedAfterAttempt ? (
                            <span>
                              <strong>Booking Saved &amp; Confirmed:</strong>{' '}
                              {emailStatus?.message ||
                                'Email delivery experienced a temporary delay. Please download your official PDF voucher below or retry sending.'}
                            </span>
                          ) : (
                            <span>
                              <strong>Official PDF Voucher Ready:</strong> Download your confirmed
                              reservation voucher below. For concierge assistance, contact{' '}
                              <a
                                href="mailto:bookings@raasastays.com"
                                className="underline text-[#DFC07C]"
                              >
                                bookings@raasastays.com
                              </a>
                              .
                            </span>
                          )}
                        </div>
                      </div>

                      {emailFailedAfterAttempt && bearerToken && (
                        <div className="pl-6">
                          <button
                            type="button"
                            disabled={emailRetrying}
                            onClick={() => void handleRetryEmail()}
                            className="px-3 py-1.5 bg-[#1B211E] hover:bg-[#DFC07C] text-[#DFC07C] hover:text-[#0B0D0C] border border-[#DFC07C]/45 text-[11px] font-semibold uppercase tracking-[0.12em] inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw
                              className={`w-3 h-3 ${emailRetrying ? 'animate-spin' : ''}`}
                            />
                            <span>{emailRetrying ? 'Retrying SMTP...' : 'Retry Confirmation Email'}</span>
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="p-4 rounded-none bg-[#101412] border border-white/10 space-y-2.5 text-xs sm:text-sm">
                      <div className="flex justify-between">
                        <span className="text-[#A8A296]">Booking ID</span>
                        <span className="font-semibold text-[#DFC07C] tabular-nums">
                          {confirmedReservation.confirmationCode}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#A8A296]">Check-In</span>
                        <span className="font-medium text-[#F4F0E8] tabular-nums">
                          {confirmedReservation.checkIn} · 2:00 PM IST
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#A8A296]">Check-Out</span>
                        <span className="font-medium text-[#F4F0E8] tabular-nums">
                          {confirmedReservation.checkOut} · 11:00 AM IST
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#A8A296]">Guests &amp; Duration</span>
                        <span className="font-medium text-[#F4F0E8] tabular-nums">
                          {confirmedReservation.guests}{' '}
                          {confirmedReservation.guests === 1 ? 'guest' : 'guests'} ·{' '}
                          {confirmedReservation.quote.nights}{' '}
                          {confirmedReservation.quote.nights === 1 ? 'night' : 'nights'}
                        </span>
                      </div>
                      {confirmedReservation.guestPhone && (
                        <div className="flex justify-between">
                          <span className="text-[#A8A296]">Phone / WhatsApp</span>
                          <span className="font-medium text-[#F4F0E8] tabular-nums">
                            {confirmedReservation.guestPhone}
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between pt-2.5 border-t border-white/10">
                        <span className="font-semibold text-[#F4F0E8]">
                          Total Verified Tariff
                        </span>
                        <span className="font-semibold text-[#DFC07C] tabular-nums">
                          {formatINR(confirmedReservation.quote.totalAmount)}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={pdfDownloading}
                      onClick={async () => {
                        setPdfDownloading(true);
                        try {
                          await downloadReservationVoucherPdf(confirmedReservation);
                        } finally {
                          setPdfDownloading(false);
                        }
                      }}
                      className="w-full py-3.5 px-4 rounded-none bg-[#DFC07C] hover:bg-[#EAD092] disabled:opacity-50 text-[#0B0D0C] text-xs uppercase tracking-[0.14em] font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      {pdfDownloading ? (
                        <FileText className="w-4 h-4 animate-pulse" />
                      ) : (
                        <Download className="w-4 h-4" />
                      )}
                      <span>
                        {pdfDownloading
                          ? 'Preparing PDF Voucher...'
                          : 'Download Booking PDF Voucher'}
                      </span>
                    </button>

                    <div className="flex flex-col sm:flex-row gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onViewTrips();
                        }}
                        className="flex-1 py-2.5 px-4 rounded-none border border-[#C6A156]/45 bg-[#101412] hover:bg-[#1B211E] text-[#DFC07C] text-xs uppercase tracking-[0.12em] font-semibold transition-colors cursor-pointer"
                      >
                        View in Reservations
                      </button>
                      <button
                        type="button"
                        onClick={onClose}
                        className="py-2.5 px-4 rounded-none border border-white/15 hover:bg-white/5 text-[#D4CEC2] text-xs uppercase tracking-[0.12em] font-semibold transition-colors cursor-pointer"
                      >
                        Continue Browsing
                      </button>
                    </div>
                  </motion.div>
                ) : (
                  <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-5">
                    <div className="flex items-baseline justify-between gap-2 pb-4 border-b border-white/10">
                      <div className="tabular-nums">
                        <span className="text-2xl font-semibold text-[#F4F0E8]">
                          {formatINR(stay.nightlyRateINR)}
                        </span>
                        <span className="text-xs text-[#A8A296]"> / night</span>
                      </div>
                      <span className="text-xs text-[#A8A296] tabular-nums">
                        Max {stay.maxGuests} guests
                      </span>
                    </div>

                    {/* Date Inputs */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="booking-checkin"
                          className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#A8A296] mb-1.5"
                        >
                          Check in
                        </label>
                        <input
                          id="booking-checkin"
                          type="date"
                          min={todayIso}
                          value={checkIn}
                          disabled={isSubmitting}
                          onChange={(e) => handleCheckInChange(e.target.value)}
                          className="w-full px-3 py-2.5 text-sm border border-[#C6A156]/25 rounded-none bg-[#101412] text-[#F4F0E8] tabular-nums focus:outline-none focus:border-[#DFC07C]"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="booking-checkout"
                          className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#A8A296] mb-1.5"
                        >
                          Check out
                        </label>
                        <input
                          id="booking-checkout"
                          type="date"
                          min={minCheckOutIso}
                          value={checkOut}
                          disabled={isSubmitting}
                          onChange={(e) => handleCheckOutChange(e.target.value)}
                          className="w-full px-3 py-2.5 text-sm border border-[#C6A156]/25 rounded-none bg-[#101412] text-[#F4F0E8] tabular-nums focus:outline-none focus:border-[#DFC07C]"
                        />
                      </div>
                    </div>
                    {(formErrors.dates || liveDateWarning) && (
                      <p role="alert" className="text-xs text-[#FCA5A5] font-medium">
                        {formErrors.dates || liveDateWarning}
                      </p>
                    )}

                    {/* Guest Stepper */}
                    <div className="flex items-center justify-between px-3.5 py-2.5 border border-[#C6A156]/25 rounded-none bg-[#101412]">
                      <div>
                        <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#A8A296]">
                          Guests
                        </span>
                        <span className="text-sm font-medium text-[#F4F0E8] tabular-nums">
                          {guests} {guests === 1 ? 'Guest' : 'Guests'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setGuests((g) => Math.max(1, g - 1))}
                          disabled={isSubmitting || guests <= 1}
                          aria-label="Decrease reservation guests"
                          className="w-9 h-9 rounded-none border border-[#C6A156]/30 bg-[#151A17] text-[#F4F0E8] flex items-center justify-center hover:bg-[#DFC07C] hover:text-[#0B0D0C] disabled:opacity-35 cursor-pointer transition-colors"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setGuests((g) => Math.min(stay.maxGuests, g + 1))}
                          disabled={isSubmitting || guests >= stay.maxGuests}
                          aria-label="Increase reservation guests"
                          className="w-9 h-9 rounded-none border border-[#C6A156]/30 bg-[#151A17] text-[#F4F0E8] flex items-center justify-center hover:bg-[#DFC07C] hover:text-[#0B0D0C] disabled:opacity-35 cursor-pointer transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    {formErrors.guests && (
                      <p role="alert" className="text-xs text-[#FCA5A5] font-medium">
                        {formErrors.guests}
                      </p>
                    )}

                    {/* Concierge Add-Ons */}
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#A8A296] mb-2">
                        Optional Estate Services
                      </p>
                      <div className="space-y-2">
                        {addOns.map((addOn) => {
                          const checked = selectedAddOns.includes(addOn.id);
                          return (
                            <label
                              key={addOn.id}
                              className={`flex items-start justify-between gap-3 p-3 rounded-none border cursor-pointer transition-colors ${
                                checked
                                  ? 'border-[#DFC07C] bg-[#1B221E]'
                                  : 'border-white/10 bg-[#101412] hover:border-[#C6A156]/40'
                              }`}
                            >
                              <div className="flex items-start gap-2.5">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={isSubmitting}
                                  onChange={() => toggleAddOn(addOn.id)}
                                  className="mt-1 accent-[#DFC07C] cursor-pointer"
                                />
                                <div>
                                  <span className="block text-xs font-semibold text-[#F4F0E8]">
                                    {addOn.title}
                                  </span>
                                  <span className="block text-[11px] text-[#A8A296] leading-snug mt-0.5">
                                    {addOn.description}
                                  </span>
                                </div>
                              </div>
                              <span className="text-xs font-semibold text-[#DFC07C] tabular-nums whitespace-nowrap shrink-0">
                                {formatINR(addOn.priceINR)}
                                {addOn.billing === 'per-night' ? '/nt' : ''}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    {/* Guest Account Gate or Verified Guest Contact Details */}
                    {!currentGuest && onRequestGuestAuth ? (
                      <div className="p-4 bg-[#101412] border border-[#C6A156]/30 space-y-3">
                        <div className="flex items-start gap-2.5">
                          <Lock className="w-4 h-4 text-[#DFC07C] shrink-0 mt-0.5" />
                          <div>
                            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#DFC07C]">
                              Guest Sign-In Required
                            </p>
                            <p className="text-xs text-[#B8B2A6] mt-1 leading-relaxed">
                              Sign in with your Google ID or create a quick guest account with your
                              name and password to confirm your reservation.
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onRequestGuestAuth(
                              `Sign in with your Google ID or Guest Account to reserve ${stay.title}. Your details will auto-fill right after.`
                            )
                          }
                          className="w-full py-2.5 px-4 bg-[#F4F0E8] hover:bg-white text-[#0B0D0C] text-sm font-semibold flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
                        >
                          <GoogleLogo className="w-[18px] h-[18px] shrink-0" />
                          <span>Sign in with Google or Password</span>
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-3 pt-1">
                        {currentGuest && (
                          <div className="px-3 py-2 bg-[#101412] border border-[#C6A156]/30 flex items-center justify-between gap-2 text-xs">
                            <span className="inline-flex items-center gap-1.5 text-[#F4F0E8] font-medium truncate">
                              <UserCheck className="w-3.5 h-3.5 text-[#6EE7B7] shrink-0" />
                              <span className="truncate">Signed in as {currentGuest.fullName}</span>
                            </span>
                            <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#DFC07C] shrink-0">
                              {currentGuest.authProvider === 'google'
                                ? 'Google ID'
                                : 'Email Account'}
                            </span>
                          </div>
                        )}

                        <div>
                          <label
                            htmlFor="guest-name"
                            className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#A8A296] mb-1"
                          >
                            Primary Guest Name
                          </label>
                          <input
                            id="guest-name"
                            type="text"
                            disabled={isSubmitting}
                            value={guestName}
                            onChange={(e) => setGuestName(e.target.value)}
                            placeholder="e.g. Karthik Sundaram"
                            className="w-full px-3 py-2.5 text-sm border border-[#C6A156]/25 rounded-none bg-[#101412] text-[#F4F0E8] placeholder:text-[#6E6A61] focus:outline-none focus:border-[#DFC07C]"
                          />
                          {formErrors.guestName && (
                            <p role="alert" className="mt-1 text-xs text-[#FCA5A5]">
                              {formErrors.guestName}
                            </p>
                          )}
                        </div>

                        <div>
                          <label
                            htmlFor="guest-email"
                            className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#A8A296] mb-1"
                          >
                            Confirmation Email
                          </label>
                          <input
                            id="guest-email"
                            type="email"
                            disabled={isSubmitting}
                            value={guestEmail}
                            onChange={(e) => setGuestEmail(e.target.value)}
                            placeholder="karthik@example.com"
                            className="w-full px-3 py-2.5 text-sm border border-[#C6A156]/25 rounded-none bg-[#101412] text-[#F4F0E8] placeholder:text-[#6E6A61] focus:outline-none focus:border-[#DFC07C]"
                          />
                          {formErrors.guestEmail && (
                            <p role="alert" className="mt-1 text-xs text-[#FCA5A5]">
                              {formErrors.guestEmail}
                            </p>
                          )}
                        </div>

                        <div>
                          <label
                            htmlFor="guest-phone"
                            className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#A8A296] mb-1"
                          >
                            Phone / WhatsApp (Concierge Follow-Up)
                          </label>
                          <input
                            id="guest-phone"
                            type="tel"
                            disabled={isSubmitting}
                            value={guestPhone}
                            onChange={(e) => setGuestPhone(e.target.value)}
                            placeholder="+91 98450 00000"
                            className="w-full px-3 py-2.5 text-sm border border-[#C6A156]/25 rounded-none bg-[#101412] text-[#F4F0E8] placeholder:text-[#6E6A61] focus:outline-none focus:border-[#DFC07C]"
                          />
                        </div>
                      </div>
                    )}

                    {/* Optional Cloudflare Turnstile Anti-Bot Widget */}
                    {turnstileRequired && turnstileSiteKey && (
                      <div className="pt-1">
                        <div ref={turnstileContainerRef} className="min-h-[65px]" />
                      </div>
                    )}

                    {/* Tabular Price Breakdown */}
                    <div className="pt-4 border-t border-white/10 space-y-2 text-sm">
                      <div className="flex justify-between text-[#B8B2A6]">
                        <span className="tabular-nums">
                          {formatINR(stay.nightlyRateINR)} &times; {effectiveNights}{' '}
                          {effectiveNights === 1 ? 'night' : 'nights'}
                        </span>
                        <span className="tabular-nums font-medium text-[#F4F0E8]">
                          {formatINR(quote.baseAmount)}
                        </span>
                      </div>

                      {quote.addOnsAmount > 0 && (
                        <div className="flex justify-between text-[#B8B2A6]">
                          <span>Concierge add-ons</span>
                          <span className="tabular-nums font-medium text-[#F4F0E8]">
                            {formatINR(quote.addOnsAmount)}
                          </span>
                        </div>
                      )}

                      <div className="flex justify-between text-[#B8B2A6]">
                        <span>Estate care &amp; GST (12%)</span>
                        <span className="tabular-nums font-medium text-[#F4F0E8]">
                          {formatINR(quote.serviceAndGstAmount)}
                        </span>
                      </div>

                      <div className="flex justify-between pt-3 border-t border-white/10 text-base font-semibold text-[#F4F0E8]">
                        <span>Total (Server-Verified)</span>
                        <span className="tabular-nums text-[#DFC07C]">
                          {formatINR(quote.totalAmount)}
                        </span>
                      </div>
                    </div>

                    {submitError && (
                      <div
                        role="alert"
                        className="p-3 bg-[#2B1214] border border-[#F87171]/40 text-xs text-[#FECACA] leading-relaxed"
                      >
                        {submitError}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={isSubmitting || Boolean(currentGuest && liveDateWarning)}
                      className="w-full py-3.5 px-5 min-h-[48px] rounded-none bg-[#DFC07C] hover:bg-[#EAD092] active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed text-[#0B0D0C] text-xs uppercase tracking-[0.15em] font-semibold inline-flex items-center justify-center gap-2 transition-all duration-150 cursor-pointer"
                    >
                      {isSubmitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Verifying &amp; Confirming...</span>
                        </>
                      ) : !currentGuest && onRequestGuestAuth ? (
                        <span>Sign In to Confirm Reservation</span>
                      ) : (
                        <span>Confirm Reservation</span>
                      )}
                    </button>
                  </form>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </AnimatePresence>
  );
}
